import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  TravelSession, TravelSync, reviseJournal, mergeReplicas, versioned, TravelCapacityConflict,
  buildTrip, blankStop, buildStop, currentDay, currentTrip, emptyJournal, readJournal, type Journal, type JournalStore,
  type MapServices, type TravelSyncPorts, type TravelSyncPreference,
} from './travel';
import { cloudJournal, readCloudJournal } from './travel/cloud';
import type { SettingsCloudRecord, SettingsCloudWriteResult } from './settingsSyncStore';

const maps: MapServices = {
  renderer: 'mapkit', provider: 'Apple Maps', modes: ['walking'], canLocate: false,
  async locate() { throw new Error(); }, async search() { return []; }, async route() { throw new Error(); },
};
const draft = { destination: 'Rome', firstDate: '2024-11-03', dayCount: 2, language: 'it' as const };
const stop = (name: string) => buildStop({ ...blankStop(), name });
const point = { name: 'Gallery', area: 'Rome', date: '2024-11-03', note: 'A mosaic' };
const visit = { date: '2024-11-04', time: '11:23', note: 'Upstairs' };

function gate() {
  let release!: () => void;
  const wait = new Promise<void>(done => { release = done; });
  return { release, wait };
}

class Cloud {
  identity = 'first';
  offline = false;
  reads = 0;
  checks = 0;
  attempts = 0;
  saves = 0;
  conflicts = 0;
  record: SettingsCloudRecord | null = null;
  changeTag?: (account: string) => Promise<string | null>;
  onLoad?: () => Promise<void>;
  onSave?: () => Promise<void>;
  async account() {
    this.checks++;
    if (this.offline) throw new Error('Provider diagnostics must not be shown');
    return { status: this.identity ? 'available' : 'no-account', identity: this.identity || undefined };
  }
  async load(account: string) {
    this.reads++;
    assert.equal(account, this.identity);
    const value = this.record;
    await this.onLoad?.();
    return value;
  }
  async save(payload: string, updatedAt: number, expected: string | null, account: string): Promise<SettingsCloudWriteResult> {
    this.attempts++;
    assert.equal(account, this.identity);
    await this.onSave?.();
    if (this.conflicts > 0 || expected !== (this.record?.changeTag ?? null)) {
      if (this.conflicts) this.conflicts--;
      return { status: 'conflict', snapshot: null };
    }
    this.record = { payload, updatedAt, changeTag: 'v' + ++this.saves };
    return { status: 'saved', snapshot: this.record };
  }
}

function device(cloud: Cloud, start: string | null = null) {
  let disk = start;
  let preference: TravelSyncPreference | null = null;
  let broken = false;
  let secureFailure = false;
  let clock = 100;
  const store: JournalStore = {
    prepare: (before, next) => reviseJournal(before, next, ++clock),
    async read() { return disk; },
    async write(value) {
      if (broken) throw new Error('Disk full');
      disk = value;
    },
    async remove() { disk = null; },
  };
  const ports: TravelSyncPorts = {
    async readPreference() { return preference; },
    async writePreference(value) {
      if (secureFailure) throw new Error('Keychain');
      preference = value;
    },
    cloud, now: () => ++clock,
  };
  function restart() {
    const travel = new TravelSession(maps, store);
    const sync = new TravelSync(travel, ports);
    return { travel, sync, journal: () => travel.snapshot().journal };
  }
  return { ...restart(), restart, read: () => readJournal(disk), pref: () => preference,
    breakDisk(value: boolean) { broken = value; }, breakKeychain(value: boolean) { secureFailure = value; } };
}

async function pair() {
  const cloud = new Cloud();
  const a = device(cloud);
  const b = device(cloud);
  await a.travel.load();
  a.travel.saveTrip(draft, false);
  a.travel.saveStop(stop('First'));
  a.travel.saveStop(stop('Second'));
  a.travel.saveFootprint(point);
  assert.ok(await a.sync.setEnabled(true), a.sync.snapshot().detail);
  assert.ok(await b.sync.setEnabled(true), b.sync.snapshot().detail);
  const trip = currentTrip(a.journal())!;
  const [first, second] = trip.days[0].stops;
  return { a, b, cloud, trip, first, second };
}

test('travel sync starts off, does no I/O before opt-in and never includes saved dialogues or selection', async () => {
  const cloud = new Cloud();
  const a = device(cloud);
  await a.travel.load();
  a.travel.saveTrip(draft, false);
  a.travel.selectDay(1);
  a.travel.saveDialogue({ title: 'Local only', lines: [
    { speaker: 'you', text: 'Private words', meaning: 'a' }, { speaker: 'local', text: 'Private reply', meaning: 'b' },
  ] });
  assert.equal(await a.sync.sync(), false);
  assert.equal(cloud.checks, 0);
  assert.ok(await a.sync.setEnabled(true));
  assert.equal(cloud.saves, 1);
  assert.doesNotMatch(cloud.record!.payload, /Local only|Private|selected|"day":|"saved":|account|settings/);
  assert.equal(a.read().day, 1);
  assert.equal(a.read().saved[0].title, 'Local only');
  const b = device(cloud);
  assert.ok(await b.sync.setEnabled(true));
  assert.equal(b.read().day, 0);
  assert.equal(b.read().saved.length, 0);
  a.travel.selectDay(0);
  assert.ok(await a.sync.sync());
  assert.equal(cloud.saves, 1);
  assert.equal(a.pref()?.enabled, true);
  const restarted = a.restart();
  assert.ok(await restarted.sync.sync());
  assert.equal(restarted.journal().saved.length, 1);
  assert.equal(cloud.saves, 1);
});

test('two offline devices merge stop edits, visits, order, independent trips and manual footprints', async () => {
  const { a, b, cloud, trip, first, second } = await pair();
  cloud.offline = true;
  a.travel.moveStop(0, 1);
  a.travel.saveStop({ ...first, name: 'Renamed' }, first.id);
  a.travel.recordVisit(trip.id, second.id, visit);
  b.travel.recordVisit(trip.id, first.id, { ...visit, note: 'Window seat' });
  b.travel.saveFootprint({ ...point, name: 'Train' });
  a.travel.saveTrip({ ...draft, destination: 'Paris' }, false);
  b.travel.saveTrip({ ...draft, destination: 'Tokyo' }, false);
  assert.equal(await a.sync.sync(), false);
  assert.equal(a.sync.snapshot().state, 'local-only');
  assert.doesNotMatch(a.sync.snapshot().detail, /diagnostics/);
  cloud.offline = false;
  assert.ok(await b.sync.sync());
  assert.ok(await a.sync.sync());
  assert.ok(await b.sync.sync());
  assert.equal(currentTrip(a.read())?.destination, 'Paris');
  assert.equal(currentTrip(b.read())?.destination, 'Tokyo');
  for (const item of [a.read(), b.read()]) {
    assert.equal(item.trips.length, 3);
    assert.equal(item.footprints.length, 2);
    const stops = item.trips.find(t => t.id === trip.id)!.days[0].stops;
    assert.deepEqual(stops.map(s => s.name), ['Second', 'Renamed']);
    assert.deepEqual(stops.map(s => s.visitNote), ['Upstairs', 'Window seat']);
  }
  const writes = cloud.saves;
  assert.ok(await a.sync.sync());
  assert.equal(cloud.saves, writes);
});

test('deleting a trip and an independent footprint cannot be reversed by offline edits or extra stops', async () => {
  const { a, b, cloud, trip, first } = await pair();
  a.travel.deleteTrip(trip.id);
  a.travel.removeFootprint(a.journal().footprints[0].id);
  b.travel.saveStop(stop('Offline addition'));
  b.travel.saveStop({ ...first, name: 'Changed' }, first.id);
  b.travel.saveFootprint({ ...point, note: 'Changed' }, b.journal().footprints[0].id);
  assert.ok(await a.sync.sync());
  assert.ok(await b.sync.sync());
  assert.ok(await a.sync.sync());
  for (const copy of [a.read(), b.read()]) {
    assert.equal(copy.trips.length, 0);
    assert.equal(copy.footprints.length, 0);
    assert.equal(copy.sync?.removed.length, 5);
  }
  assert.doesNotMatch(cloud.record!.payload, /Rome|Changed|mosaic|Offline|First/);
});

test('same-time changes converge and undoing a visit propagates independently of a name edit', async () => {
  const { a, b, trip, first } = await pair();
  a.travel.recordVisit(trip.id, first.id, visit);
  assert.ok(await a.sync.sync());
  assert.ok(await b.sync.sync());
  b.travel.recordVisit(trip.id, first.id);
  a.travel.saveStop({ ...first, name: 'Library' }, first.id);
  const left = versioned(a.journal());
  const right = versioned(b.journal());
  assert.deepEqual(mergeReplicas(left, right), mergeReplicas(right, left));
  assert.ok(await b.sync.sync());
  assert.ok(await a.sync.sync());
  assert.equal(currentDay(a.read())?.stops[0].name, 'Library');
  assert.equal(currentDay(a.read())?.stops[0].visitNote, undefined);
  assert.equal(currentDay(a.read())?.stops[0].visitedAt, undefined);
});

test('two conditional writers refetch and preserve changes after a real change-tag collision', async () => {
  const { a, b, cloud } = await pair();
  a.travel.saveFootprint({ ...point, name: 'Fountain' });
  b.travel.saveFootprint({ ...point, name: 'Harbour' });
  const started = gate(), resume = gate();
  cloud.onSave = async () => { cloud.onSave = undefined; started.release(); await resume.wait; };
  const slow = a.sync.sync();
  await started.wait;
  assert.ok(await b.sync.sync());
  resume.release();
  assert.ok(await slow);
  assert.equal(cloud.attempts, cloud.saves + 1);
  assert.equal(a.read().footprints.length, 3);
  assert.ok(await b.sync.sync());
  assert.equal(b.read().footprints.length, 3);
  const previous = cloud.attempts;
  cloud.conflicts = 8;
  b.travel.saveFootprint({ ...point, name: 'Beach' });
  assert.equal(await b.sync.sync(), false);
  assert.equal(cloud.attempts, previous + 5);
  assert.equal(b.read().footprints.length, 4);
  assert.match(b.sync.snapshot().detail, /changed/);
});

test('edits during network I/O persist immediately and the pending commit cannot roll them back', async () => {
  const { a, cloud } = await pair();
  const started = gate(), resume = gate();
  cloud.onSave = async () => { cloud.onSave = undefined; started.release(); await resume.wait; };
  a.travel.saveFootprint({ ...point, name: 'A' });
  const slow = a.sync.sync();
  await started.wait;
  a.travel.saveFootprint({ ...point, name: 'B' });
  await a.travel.flush();
  assert.equal(a.read().footprints.length, 3);
  const join = a.sync.sync();
  resume.release();
  assert.deepEqual(await Promise.all([slow, join]), [true, true]);
  assert.equal(a.read().footprints.length, 3);
  assert.equal(JSON.parse(cloud.record!.payload).footprints.length, 3);
  assert.equal(cloud.saves, 3);
});

test('turning sync off interrupts pending reads and survives a relaunch, even before the network responds', async () => {
  const { a, b, cloud } = await pair();
  b.travel.deleteTrip(b.journal().selected!);
  assert.ok(await b.sync.sync());
  const started = gate(), resume = gate();
  cloud.onLoad = async () => { started.release(); await resume.wait; };
  const slow = a.sync.sync();
  await started.wait;
  assert.ok(await a.sync.setEnabled(false));
  const restarted = a.restart();
  assert.equal(await restarted.sync.sync(), false);
  resume.release();
  assert.equal(await slow, false);
  assert.equal(a.read().trips.length, 1);
  assert.equal(a.sync.snapshot().state, 'off');
});

test('a live editor postpones remote changes, and a failure to save locally never reports success', async () => {
  const { a, b, cloud } = await pair();
  b.travel.saveFootprint({ ...point, name: 'Steps' });
  assert.ok(await b.sync.sync());
  cloud.onLoad = async () => { a.sync.setEditing(true); };
  assert.equal(await a.sync.sync(), false);
  assert.equal(a.sync.snapshot().state, 'ready');
  assert.equal(a.read().footprints.length, 1);
  a.sync.setEditing(false);
  cloud.onLoad = undefined;
  a.breakDisk(true);
  assert.equal(await a.sync.sync(), false);
  assert.match(a.sync.snapshot().detail, /local travel storage/);
  assert.equal(a.read().footprints.length, 1);
  a.breakDisk(false);
  const restarted = a.restart();
  assert.ok(await restarted.sync.sync());
  assert.equal(a.read().footprints.length, 2);
});

test('cloud deletion is independent, pauses offline devices and cannot be undone by retry or restart', async () => {
  const { a, b, cloud } = await pair();
  const other = b.restart();
  b.travel.saveFootprint({ ...point, name: 'Offline' });
  await b.travel.flush();
  assert.ok(await a.sync.deleteCloud());
  assert.equal(a.pref()?.enabled, false);
  const marker = cloud.record?.payload;
  assert.ok(marker);
  assert.deepEqual(Object.keys(JSON.parse(marker)).sort(), ['deleted', 'epoch', 'version']);
  assert.equal(a.read().trips.length, 1);
  assert.equal(await other.sync.sync(), false);
  assert.equal(other.sync.snapshot().enabled, false);
  assert.match(other.sync.snapshot().detail, /removed/);
  assert.equal(await b.restart().sync.sync(), false);
  assert.equal(b.read().footprints.length, 2);
  assert.equal(cloud.record?.payload, marker);
  assert.ok(await a.restart().sync.setEnabled(true));
  assert.doesNotMatch(cloud.record!.payload, /Offline/);
  assert.equal(JSON.parse(cloud.record!.payload).sync.epoch, JSON.parse(marker).epoch);
});

test('a device missing the deletion marker still detects a recreated travel copy', async () => {
  const { a, b, cloud } = await pair();
  b.travel.saveFootprint({ ...point, name: 'Offline' });
  assert.ok(await a.sync.deleteCloud());
  assert.ok(await a.sync.setEnabled(true));
  assert.equal(await b.sync.sync(), false);
  assert.equal(b.pref()?.enabled, false);
  assert.doesNotMatch(cloud.record!.payload, /Offline/);
  assert.ok(await b.sync.setEnabled(true));
  assert.match(cloud.record!.payload, /Offline/);
});

test('cloud deletion refuses to erase a copy modified between fetch and save', async () => {
  const { a, cloud } = await pair();
  const saved = cloud.record;
  cloud.conflicts = 1;
  assert.equal(await a.sync.deleteCloud(), false);
  assert.equal(a.pref()?.enabled, false);
  assert.match(a.sync.snapshot().detail, /changed/);
  assert.equal(cloud.record, saved);
  assert.equal(await a.sync.sync(), false);
});

test('cloud deletion reports a preference that cannot be saved instead of rejecting', async () => {
  const { a, cloud } = await pair();
  const saved = cloud.record;
  a.breakKeychain(true);
  assert.equal(await a.sync.deleteCloud(), false);
  assert.notEqual(a.sync.snapshot().state, 'deleting');
  assert.equal(cloud.record, saved);
  a.breakKeychain(false);
  assert.ok(await a.sync.deleteCloud());
});

test('signed-out consent never arms sync, and account changes before and during I/O fail closed', async () => {
  const { a, b, cloud } = await pair();
  const c = device(cloud);
  cloud.identity = '';
  assert.equal(await c.sync.setEnabled(true), false);
  assert.equal(c.sync.snapshot().enabled, false);
  assert.match(c.sync.snapshot().detail, /Sign in/);
  cloud.identity = 'second';
  assert.equal(await c.sync.sync(), false);
  assert.equal(await a.sync.sync(), false);
  assert.equal(a.pref()?.enabled, false);
  assert.equal(await a.sync.deleteCloud(), false);
  assert.match(a.sync.snapshot().detail, /account changed/);
  cloud.identity = 'first';
  cloud.onLoad = async () => { cloud.identity = 'second'; };
  b.travel.saveFootprint({ ...point, name: 'New' });
  assert.equal(await b.sync.sync(), false);
  assert.equal(b.pref()?.enabled, false);
  assert.equal(cloud.attempts, 1);
  assert.equal(b.read().footprints.length, 2);
});

test('an unreadable cloud document, invalid version or lost deletion history is never overwritten', async () => {
  const { a, cloud } = await pair();
  const valid = JSON.parse(cloud.record!.payload);
  for (const bad of [null, { ...valid, version: 3 }, { ...valid, newField: 1 }, { ...valid, footprints: null },
    { ...valid, sync: { ...valid.sync, stamps: [] } }, { ...valid, sync: { ...valid.sync, removed: [valid.trips[0].id] } },
    { deleted: true, epoch: 'id', version: 1, trips: [] }]) {
    cloud.record!.payload = JSON.stringify(bad);
    assert.equal(await a.sync.sync(), false);
    assert.equal(a.sync.snapshot().state, 'error');
    assert.match(a.sync.snapshot().detail, /untouched/);
  }
  cloud.record = null;
  assert.equal(await a.sync.sync(), false);
  assert.equal(a.pref()?.enabled, false);
  assert.equal(cloud.attempts, 1);
});

test('invalid journals and keychain write failures do not authorize network updates', async () => {
  const cloud = new Cloud();
  const a = device(cloud, '{');
  assert.equal(await a.sync.setEnabled(true), false);
  assert.equal(cloud.reads, 0);
  assert.match(a.sync.snapshot().detail, /local travel storage/);
  const b = device(cloud);
  b.breakKeychain(true);
  assert.equal(await b.sync.setEnabled(true), false);
  assert.equal(b.sync.snapshot().enabled, false);
  assert.match(b.sync.snapshot().detail, /preference/);
  assert.equal(cloud.attempts, 0);
});

test('local-only reading and edits keep the v1 journal backwards compatible and merge identical revisions deterministically', () => {
  const trip = buildTrip(draft);
  const start = { ...emptyJournal(), trips: [trip] };
  const change = (value: string) => reviseJournal(start, { ...start, trips: [{ ...trip, memory: value }] }, 1);
  const a = versioned(change('one'));
  const b = versioned(change('two'));
  const result = mergeReplicas(a, b);
  assert.deepEqual(result, mergeReplicas(b, a));
  const cloud = cloudJournal(result, 'epoch');
  assert.deepEqual(readCloudJournal(JSON.stringify(cloud)), cloud);
  const local = change('first');
  assert.throws(() => readJournal(JSON.stringify({ ...local, sync: { ...local.sync, removed: ['id', 'id'] } })));
  const later = reviseJournal(local, change('last'), 0);
  assert.ok(later.sync!.stamps[0].edit > local.sync!.stamps[0].edit);
});

test('concurrent additions never discard stops to fit the daily limit', () => {
  const trip = buildTrip(draft);
  trip.days[0].stops = Array.from({ length: 15 }, (_, index) => stop(String(index)));
  const original: Journal = { ...emptyJournal(), trips: [trip] };
  const create = (name: string) => {
    const next = structuredClone(original);
    next.trips[0].days[0].stops.push(stop(name));
    return versioned(reviseJournal(original, next, 20));
  };
  assert.throws(() => mergeReplicas(create('A'), create('B')), TravelCapacityConflict);
});

test('active devices check metadata only until another device changes the journal', async () => {
  const { cloud, a, b, first, trip } = await pair();
  const before = cloud.reads;
  let checks = 0;
  cloud.changeTag = async identity => {
    checks++;
    assert.equal(identity, 'first');
    return cloud.record?.changeTag ?? null;
  };
  assert.ok(await a.sync.sync());
  assert.equal(cloud.reads, before);
  assert.equal(checks, 1);
  a.travel.selectDay(1);
  assert.ok(await a.sync.sync());
  assert.equal(cloud.reads, before);
  b.travel.recordVisit(trip.id, first.id, visit);
  assert.ok(await b.sync.sync());
  assert.ok(await a.sync.sync());
  assert.equal(cloud.reads, before + 2);
  assert.equal(currentTrip(a.read())?.days[0].stops[0].visitNote, 'Upstairs');
  assert.equal(a.read().day, 1);
  assert.ok(await b.sync.deleteCloud());
  assert.equal(await a.sync.sync(), false);
  assert.equal(a.pref()?.enabled, false);
});

test('a new journal and an edit during a metadata check bypass the unchanged fast path', async () => {
  const cloud = new Cloud();
  const a = device(cloud);
  cloud.changeTag = async () => null;
  assert.ok(await a.sync.setEnabled(true));
  assert.equal(cloud.saves, 0);
  assert.ok(await a.sync.sync());
  assert.equal(cloud.reads, 1);
  cloud.changeTag = async () => {
    a.travel.saveFootprint(point);
    return null;
  };
  assert.ok(await a.sync.sync());
  assert.equal(cloud.saves, 1);
  assert.equal(a.read().footprints.length, 1);
  assert.equal(JSON.parse(cloud.record!.payload).footprints.length, 1);
});

test('a remote deletion keeps unsent guide and practice drafts local and resets the lost focus', async () => {
  const { a, b, first, trip, cloud } = await pair();
  a.travel.setFocus({ kind: 'stop', id: first.id });
  a.travel.editDraft({ question: 'Quiet seats?', situation: 'A private event', customizing: true });
  b.travel.deleteTrip(trip.id);
  assert.ok(await b.sync.sync());
  assert.ok(await a.sync.sync());
  const state = a.travel.snapshot();
  assert.equal(state.focus.kind, 'trip');
  assert.equal(state.drafts.question, 'Quiet seats?');
  assert.equal(state.drafts.situation, 'A private event');
  assert.match(state.notice!, /another device/);
  assert.doesNotMatch(cloud.record!.payload, /Quiet seats|private event/);
  assert.doesNotMatch(JSON.stringify(a.read()), /Quiet seats|private event/);
});

test('multi-year, multilingual journals larger than a regular record migrate, sync and reopen intact', async () => {
  const cloud = new Cloud();
  const footprints = Array.from({ length: 850 }, (_, index) => ({
    id: 'place-' + index, name: '喫茶店 ' + index, area: '京都', note: '静かな朝の散歩。'.repeat(64),
    date: (2000 + index % 25) + '-02-18', coordinate: { latitude: 35.01, longitude: 135.75 },
  }));
  const source = device(cloud, JSON.stringify({ ...emptyJournal(), footprints }));
  assert.ok(await source.sync.setEnabled(true));
  assert.ok(Buffer.byteLength(cloud.record!.payload) > 1024 * 1024);
  const restored = device(cloud);
  assert.ok(await restored.sync.setEnabled(true));
  const read = restored.read();
  assert.equal(read.footprints.length, footprints.length);
  assert.deepEqual(new Map(read.footprints.map(p => [p.id, p.note])), new Map(footprints.map(p => [p.id, p.note])));
  assert.ok(await restored.restart().sync.sync());
  assert.equal(cloud.saves, 1);
});

test('a native account switch pauses travel sync immediately and persists across restart', async () => {
  const { a, cloud } = await pair();
  const original = cloud.record!.payload;
  a.travel.saveFootprint({ ...point, name: 'Local only' });
  cloud.onSave = async () => {
    throw Object.assign(new Error('Private user identifier'), { code: 'ERR_CLOUDKIT_ACCOUNT_CHANGED' });
  };
  assert.equal(await a.sync.sync(), false);
  assert.equal(a.sync.snapshot().enabled, false);
  assert.match(a.sync.snapshot().detail, /account changed/);
  assert.equal(a.pref()?.enabled, false);
  assert.equal(a.read().footprints.length, 2);
  assert.equal(cloud.record!.payload, original);
  const checks = cloud.checks;
  assert.equal(await a.restart().sync.sync(), false);
  assert.equal(cloud.checks, checks);
});

test('cloud storage, device storage and bad records have actionable errors without private diagnostics', async () => {
  const { a, cloud } = await pair();
  const original = cloud.record!.payload;
  a.travel.saveFootprint({ ...point, name: 'Offline edit' });
  for (const [code, message] of [
    ['ERR_CLOUDKIT_QUOTA', /iCloud storage/],
    ['ERR_CLOUDKIT_STAGING', /device.*storage/],
    ['ERR_CLOUDKIT_SIZE', /32 MB/],
    ['ERR_CLOUDKIT_CORRUPT', /untouched/],
    ['ERR_CLOUDKIT_ACCESS', /access to iCloud/],
    ['ERR_CLOUDKIT_ACCOUNT', /Sign in/],
    ['ERR_CLOUDKIT_RETRYABLE', /when connected/],
  ] as const) {
    cloud.onSave = async () => { throw Object.assign(new Error('Private server description'), { code }); };
    assert.equal(await a.sync.sync(), false);
    const status = a.sync.snapshot();
    assert.equal(status.enabled, true);
    assert.equal(status.state, code === 'ERR_CLOUDKIT_RETRYABLE' ? 'local-only' : 'error');
    assert.match(status.detail, message);
    assert.doesNotMatch(status.detail, /Private|ERR_CLOUDKIT/);
    assert.equal(cloud.record!.payload, original);
    assert.equal(a.read().footprints.length, 2);
  }
  cloud.onSave = undefined;
  assert.ok(await a.sync.sync());
  assert.equal(JSON.parse(cloud.record!.payload).footprints.length, 2);
});

test('a failed opt-out stays paused and can be retried without re-enabling or asking iCloud', async () => {
  const { a, cloud } = await pair();
  const checks = cloud.checks;
  a.breakKeychain(true);
  assert.equal(await a.sync.setEnabled(false), false);
  assert.equal(a.sync.snapshot().enabled, false);
  assert.equal(a.sync.snapshot().state, 'disable-failed');
  assert.match(a.sync.snapshot().detail, /resume on restart/);
  a.travel.saveFootprint({ ...point, name: 'Never uploaded' });
  assert.equal(await a.sync.sync(), false);
  a.breakKeychain(false);
  assert.equal(await a.sync.setEnabled(false), true);
  assert.equal(a.sync.snapshot().state, 'off');
  assert.equal(await a.restart().sync.sync(), false);
  assert.equal(cloud.checks, checks);
  assert.equal(JSON.parse(cloud.record!.payload).footprints.length, 1);
});

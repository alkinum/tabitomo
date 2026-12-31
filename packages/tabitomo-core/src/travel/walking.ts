import type { WalkEstimate } from './itinerary';

const seconds = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** Both map services provide seconds. Subtract the direct walk before rounding. */
export function walkingEstimate(first: unknown, last?: unknown, direct?: unknown): WalkEstimate {
  if (!seconds(first)) return {};
  const extra = seconds(last) && seconds(direct) ? Math.ceil(Math.max(0, first + last - direct) / 60) : undefined;
  return { walkMinutes: Math.ceil(first / 60), extraWalkMinutes: extra };
}

export type WalkLimits = { maxWalkMinutes?: number; maxExtraWalkMinutes?: number };

function readMinutes(value: string) {
  if (/^\d+$/.test(value)) return Number(value);
  const digit = (v: string) => '零一二三四五六七八九'.indexOf(v);
  const [a, b] = value.replace(/两|兩/g, '二').split('十');
  return b === undefined ? digit(a) : 10 * (a ? digit(a) : 1) + (b ? digit(b) : 0);
}

// Recognize explicit caps attached to a walk or detour. A booking, train ride,
// coffee break or a bare "in 10 minutes" is not a walking-time constraint.
export function walkingLimits(prompt: string): WalkLimits | undefined {
  const text = prompt.normalize('NFKC').toLowerCase();
  const limits: WalkLimits = {};
  const time = /(\d{1,3}|[一二两兩三四五六七八九]?十[一二三四五六七八九]?|[零一二两兩三四五六七八九])\s*(?:[-‐‑]?\s*(extra\s+)?min(?:ute)?s?\b|分[钟鐘]?|분)/g;
  for (const match of text.matchAll(time)) {
    const i = match.index;
    if (/[\d.一二两兩三四五六七八九十百]$/.test(text.slice(0, i))) continue;
    const left = text.slice(Math.max(0, i - 60), i).split(/[，,;。!?！？]/).pop()!.trim();
    const right = text.slice(i + match[0].length, i + match[0].length + 35).trim();
    const bound = left.match(/(?:\b(?:no more than|at most|up to|within|under|less than|maximum of|max)(?: a| an)?|(?:不(?:能|可|要)?超[过過]?|最多|少[于於]|至多|[<≤]=?))$/)?.[0];
    const before = bound ? left.slice(0, -bound.length).trim() : left;
    const after = right.replace(/^(?:(?:以?[内內]|まで|이내)?(?:的|の)|以?[内內]|まで|이내|of |or less|['’])\s*/, '');
    const extra = !!match[2] || /(?:\b(?:detour|extra walk|extra walking|add(?:s|ing)?)(?: of| is| by)?|[绕繞][路行]|多走|寄り道[はが]?|우회)$/.test(before)
      || /^(?:extra\b|detour\b|out of (?:the|my) way|[绕繞][行路]|寄り道|우회)/.test(after);
    const walk = /(?:\bwalk(?:ing)?(?: for| of)?|步行|走路|徒歩|도보)$/.test(before)
      || /^(?:walk(?:ing)?\b|on foot|步行|(?:能)?走到|徒歩|도보)/.test(after);
    if (!extra && !walk) continue;
    if (!bound && !/(?:\b(?:within|at most|up to|max)|最多|至多)\s*(?:walk(?:ing)?|步行|走路|[绕繞][路行]|多走)$/.test(left)
      && !/^(?:以?[内內]|まで|이내|(?:walk|detour|on foot)?\s*(?:or less|max)\b)/.test(right)) continue;
    const key = extra ? 'maxExtraWalkMinutes' : 'maxWalkMinutes';
    const strict = bound && /^(?:under|less than|少[于於]|<$)/.test(bound);
    const max = readMinutes(match[1]) - (strict ? 1 : 0);
    limits[key] = Math.min(max, limits[key] ?? Infinity);
  }
  return Object.keys(limits).length ? limits : undefined;
}

export function withinWalkingLimits(estimate: WalkEstimate, limits: WalkLimits) {
  const { maxWalkMinutes: walk, maxExtraWalkMinutes: extra } = limits;
  return (walk === undefined || (estimate.walkMinutes !== undefined && estimate.walkMinutes <= walk))
    && (extra === undefined || (estimate.extraWalkMinutes !== undefined && estimate.extraWalkMinutes <= extra));
}

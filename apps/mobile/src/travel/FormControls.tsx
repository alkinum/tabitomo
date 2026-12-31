import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import { MapPin, Trash2 } from 'lucide-react-native';
import { pickedPin, type Coordinate } from '@tabitomo/core';
import { PinMap } from './platform';
import { mobileTravelSync } from './cloud';
import { Button, useTravel } from './ui';

// Register only the mounted form. A picker or pin preview hides the toolbar action.
export function SheetSubmit({ save }: { save(): void }) {
  const { submit } = useTravel();
  useLayoutEffect(() => {
    submit.current = save;
    return () => { submit.current = undefined; };
  }, [save, submit]);
  return null;
}

export function Remove({ title, description, action }: { title: string; description: string; action(): void }) {
  const { s } = useTravel();
  const [confirm, setConfirm] = useState(false);
  const sync = useSyncExternalStore(mobileTravelSync.subscribe, mobileTravelSync.snapshot);
  return confirm ? <View style={s.stack}>
    <Text style={s.body}>{description}</Text>
    {sync.enabled && <Text style={s.note}>This deletion will sync to your other devices.</Text>}
    <View style={s.row}>
      <Button grow danger title="Yes, delete" onPress={action} />
      <Button grow title="Keep" onPress={() => setConfirm(false)} />
    </View>
  </View> : <Button quiet danger title={title} icon={Trash2} onPress={() => setConfirm(true)} />;
}

export function PinPicker({ center, confirm, back = 'Back to stop' }: { center?: Coordinate; back?: string; confirm(pin: string): void }) {
  const { travel, s, theme } = useTravel();
  const [point, setPoint] = useState<Coordinate>();
  return <>
    <Text style={s.h3}>Pick on map</Text>
    <Text style={s.detail}>Move the map under the pin to choose a meeting spot or entrance.</Text>
    <View style={s.card}>
      <PinMap center={center} onChange={setPoint} />
      <View pointerEvents="none" style={{ position: 'absolute', top: '50%', left: '50%', marginTop: -33, marginLeft: -17 }}>
        <MapPin size={34} color="#fff" fill={theme.accent} />
      </View>
    </View>
    <Text style={s.note}>{point ? pickedPin(point) : 'Zoom in to choose a precise location.'}</Text>
    <Button primary title="Use this pin" disabled={!point} onPress={() => point && confirm(pickedPin(point))} />
    <Button quiet title={back} onPress={() => travel.clearPlaces()} />
  </>;
}

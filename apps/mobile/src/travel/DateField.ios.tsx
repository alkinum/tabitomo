import { Text, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { X } from 'lucide-react-native';
import { t, clockLabel, localeTag } from '@tabitomo/core';
import { Button, IconButton, useTravel } from './ui';

export function DateField({ title, value, change, mode, optional }: {
  title: string; value: string; change(value: string): void; mode: 'time' | 'date'; optional?: boolean;
}) {
  const { theme, s } = useTravel();
  // A fixed reference date keeps a destination wall time independent of this phone's DST transitions.
  const date = mode === 'date' ? new Date(value + 'T12:00:00Z') : new Date('2001-01-01T' + (value || '09:00') + ':00Z');
  return <View style={s.field}>
    <Text style={s.caption}>{title}</Text>
    <View style={[s.row, { minHeight: 48, gap: 0, flexWrap: 'wrap' }]}>
      {optional && !value ? <Button title={t('Set time')} onPress={() => change('09:00')} /> :
        <DateTimePicker mode={mode} display="compact" value={date} accessibilityLabel={title}
          themeVariant={theme.name} accentColor={theme.accentStrong}
          timeZoneName="UTC" locale={localeTag()} style={{ flexShrink: 1 }}
          onValueChange={(_, next) => change(mode === 'date' ? next.toISOString().slice(0, 10)
            : clockLabel(next.getUTCHours() * 60 + next.getUTCMinutes()))} />}
      {optional && !!value && <IconButton title={t('Clear time')} icon={X} onPress={() => change('')} />}
    </View>
  </View>;
}

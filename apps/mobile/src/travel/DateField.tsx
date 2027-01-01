import { t } from '@tabitomo/core';
import { Input } from './ui';

export interface DateFieldProps {
  title: string;
  value: string;
  mode: 'time' | 'date';
  change(value: string): void;
  optional?: boolean;
}
export function DateField({ title, value, change, mode }: DateFieldProps) {
  return <Input title={title} value={value} change={change} autoCorrect={false}
    placeholder={mode === 'date' ? t('YYYY-MM-DD') : t('HH:MM')} maxLength={mode === 'date' ? 10 : 5} />;
}

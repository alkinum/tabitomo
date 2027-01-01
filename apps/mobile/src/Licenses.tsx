import { useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import licenses from './licenses.json';

export default function Licenses({ color, button }: { color: string; button: (label: string, action: () => void) => ReactNode }) {
  const [selected, select] = useState<number>();
  return licenses.map((license, index) => <View key={index}>
    {button(license.title, () => select(selected === index ? undefined : index))}
    {selected === index && <Text selectable style={{ color, lineHeight: 20 }}>{license.text}</Text>}
  </View>);
}

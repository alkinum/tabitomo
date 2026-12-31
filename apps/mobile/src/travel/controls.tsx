import { requireNativeView, requireOptionalNativeModule } from 'expo';
import { Platform, View, type ViewProps } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useNativePreferences } from '../NativeChrome';
import { TRAVEL_PAGES, type TravelPage } from '@tabitomo/core';

const moduleName = 'TabitomoLayout';
const available = Platform.OS === 'ios' && requireOptionalNativeModule(moduleName);
const TabBar = available ? requireNativeView<ViewProps & {
  labels: string[];
  selection: number;
  locked: boolean;
  onTab(event: { nativeEvent: { index: number } }): void;
}>(moduleName, 'TravelTabBar') : null;

export const SystemSegments = available ? requireNativeView<ViewProps & {
  labels: string[];
  selection: number;
  disabled: number[];
  onSelect(event: { nativeEvent: { index: number } }): void;
}>(moduleName, 'TravelSegments') : null;

export const SystemButton = available ? requireNativeView<ViewProps & {
  configuration: string;
  onAction(event: { nativeEvent: { id: string } }): void;
}>(moduleName, 'TravelButton') : null;

export const pages = Object.keys(TRAVEL_PAGES) as TravelPage[];
const labels = Object.values(TRAVEL_PAGES);
const modern = !!TabBar && parseInt(String(Platform.Version), 10) >= 26;
export const floatingTabs = (page: TravelPage) => modern && page !== 'translate';

export function SystemTabs({ page, locked, go, children, canvas, inline }: {
  canvas: string; inline: boolean; page: TravelPage; locked: boolean; go(page: TravelPage): void; children: React.ReactNode;
}) {
  const { reduceTransparency } = useNativePreferences();
  if (!TabBar) return children;
  const tabs = <TabBar style={{ height: modern ? 68 : 49 }}
    labels={labels} selection={pages.indexOf(page)} locked={locked}
    onTab={({ nativeEvent: { index } }) => { if (!locked && pages[index]) go(pages[index]); }} />;
  if (inline || !floatingTabs(page)) return tabs;
  return <View pointerEvents="box-none" style={{ position: 'absolute', bottom: 0, left: 0, right: 0 }}>
    {reduceTransparency ? <View pointerEvents="none" style={{ position: 'absolute', inset: 0, backgroundColor: canvas }} /> :
      <LinearGradient pointerEvents="none" colors={[canvas + '00', canvas]}
        style={{ position: 'absolute', left: 0, right: 0, height: 90, bottom: 0 }} />}
    {tabs}
  </View>;
}

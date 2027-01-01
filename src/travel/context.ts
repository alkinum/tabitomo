import { t } from '../../packages/tabitomo-core/src/i18n';
import { createContext, useContext } from 'react';
import { Bike, BusFront, CarFront, Footprints, Plane, ShoppingBag, BedDouble, Landmark, Utensils, HeartHandshake, Bookmark } from 'lucide-react';
import type { Scene, TravelEditor, TravelPage, TravelState } from '../../packages/tabitomo-core/src/travel';
import type { AISettings } from '../utils/config/settings';

export const modeIcon = { walking: Footprints, driving: CarFront, transit: BusFront, cycling: Bike };
export const sceneIcon = {
  food: Utensils, transit: BusFront, airport: Plane, hotel: BedDouble, sightseeing: Landmark, shopping: ShoppingBag,
  help: HeartHandshake, other: Bookmark,
} satisfies Record<Scene, unknown>;
export interface Workspace {
  state: TravelState;
  settings: AISettings;
  edit(editor: TravelEditor): void;
  close(): void;
  connect(): void;
  configure(): void;
  go(page: TravelPage): void;
}
export const TravelContext = createContext<Workspace | null>(null);
export function useTravel() {
  const value = useContext(TravelContext);
  if (!value) throw new Error(t('Missing travel context.'));
  return value;
}

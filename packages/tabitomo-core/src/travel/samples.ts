import { buildTrip, buildStop, today, type Scene, type Trip } from './itinerary';
import type { LanguageCode } from '../languages';
import { msg, t } from '../i18n';

interface SampleTrip {
  city: string;
  country: string;
  theme: string;
  language: LanguageCode;
  places: [string, Scene, number, number, number, string][];
}

/** Editable starter plans. Pins are approximate landmarks, not entrances or verified opening hours. */
export const SAMPLES: SampleTrip[] = [
  { city: msg('Kyoto'), country: 'Japan', theme: msg('Temples & market stalls'), language: 'ja', places: [
    [msg('Kiyomizu-dera'), 'sightseeing', 34.995, 135.785, 90, msg('Start with the temple terrace and a slow walk downhill.')],
    [msg('Yasaka Shrine'), 'sightseeing', 35.00361, 135.77861, 45, msg('Pause by the lanterns on the way into Gion.')],
    [msg('Nishiki Market'), 'food', 35.00503, 135.76614, 75, msg('Ask a vendor what’s in season.')],
  ] },
  { city: msg('Paris'), country: 'France', theme: msg('Art along the Seine'), language: 'fr', places: [
    [msg('Musée du Louvre'), 'sightseeing', 48.861, 2.33675, 120, msg('Choose a single wing. Check tickets before visiting.')],
    [msg('Jardin des Tuileries'), 'sightseeing', 48.8639, 2.3261, 60, msg('Take a break by the pond.')],
    [msg('Musée d’Orsay'), 'sightseeing', 48.85997, 2.32653, 90, msg('Cross the river and explore the galleries.')],
  ] },
  { city: msg('Singapore'), country: 'Singapore', theme: msg('A walk around the bay'), language: 'en', places: [
    [msg('Merlion Park'), 'sightseeing', 1.28683, 103.85453, 30, msg('Look across the bay from the water’s edge.')],
    [msg('Marina Bay Sands'), 'shopping', 1.2823, 103.85853, 60, msg('Take a break indoors.')],
    [msg('Gardens by the Bay'), 'sightseeing', 1.28238, 103.86427, 120, msg('Leave time to wander through the gardens.')],
  ] },
];

export function sampleTrip(sample: SampleTrip): Trip {
  const trip = buildTrip({ destination: t(sample.city), firstDate: today(), language: sample.language, dayCount: 1 });
  trip.days[0].stops = sample.places.map(([name, scene, latitude, longitude, minutes, note]) =>
    buildStop({ name: t(name), scene, minutes, note: t(note), coordinate: { latitude, longitude } }));
  return trip;
}

export const STARTERS = [
  msg('Where can I eat like a local?'),
  msg('What can I do on a rainy afternoon?'),
  msg('How do I get around without a car?'),
];

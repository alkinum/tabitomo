import { buildTrip, buildStop, today, type Scene, type Trip } from './itinerary';
import type { LanguageCode } from '../languages';

interface SampleTrip {
  city: string;
  country: string;
  theme: string;
  language: LanguageCode;
  places: [string, Scene, number, number, number, string][];
}

/** Editable starter plans. Pins are approximate landmarks, not entrances or verified opening hours. */
export const SAMPLES: SampleTrip[] = [
  { city: 'Kyoto', country: 'Japan', theme: 'Temples & market stalls', language: 'ja', places: [
    ['Kiyomizu-dera', 'sightseeing', 34.995, 135.785, 90, 'Start with the temple terrace and a slow walk downhill.'],
    ['Yasaka Shrine', 'sightseeing', 35.00361, 135.77861, 45, 'Pause by the lanterns on the way into Gion.'],
    ['Nishiki Market', 'food', 35.00503, 135.76614, 75, 'Ask a vendor what’s in season.'],
  ] },
  { city: 'Paris', country: 'France', theme: 'Art along the Seine', language: 'fr', places: [
    ['Musée du Louvre', 'sightseeing', 48.861, 2.33675, 120, 'Choose a single wing. Check tickets before visiting.'],
    ['Jardin des Tuileries', 'sightseeing', 48.8639, 2.3261, 60, 'Take a break by the pond.'],
    ['Musée d’Orsay', 'sightseeing', 48.85997, 2.32653, 90, 'Cross the river and explore the galleries.'],
  ] },
  { city: 'Singapore', country: 'Singapore', theme: 'A walk around the bay', language: 'en', places: [
    ['Merlion Park', 'sightseeing', 1.28683, 103.85453, 30, 'Look across the bay from the water’s edge.'],
    ['Marina Bay Sands', 'shopping', 1.2823, 103.85853, 60, 'Take a break indoors.'],
    ['Gardens by the Bay', 'sightseeing', 1.28238, 103.86427, 120, 'Leave time to wander through the gardens.'],
  ] },
];

export function sampleTrip(sample: SampleTrip): Trip {
  const trip = buildTrip({ destination: sample.city, firstDate: today(), language: sample.language, dayCount: 1 });
  trip.days[0].stops = sample.places.map(([name, scene, latitude, longitude, minutes, note]) =>
    buildStop({ name, scene, minutes, note, coordinate: { latitude, longitude } }));
  return trip;
}

export const STARTERS = [
  'Where can I eat like a local?',
  'What can I do on a rainy afternoon?',
  'How do I get around without a car?',
];

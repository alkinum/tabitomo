import { interpolate, msg, t, type MessageValues } from '../i18n';
import { walkingEstimate, walkingLimits, withinWalkingLimits, type WalkLimits } from './walking';
import { greatCircle, validCoordinate, type Coordinate, type MapServices, type Place, type WalkEstimate } from './itinerary';

/** Only these categories can trigger a lookup. Neither the prompt nor a model-provided
 * URL, category string or coordinate is ever forwarded to the map tools. */
export const PLACE_TOPICS = {
  cafe: [msg('Cafés'), /\b(?:cafes?|coffee(?: shops?)?|cafeterias?)\b|咖啡[店馆館厅廳]?|カフェ|喫茶店|카페/i],
  restaurant: [msg('Restaurants'), /\b(?:restaurants?|breakfast|lunch|dinner|brunch|eat|restaurantes?|comer|comida|cenar|almorzar|manger|dejeuner|diner)\b|餐厅|餐廳|饭店|吃饭|吃飯|好吃的|美食|午餐|晚餐|早餐|レストラン|食事|ランチ|ディナー|식당|음식점|맛집/i],
  museum: [msg('Museums'), /\b(?:museums?|musees?|museos?)\b|博物[馆館]|美[术術][馆館]|박물관/i],
  park: [msg('Parks'), /\b(?:parks?|parcs?|parques?)\b|公[园園]|공원/i],
  hotel: [msg('Hotels'), /\b(?:hotels?|hoteles?)\b|酒店|飯店|旅[馆館]|ホテル|호텔/i],
  pharmacy: [msg('Pharmacies'), /\b(?:pharmacy|pharmacies|pharmacies?|drugstores?|farmacias?)\b|药店|药房|藥房|藥局|藥妝店|薬局|약국/i],
  market: [msg('Supermarkets'), /\b(?:supermarkets?|groceries|supermarches?|supermercados?)\b|超市|スーパー|슈퍼마켓/i],
  station: [msg('Transit stations'), /\b(?:(?:transit )?stations?|bus stops?|metro|subway|train stops?|gares?(?: et stations?)?|arrets? de (?:bus|tram|metro)|estacion(?:es)?|paradas?)\b|[车車]站|地[铁鐵]站|捷[运運]站|公交站|バス停|地下鉄|最寄り駅|駅|정류장|지하철역|전철역|기차역/i],
  convenience: [msg('Convenience stores'), /\b(?:convenience stores?|corner shops?|superettes?|tiendas? de conveniencia)\b|便利店|便利商店|コンビニ|편의점/i],
  bakery: [msg('Bakeries'), /\b(?:baker(?:y|ies)|boulangeries?|panaderias?)\b|[面麵]包店|パン屋|빵집/i],
  atm: [msg('ATMs'), /\b(?:atms?|cash machines?|distributeurs?(?: automatiques?)?(?: de billets)?|cajeros?(?: automaticos?)?)\b|(?:自[动動])?[提取]款[机機]|[提取]款点|현금인출기/i],
  sights: [msg('Tourist attractions'), /\b(?:sights|sightseeing|(?:tourist )?attractions(?: touristiques)?|things to (?:see|do)|places to visit|atracciones(?: turisticas)?|sitios turisticos|lugares turisticos|sites touristiques)\b|景[点點]|观光|觀光|観光(?:スポット|地|名所)?|旅游胜地|值得去的地方|好玩的|관광지/i],
} as const;
export type PlaceCategory = keyof typeof PLACE_TOPICS;

export function placeCategory(text: string, exact = false): PlaceCategory | undefined {
  // Fold combining accents for matching. Keep the original search text intact.
  const query = text.trim().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
  return (Object.keys(PLACE_TOPICS) as PlaceCategory[]).find(key => {
    const match = PLACE_TOPICS[key][1].exec(query);
    return !!match && (!exact || match[0].length === query.length);
  });
}

/** A walk time inside a translation request is sample text, not a route constraint. */
export function languageHelp(prompt: string) {
  return /\b(?:translate|pronounce|spell|how (?:to|(?:do|can|would|should) (?:i|we)) (?:say|ask|phrase)|what (?:can|should) (?:i|we) say)\b/i.test(prompt)
    || /\b(?:comment (?:dire|dit-on|on dit|dit on|demander|prononcer)|tradui(?:re|s|sez|t)|c[oó]mo (?:se (?:dice|pronuncia|escribe)|digo|decir|pregunto|preguntar|pido|pedir)|traduc(?:e|ir|ci[oó]n))(?!\w)/i.test(prompt)
    || /翻[译譯]|怎[么麼](?:[说說问問]|表[达達])|(?:用|以)[\u3400-\u9fff]{1,6}(?:[语語文]|[话話])(?:怎[么麼]|如何)?(?:[询詢]?[问問]|[说說]|表[达達])|翻訳|何と言|どう(?:言|聞)|번역|어떻게 (?:말|물어)/u.test(prompt);
}

/** Keep language help and incidental mentions out of place lookup. */
export function nearbyIntent(prompt: string) {
  const category = placeCategory(prompt);
  if (!category || languageHelp(prompt)) return;
  if (placeCategory(prompt.replace(/[?.!？。！]+$/g, ''), true)) return category;
  return /\b(?:near(?:by|est)?|where|find|suggest|recommend\w*|best|good|visit|along|between|detour|walk\w*|around|close|local|looking for|dónde|donde|cerca|cercan[oa]s?|alrededor\w*|proches?|alentours|trouver|cherche|recomiend\w*|mejor(?:es)?|meilleur\w*|conseill\w*)\b|\b(?:où|près|proximité)(?!\w)|附近|周[围圍边邊]|找|[哪那]里|哪裡|有[没沒]有|推荐|推薦|顺路|順路|順道|绕路|繞路|绕行|繞行|多走|步行|走路|徒歩|近く|近所|付近|どこ|おすすめ|探し|周辺|근처|주변|어디|찾|추천/i.test(prompt)
    || walkingLimits(prompt) ? category : undefined;
}

/** Native and JS MapKit use their own place index. Limit walking comparisons
 * to a few results so a question cannot fan out to a full matrix of directions. */
export function withAppleGuide(maps: MapServices): MapServices {
  const { search, route } = maps;
  if (!search || maps.provider !== 'Apple Maps') return maps;
  return {
    ...maps,
    async nearby(category, area, center, signal) {
      const term = PLACE_TOPICS[category][0];
      const results = await search(center ? term : [term, area].filter(Boolean).join(', '), center, signal);
      // MapKit treats a region as a search hint. Enforce the same nearby
      // radius as the Web provider before spending directions requests.
      return center ? results.filter(p => validCoordinate(p?.coordinate) && greatCircle(center, p.coordinate) <= 2500) : results;
    },
    walking: !route ? undefined : async (from, candidates, onward, signal) => {
      async function walk(a: Coordinate, b: Coordinate) {
        if (signal.aborted) return;
        try {
          const { seconds } = await route!(a, b, 'walking', signal);
          if (Number.isFinite(seconds) && seconds >= 0) return seconds;
        } catch { /* A partial estimate is still useful. */ }
      }
      const direct = onward && await walk(from, onward);
      const result: WalkEstimate[] = [];
      for (const point of candidates.slice(0, 3)) {
        if (signal.aborted) break;
        const first = await walk(from, point);
        if (first === undefined) { result.push({}); continue; }
        const last = onward && direct !== undefined ? await walk(point, onward) : undefined;
        result.push(walkingEstimate(first, last, direct));
      }
      return result;
    },
  };
}

export type GuidePlace = Place & WalkEstimate;
export type GuideLookup = 'places' | 'no-matches' | 'unavailable' | 'no-walking' | 'no-fit' | 'need-origin' | 'need-onward' | 'need-results' | 'no-service';
export interface LocalResults {
  places: GuidePlace[];
  lookup?: GuideLookup;
  limits?: WalkLimits;
  onward?: string;
}

export function cleanPlaces(found: Place[], provider?: MapServices['provider']) {
  return found.filter(p => typeof p?.name === 'string' && p.name.trim() && validCoordinate(p.coordinate)).slice(0, 8)
    .map((p): Place => ({ source: provider === 'Geoapify' ? 'geoapify' : provider === 'Apple Maps' ? 'apple' : undefined,
      name: p.name.trim().slice(0, 120), address: typeof p.address === 'string' ? p.address.trim().slice(0, 250) : undefined, coordinate: p.coordinate }));
}

export function guideCandidates(places: GuidePlace[], origin?: Coordinate) {
  return places.map(({ name, coordinate, walkMinutes, extraWalkMinutes }) => ({
    name, walkMinutes, extraWalkMinutes,
    directKm: origin && coordinate ? Math.round(greatCircle(origin, coordinate) / 100) / 10 : undefined,
  }));
}

/** Optional map context must not hold up the main action when a provider stalls.
 * Some native lookups don't reject on abort. Stop waiting for those as well. */
export async function optionalMapLookup<T>(
  parent: AbortSignal, ms: number, load: (signal: AbortSignal) => Promise<T>,
): Promise<T | undefined> {
  if (parent.aborted) return;
  const controller = new AbortController();
  const stop = () => controller.abort();
  const cancelled = new Promise<undefined>(resolve =>
    controller.signal.addEventListener('abort', () => resolve(undefined), { once: true }));
  parent.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(stop, ms);
  try { return await Promise.race([load(controller.signal), cancelled]); }
  catch { return; }
  finally { clearTimeout(timer); parent.removeEventListener('abort', stop); }
}

/** Existing visible search results win. Matrix calls are directional, start only
 * with a known origin, and never turn a straight-line distance into a time. */
export async function guidePlaces(
  maps: MapServices, prompt: string, visible: Place[], area: string, origin: Coordinate | undefined,
  next: Place | undefined, signal: AbortSignal,
): Promise<LocalResults> {
  if (languageHelp(prompt)) return { places: [] };
  const limits = walkingLimits(prompt);
  if (limits && !origin) return { places: [], limits, lookup: 'need-origin' };
  if (limits?.maxExtraWalkMinutes !== undefined && !next?.coordinate)
    return { places: [], limits, lookup: 'need-onward' };
  if (limits && (!maps.walking || (!visible.length && !maps.nearby)))
    return { places: [], limits, lookup: 'no-service' };
  let places: GuidePlace[] = visible;
  if (!places.length) {
    const category = nearbyIntent(prompt);
    if (!category || !maps.nearby || (!origin && !area)) return limits ? { places, limits, lookup: 'need-results' } : { places };
    const found = await optionalMapLookup(signal, 6000, child => maps.nearby!(category, area, origin, child, 'guide'));
    if (!found) return { places, ...(limits && { limits }), lookup: 'unavailable' };
    places = cleanPlaces(found, maps.provider);
    if (!places.length) return { places, ...(limits && { limits }), lookup: 'no-matches' };
  }
  if (origin && maps.walking) {
    const targets = places.filter(p => validCoordinate(p.coordinate)).slice(0, 5);
    if (targets.length && !signal.aborted) {
      const times = await optionalMapLookup(signal, 8000, child =>
        maps.walking!(origin, targets.map(p => p.coordinate!), next?.coordinate, child));
      if (times) {
        places = places.map(p => {
          const i = targets.indexOf(p);
          const minutes = times[i]?.walkMinutes;
          const extra = times[i]?.extraWalkMinutes;
          if (minutes === undefined || !Number.isSafeInteger(minutes) || minutes < 0) return p;
          return { ...p, walkMinutes: minutes, extraWalkMinutes: next?.coordinate && extra !== undefined
            && Number.isSafeInteger(extra) && extra >= 0 ? extra : undefined };
        });
      }
    }
    if (!limits && !places.some(p => p.walkMinutes !== undefined)) return { places, lookup: 'no-walking' };
  }
  if (limits) {
    places = places.filter(p => withinWalkingLimits(p, limits));
    if (!places.length) return { places, limits, lookup: 'no-fit' };
  }
  const onward = places.some(p => p.extraWalkMinutes !== undefined) ? next?.name : undefined;
  return { places, lookup: 'places', onward, limits };
}

export function walkLabel({ walkMinutes, extraWalkMinutes }: WalkEstimate, onward?: string) {
  if (walkMinutes === undefined) return;
  return t('{n} min walk', { n: walkMinutes }) + (extraWalkMinutes !== undefined && onward
    ? ' · ' + t('+{n} min via this stop to {place}', { n: extraWalkMinutes, place: onward }) : '');
}

const LOOKUP_TEXT: Record<GuideLookup, string> = {
  unavailable: msg('{name} lookup failed. No nearby places were verified.'),
  'need-origin': msg('Select a pinned stop or your location to check walking time.'),
  'need-onward': msg('To check a detour, select a stop and pin the next one.'),
  'need-results': msg('Search for places in Find nearby first so their walking times can be checked.'),
  'no-service': msg('Walking times are unavailable here. Check the route in Maps or ask without a time limit.'),
  'no-fit': msg('No verified routes met your walking limit.'),
  'no-matches': msg('{name} found no matching places nearby.'),
  'no-walking': msg('Places from {name}. Walking estimates unavailable.'),
  places: msg('Places from {name}'),
};
function lookupText(lookup: GuideLookup | undefined, provider: string | undefined, format: (text: string, values: MessageValues) => string) {
  return lookup && format(LOOKUP_TEXT[lookup], { name: provider || format(msg('Maps'), {}) });
}
export const guideLookupLabel = (lookup: GuideLookup | undefined, provider?: string) => lookupText(lookup, provider, t);
/** Context for the model stays in English, like the rest of its instructions. */
export const lookupAdvice = (lookup: GuideLookup | undefined) => lookupText(lookup, undefined, interpolate);

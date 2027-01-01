import { t } from '../../packages/tabitomo-core/src/i18n';
import { Map as LibreMap, Marker, NavigationControl, LngLatBounds, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { mapPoint, pickedPin, visitMarker, type Coordinate, type Place, type RouteLeg } from '../../packages/tabitomo-core/src/travel';

export type MapDay = { places: Place[]; legs?: (RouteLeg | undefined)[] };
export type OpenMap = { update(data: MapDay): void; remove(): void };
type Options = {
  center?: Coordinate;
  onPoint?(point?: string): void;
  onStop(index: number): void;
  onError(): void;
  onReady(): void;
};
const styleURL = (dark: boolean) => 'https://tiles.openfreemap.org/styles/' + (dark ? 'dark' : 'positron');
const position = (p: Coordinate): [number, number] => [p.longitude, Math.max(-85, Math.min(85, p.latitude))];

// Make roads and street labels legible on the dark style. Keep the same water
// and park cues in both appearances. Unrecognized layers keep the source style.
function colors(map: LibreMap, dark: boolean) {
  const palette: Record<string, string> = dark ? {
    background: '#1c1d21', landuse_residential: '#1d1f24', building: '#292c33', landcover_wood: '#20382e',
    landuse_park: '#244435', water: '#183d60', waterway: '#27587d', highway_path: '#4c4e55',
    highway_minor: '#393c44', highway_major_casing: '#363843', highway_major_inner: '#5a5c68',
    highway_motorway_inner: '#786a52', highway_major_subtle: '#535763', railway: '#737582',
  } : {
    park: '#d7edd3', landcover_wood: '#cee5cc', water: '#b4dcfa', waterway: '#abd8f6',
    landuse_residential: '#eeedea', building: '#e2e1dd',
  };
  for (const layer of map.getStyle().layers) {
    if (Object.prototype.hasOwnProperty.call(palette, layer.id) && ['background', 'fill', 'line'].includes(layer.type))
      map.setPaintProperty(layer.id, layer.type + '-color', palette[layer.id]);
    if (dark && layer.type === 'symbol' && layer.layout?.['text-field']) {
      map.setPaintProperty(layer.id, 'text-color', layer.id.startsWith('place') ? '#d3d4db'
        : layer.id === 'water_name' ? '#a5d3ff' : '#acb0bd');
      map.setPaintProperty(layer.id, 'text-halo-color', '#1e1f23');
    }
  }
}

export function openMap(element: HTMLElement, options: Options): OpenMap {
  const picking = !!options.onPoint;
  const isDark = () => document.documentElement.classList.contains('dark');
  let dark = isDark();
  let styled = false;
  let ready = false;
  let failed = false;
  let timer: number;
  let markers: Marker[] = [];
  let lines: [number, number][][] = [];
  let bounds: LngLatBounds | undefined;
  const map = new LibreMap({
    container: element, style: styleURL(dark), attributionControl: { compact: false },
    center: options.center ? position(options.center) : [0, 22], zoom: options.center ? 15 : 1,
    pitchWithRotate: false, dragRotate: false, scrollZoom: picking, trackResize: false,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

  const draw = () => {
    if (!styled || picking) return;
    const data = { type: 'MultiLineString' as const, coordinates: lines };
    const source = map.getSource<GeoJSONSource>('journey');
    if (source) { source.setData(data); return; }
    if (!lines.length) return;
    map.addSource('journey', { type: 'geojson', data });
    const before = map.getStyle().layers.find(l => l.type === 'symbol' && /^(highway_name|place_)/.test(l.id))?.id;
    const layout = { 'line-cap': 'round', 'line-join': 'round' } as const;
    map.addLayer({ id: 'journey-border', type: 'line', source: 'journey', layout,
      paint: { 'line-color': dark ? '#111422' : '#fff', 'line-width': 8, 'line-opacity': .9 } }, before);
    map.addLayer({ id: 'journey-line', type: 'line', source: 'journey', layout,
      paint: { 'line-color': dark ? '#abaaff' : '#5652cf', 'line-width': 4.5 } }, before);
  };
  const fit = () => {
    if (bounds && !bounds.isEmpty() && element.clientWidth && element.clientHeight)
      map.fitBounds(bounds, { padding: { left: 32, right: 74, top: 35, bottom: 60 }, maxZoom: 15.5, duration: 0 });
  };
  const update = ({ places, legs = [] }: MapDay) => {
    markers.forEach(m => m.remove());
    markers = [];
    bounds = new LngLatBounds();
    for (const [index, stop] of places.entries()) {
      const pin = mapPoint(stop, 'maplibre');
      if (!pin) continue;
      const point = position(pin);
      bounds.extend(point);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tt-number-pin';
      const marker = visitMarker(stop, index);
      button.title = marker.label;
      button.dataset.visited = String(marker.visited);
      button.setAttribute('aria-label', t('Map pin {label}', { label: marker.label }));
      button.append(document.createElement('span'));
      button.firstElementChild!.textContent = marker.glyph;
      button.onclick = event => { event.stopPropagation(); options.onStop(index); };
      markers.push(new Marker({ element: button }).setLngLat(point).addTo(map));
    }
    lines = legs.flatMap(leg => !leg || leg.etaOnly ? [] : (leg.parts || [leg.line])
      .filter(line => line.length > 1).map(line => line.map(position)));
    for (const line of lines) for (const p of line) bounds.extend(p);
    fit();
    draw();
  };
  const publishCenter = () => {
    if (failed || !ready || map.isMoving() || map.getZoom() < 10) return;
    const { lat, lng } = map.getCenter().wrap();
    options.onPoint?.(pickedPin({ latitude: lat, longitude: lng }));
  };
  if (picking) {
    map.on('movestart', () => options.onPoint?.(undefined));
    map.on('moveend', publishCenter);
    map.on('click', e => {
      // Move in stages from a world view so a country-sized tap can't set a street pin.
      const zoom = map.getZoom();
      map.jumpTo({ center: e.lngLat, zoom: zoom < 14 ? Math.min(14, zoom + 4) : zoom });
      publishCenter();
    });
  }
  const fail = () => {
    if (failed) return;
    failed = true;
    options.onPoint?.(undefined);
    options.onError();
  };
  const arm = () => { window.clearTimeout(timer); timer = window.setTimeout(fail, 18000); };
  const show = () => {
    if (failed || ready) return;
    ready = true;
    window.clearTimeout(timer);
    publishCenter();
    options.onReady();
  };
  arm();
  map.on('error', () => { if (!styled) fail(); });
  map.on('style.load', () => {
    if (failed) return;
    styled = true;
    colors(map, dark);
    draw();
    if (!Object.values(map.getStyle().sources).some(s => s.type === 'vector')) show();
  });
  // The style can load even when its TileJSON or every vector tile failed.
  // Wait for real content, ignoring errors in individual fonts or optional layers.
  map.on('sourcedata', e => {
    if (styled && e.source?.type === 'vector' && e.tile) show();
  });
  map.on('idle', () => { if (styled && !ready) fail(); });
  const theme = new MutationObserver(() => {
    if (dark === isDark() || failed) return;
    dark = isDark();
    styled = ready = false;
    options.onPoint?.(undefined);
    arm();
    map.setStyle(styleURL(dark), { diff: false });
  });
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  const resize = new ResizeObserver(() => { map.resize(); fit(); });
  resize.observe(element);
  return { update, remove() {
    failed = true;
    window.clearTimeout(timer);
    theme.disconnect();
    resize.disconnect();
    markers.forEach(m => m.remove());
    map.remove();
  } };
}

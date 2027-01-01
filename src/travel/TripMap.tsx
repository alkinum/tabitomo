import { t } from '../../packages/tabitomo-core/src/i18n';
import { useEffect, useRef, useState } from 'react';
import type { MapKit } from '@apple/mapkit-loader';
import { MapPin } from 'lucide-react';
import { coverFor, pickedPin, visitMarker, SAMPLES, type Coordinate } from '../../packages/tabitomo-core/src/travel';
import { useLocale } from '../locale';
import { mapkit, webTravel } from './platform';
import type { MapDay, OpenMap } from './openMap';

type DayView = MapDay & { onStop(index: number): void; label?: string };
type OpenViewProps = { center?: Coordinate; onPoint?(point?: string): void; data?: DayView };

function OpenView({ center, onPoint, data }: OpenViewProps) {
  const node = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(true);
  const current = useRef(data);
  current.current = data;
  const api = useRef<OpenMap | undefined>(undefined);
  useEffect(() => {
    if (failed) return;
    let disposed = false;
    const container = node.current;
    const fail = () => {
      if (disposed) return;
      onPoint?.(undefined);
      setFailed(true);
    };
    void import('./openMap').then(({ openMap }) => {
      if (disposed || !node.current) return;
      api.current = openMap(node.current, {
        center, onPoint, onError: fail,
        onReady: () => { if (!disposed) setBusy(false); },
        onStop: index => current.current?.onStop(index),
      });
      if (current.current) api.current.update(current.current);
    }).catch(fail);
    return () => {
      disposed = true;
      api.current?.remove();
      api.current = undefined;
      // A rejected WebGL context can leave a partially constructed canvas behind.
      container?.replaceChildren();
    };
  }, [center, failed, onPoint]);
  useEffect(() => {
    if (current.current) api.current?.update(current.current);
  }, [data?.places, data?.legs]);
  return <>
    <div className="tt-openmap" ref={node} aria-busy={busy && !failed} />
    {failed ? <div className="tt-map-fallback" role="status">
      <span>{onPoint ? t('Map unavailable. You can enter coordinates manually.') : t('Map unavailable. You can open the stops in Apple Maps.')}</span>
      <button type="button" className="tt-link" onClick={() => { setBusy(true); setFailed(false); }}>{t('Try again')}</button>
    </div> : busy && <div className="tt-map-fallback" role="status">{t('Loading map…')}</div>}
  </>;
}

export function TripMap(props: DayView) {
  // Both engines label their pins once, so redraw them in the new language.
  const locale = useLocale();
  if (webTravel.maps.renderer === 'mapkit') return <AppleMap key={locale} {...props} />;
  return <div className="tt-map" role="region" aria-label={props.label || t('Day map')}><OpenView key={locale} data={props} /></div>;
}

function AppleMap({ places, legs, onStop, label }: DayView) {
  const element = useRef<HTMLDivElement>(null);
  const press = useRef(onStop);
  press.current = onStop;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let disposed = false;
    let map: InstanceType<MapKit['Map']> | undefined;
    const timeout = window.setTimeout(() => { if (!disposed) setFailed(true); }, 18000);
    void mapkit().then(kit => {
      if (disposed || !element.current) return;
      map = new kit.Map(element.current, {
        showsCompass: kit.FeatureVisibility.Adaptive,
        colorScheme: document.documentElement.classList.contains('dark') ? kit.ColorScheme.Dark : kit.ColorScheme.Light,
      });
      const pins = places.flatMap((place, index) => {
        const point = place.coordinate;
        if (!point) return [];
        const marker = visitMarker(place, index);
        const pin = new kit.MarkerAnnotation(new kit.Coordinate(point.latitude, point.longitude),
          { title: place.name, accessibilityLabel: marker.label, glyphText: marker.glyph, color: marker.visited ? '#535765' : '#5145cf' });
        pin.addEventListener('select', () => press.current(index));
        return [pin];
      });
      const lines = (legs ?? []).flatMap(leg => leg && leg.line.length > 1
        ? [new kit.PolylineOverlay(leg.line.map(p => new kit.Coordinate(p.latitude, p.longitude)), {
            style: new kit.Style({ strokeColor: '#554ee8', lineWidth: 5, lineCap: 'round', lineJoin: 'round' }),
          })] : []);
      map.showItems([...pins, ...lines], { animate: false });
      setFailed(false);
      clearTimeout(timeout);
    }).catch(() => { if (!disposed) setFailed(true); });
    return () => { disposed = true; clearTimeout(timeout); map?.destroy(); };
  }, [places, legs]);
  return <div className="tt-map" role="region" aria-label={label || t('Day map')}>
    <div ref={element} style={{ height: '100%' }} />
    {failed && <p role="status">{t('Map unavailable. Open the stops in Apple Maps.')}</p>}
  </div>;
}

// Reuse local sample coordinates only to frame the initial camera, never to set a stop.
const destinations = new Map(SAMPLES.map(({ city, places }) => [
  city.toLowerCase(), { latitude: places[0][2], longitude: places[0][3] },
]));

export function PinPicker({ center, destination, onClose, back = t('Back to stop') }: {
  center?: Coordinate; destination: string; back?: string; onClose(pin?: string): void;
}) {
  const [pin, setPin] = useState<string>();
  if (webTravel.maps.renderer === 'mapkit') return <ApplePicker center={center} onClose={onClose} back={back} />;
  const initial = center ?? destinations.get(coverFor(destination) || '');
  return <div className="tt-stack">
    <div className="tt-pinmap" role="region" aria-label={t('Choose map pin')}>
      <OpenView center={initial} onPoint={setPin} />
      <MapPin size={36} aria-hidden="true" />
    </div>
    <p className="tt-small" role="status">{pin || t('Zoom in to choose a precise location.')}</p>
    <button type="button" disabled={!pin} className="tt-btn tt-primary" onClick={() => onClose(pin)}>{t('Use this pin')}</button>
    <button type="button" className="tt-link" onClick={() => onClose()}>{back}</button>
  </div>;
}

function ApplePicker({ center, onClose, back }: { center?: Coordinate; back: string; onClose(pin?: string): void }) {
  const element = useRef<HTMLDivElement>(null);
  const [point, setPoint] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let disposed = false;
    let map: InstanceType<MapKit['Map']> | undefined;
    const update = () => {
      if (disposed || !map) return;
      const { latitudeDelta, longitudeDelta } = map.region.span;
      const precise = latitudeDelta > 0 && longitudeDelta > 0 && Math.max(latitudeDelta, longitudeDelta) <= .3;
      setPoint(precise ? pickedPin(map.center) : undefined);
    };
    const moving = () => { if (!disposed) setPoint(undefined); };
    void mapkit().then(kit => {
      if (disposed || !element.current) return;
      map = new kit.Map(element.current, {
        region: center
          ? new kit.CoordinateRegion(new kit.Coordinate(center.latitude, center.longitude), new kit.CoordinateSpan(.012, .012))
          : new kit.CoordinateRegion(new kit.Coordinate(0, 0), new kit.CoordinateSpan(140, 350)),
        colorScheme: document.documentElement.classList.contains('dark') ? kit.ColorScheme.Dark : kit.ColorScheme.Light,
      });
      map.addEventListener('region-change-start', moving);
      map.addEventListener('region-change-end', update);
      update();
    }).catch(() => { if (!disposed) setFailed(true); });
    return () => {
      disposed = true;
      map?.removeEventListener('region-change-start', moving);
      map?.removeEventListener('region-change-end', update);
      map?.destroy();
    };
  }, [center]);
  return <div className="tt-stack">
    <h3>{t('Pick on map')}</h3>
    {failed ? <p role="alert">{t('Map unavailable. Enter a pin manually.')}</p> : <>
      <div className="tt-pinmap" role="region" aria-label={t('Choose map pin')}>
        <div ref={element} style={{ height: '100%' }} />
        <MapPin size={36} />
      </div>
      <p className="tt-small" role="status">{point ?? t('Zoom in to choose a precise location.')}</p>
      <button type="button" disabled={!point} className="tt-btn tt-primary" onClick={() => onClose(point)}>{t('Use this pin')}</button>
    </>}
    <button type="button" className="tt-link" onClick={() => onClose()}>{back}</button>
  </div>;
}

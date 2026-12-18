'use client';

import { memo, useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { Marker, Polyline, Tooltip, useMap } from 'react-leaflet';

import type { RawTimetable, Train } from '@/lib/simrail/types';
import { isValidPosition, projectPoint } from '@/lib/simrail/geo';
import {
  loadRailData,
  resolveRoute,
  routeArrows,
  splitRoute,
  type Point,
  type ResolvedRoute,
  type RouteKind,
} from '@/lib/simrail/route';

/**
 * The selected train's path: what it has covered (dim) and where it is going
 * (accent colour, with direction chevrons), along real track geometry.
 *
 * When no geometry can be resolved — no timetable yet, or a route entirely
 * outside the vendored dataset — it still answers "which way is it going?"
 * with a short ray along the train's current heading.
 */

interface TrainRouteLayerProps {
  train: Train;
  timetable: RawTimetable | null;
  accent: string;
  lightBasemap: boolean;
}

const AHEAD_STYLE: Record<RouteKind, L.PathOptions> = {
  track: { weight: 4.5, opacity: 0.95 },
  unplayable: { weight: 3.5, opacity: 0.8, dashArray: '8 8' },
  estimated: { weight: 2.5, opacity: 0.7, dashArray: '2 8' },
};

/** Chevron spacing in km, scaled so they stay roughly evenly spaced on screen. */
function arrowSpacingKm(zoom: number): number {
  return Math.max(0.4, 2 ** (13 - zoom) * 1.6);
}

const arrowIconCache = new Map<string, L.DivIcon>();

function arrowIcon(rotation: number, color: string): L.DivIcon {
  const rounded = Math.round(rotation / 5) * 5;
  const key = `${rounded}|${color}`;
  let icon = arrowIconCache.get(key);
  if (!icon) {
    icon = L.divIcon({
      className: 'srm-route-arrow',
      // Centred triangle pointing north, rotated to the track bearing.
      html: `<svg width="14" height="14" viewBox="0 0 24 24" style="transform:rotate(${rounded}deg)"><path d="M12 3 L20 19 L12 15 L4 19 Z" fill="${color}" stroke="rgba(0,0,0,0.55)" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7],
    });
    arrowIconCache.set(key, icon);
  }
  return icon;
}

const destinationIconCache = new Map<string, L.DivIcon>();

function destinationIcon(color: string): L.DivIcon {
  const cached = destinationIconCache.get(color);
  if (cached) return cached;
  const icon = L.divIcon({
    className: 'srm-route-end',
    html: `<span style="--route:${color}"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
  destinationIconCache.set(color, icon);
  return icon;
}

function TrainRouteLayerImpl({ train, timetable, accent, lightBasemap }: TrainRouteLayerProps) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  const [route, setRoute] = useState<{ source: RawTimetable; route: ResolvedRoute | null } | null>(
    null,
  );

  useEffect(() => {
    const onZoom = () => setZoom(map.getZoom());
    map.on('zoomend', onZoom);
    return () => {
      map.off('zoomend', onZoom);
    };
  }, [map]);

  // Geometry depends only on the timetable — resolve it once per train.
  useEffect(() => {
    if (!timetable) return;
    let cancelled = false;
    loadRailData()
      .then((rail) => {
        if (!cancelled) setRoute({ source: timetable, route: resolveRoute(timetable, rail) });
      })
      .catch(() => {
        if (!cancelled) setRoute({ source: timetable, route: null });
      });
    return () => {
      cancelled = true;
    };
  }, [timetable]);

  const resolved = route && route.source === timetable ? route.route : null;

  // Re-split on every position update; cheap next to the geometry itself.
  const split = useMemo(
    () => (resolved ? splitRoute(resolved, train.position, train.timetableIndex) : null),
    [resolved, train.position, train.timetableIndex],
  );

  const arrows = useMemo(
    () => (split ? routeArrows(split.ahead, arrowSpacingKm(zoom)) : []),
    [split, zoom],
  );

  const casing = lightBasemap ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.55)';
  const passedColor = lightBasemap ? '#71717a' : '#a1a1aa';

  // Fallback: a ray along the current heading.
  if (!split || split.ahead.length === 0) {
    if (train.bearing === null || !isValidPosition(train.position)) return null;
    const lengthM = Math.min(Math.max(train.nextSignal?.distance ?? 0, 1_500), 5_000);
    const end = projectPoint(train.position, train.bearing, lengthM);
    const ray: Point[] = [
      [train.position.lat, train.position.lng],
      [end.lat, end.lng],
    ];
    return (
      <>
        <Polyline positions={ray} pathOptions={{ color: casing, weight: 6, opacity: 0.7, interactive: false }} />
        <Polyline
          positions={ray}
          pathOptions={{ color: accent, weight: 3, dashArray: '6 6', interactive: false }}
        />
        <Marker position={ray[1]!} icon={arrowIcon(train.bearing, accent)} interactive={false} />
      </>
    );
  }

  return (
    <>
      {split.passed.length > 1 && (
        <Polyline
          positions={split.passed}
          pathOptions={{ color: passedColor, weight: 3, opacity: 0.45, interactive: false }}
        />
      )}

      {/* Casing first, so the coloured line reads on any basemap. */}
      {split.ahead.map((piece, i) => (
        <Polyline
          key={`casing-${i}`}
          positions={piece.points}
          pathOptions={{
            color: casing,
            weight: (AHEAD_STYLE[piece.kind].weight ?? 4) + 3,
            opacity: 0.6,
            interactive: false,
          }}
        />
      ))}
      {split.ahead.map((piece, i) => (
        <Polyline
          key={`ahead-${i}`}
          positions={piece.points}
          pathOptions={{ ...AHEAD_STYLE[piece.kind], color: accent, interactive: false }}
        />
      ))}

      {arrows.map((arrow, i) => (
        <Marker
          key={i}
          position={arrow.position}
          icon={arrowIcon(arrow.rotation, '#ffffff')}
          interactive={false}
          keyboard={false}
        />
      ))}

      <Marker position={split.destination} icon={destinationIcon(accent)} keyboard={false}>
        <Tooltip direction="top" offset={[0, -8]} className="srm-tooltip" opacity={1}>
          <span className="font-medium">{split.destinationName}</span>
        </Tooltip>
      </Marker>
    </>
  );
}

export const TrainRouteLayer = memo(TrainRouteLayerImpl);

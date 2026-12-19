'use client';

import { memo, useEffect, useState } from 'react';
import { Pane, Polyline } from 'react-leaflet';

import { loadGameNetwork, type GameNetwork } from '@/lib/simrail/route';

/**
 * SimRail's own network, drawn from the game's track geometry
 * (`data/rail-routes.json`): the lines you can drive in a bright colour,
 * the stretches the dataset knows but the game doesn't model in grey.
 *
 * Real-world railway tiles (OpenRailwayMap, the basemap's own rail lines)
 * show every line in Poland, so on their own they don't tell you where the
 * game ends. With this layer on, `LiveMap` greys those tiles out and this
 * draws on top of them.
 *
 * It sits in its own pane below the overlay pane, so a selected train's
 * route (drawn later, in the overlay pane) always stays on top of it.
 */

/** Board yellow, same hue as the lobby and server plate. */
export const NETWORK_COLORS = {
  dark: { line: '#ffc21a', casing: 'rgba(10, 16, 25, 0.75)', outside: '#8a93a3' },
  light: { line: '#e0a100', casing: 'rgba(20, 24, 32, 0.55)', outside: '#7c8494' },
} as const;

export const GameNetworkLayer = memo(function GameNetworkLayer({
  lightBasemap,
}: {
  lightBasemap: boolean;
}) {
  const [network, setNetwork] = useState<GameNetwork | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadGameNetwork()
      .then((data) => {
        if (!cancelled) setNetwork(data);
      })
      .catch(() => {
        // Without the data there is simply nothing to draw; the map still works.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!network) return null;
  const colors = lightBasemap ? NETWORK_COLORS.light : NETWORK_COLORS.dark;

  return (
    <Pane name="game-network" style={{ zIndex: 350 }}>
      <Polyline
        positions={network.outside}
        interactive={false}
        pathOptions={{
          color: colors.outside,
          weight: 2.5,
          opacity: 0.85,
          dashArray: '6 6',
          lineCap: 'butt',
        }}
      />
      {/* Dark casing under the bright line, so it reads on satellite and on
          the yellow-ish fields of the light basemaps alike. */}
      <Polyline
        positions={network.playable}
        interactive={false}
        pathOptions={{ color: colors.casing, weight: 6.5, opacity: 1, lineJoin: 'round' }}
      />
      <Polyline
        positions={network.playable}
        interactive={false}
        pathOptions={{ color: colors.line, weight: 3, opacity: 1, lineJoin: 'round' }}
      />
    </Pane>
  );
});

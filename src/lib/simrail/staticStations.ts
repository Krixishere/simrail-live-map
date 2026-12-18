import nonPlayableData from './data/non-playable-stations.json';
import remoteData from './data/remote-stations.json';
import type { LatLng } from './types';

/**
 * The other two station tiers SimRail's live API doesn't expose at all.
 *
 * `/stations-open` only ever returns playable dispatch posts. It says nothing
 * about stops that exist on the network but have no signal box a player can
 * take (`non-playable-stations.json`), nor about posts whose signal box is
 * physically staffed from a *different* post (`remote-stations.json`) — both
 * are static, vendored from `simrail/map-v2` (AGPL-3.0). See the
 * "Relationship to simrail/map-v2" section in the README.
 */

interface RawStaticStation {
  Name: string;
  Prefix: string;
  Latititude: number;
  Longitude: number;
  /** For remote stations: the name of the live dispatch post that controls it. */
  id: string;
}

export interface NonPlayableStation {
  name: string;
  prefix: string;
  position: LatLng;
}

export interface RemoteStation {
  name: string;
  prefix: string;
  position: LatLng;
  /** Name of the live, playable dispatch post controlling this one remotely. */
  controlledFrom: string;
}

export const NON_PLAYABLE_STATIONS: NonPlayableStation[] = (
  nonPlayableData as RawStaticStation[]
).map((s) => ({
  name: s.Name,
  prefix: s.Prefix,
  position: { lat: s.Latititude, lng: s.Longitude },
}));

export const REMOTE_STATIONS: RemoteStation[] = (remoteData as RawStaticStation[]).map((s) => ({
  name: s.Name,
  prefix: s.Prefix,
  position: { lat: s.Latititude, lng: s.Longitude },
  // A few boxes are run jointly from two posts (`"Pabianice&Łask"`).
  controlledFrom: s.id
    .split('&')
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' / '),
}));

'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { useMap } from 'react-leaflet';

import type { SteamProfile, Train } from '@/lib/simrail/types';
import { distanceMeters } from '@/lib/simrail/geo';
import { formatStoppedFor } from '@/lib/utils';
import { botAvatarSvg, escapeHtml, safeImageUrl } from './icons';

/**
 * Train markers, managed imperatively instead of as one `<Marker>` each.
 *
 * The declarative version rebuilt every train's DivIcon on every position
 * poll: a fresh HTML string, `setIcon`, the old DOM node torn down and a new
 * one parsed in — for a few hundred trains every few seconds. That was both
 * the main-thread cost behind the map's stutter and the reason trains moved
 * in visible jumps: CSS transitions can't run across a replaced element.
 *
 * Here each train keeps one long-lived DOM node, and a poll only touches what
 * actually changed (text, a class, one style property). Movement is a CSS
 * `transform` transition on the marker element lasting one poll interval,
 * so the browser's compositor glides each train to its new position instead
 * of the JS thread animating hundreds of markers per frame. The transition is
 * switched off around zooms, where Leaflet repositions markers itself.
 */

export interface TrainsLayerProps {
  trains: Train[];
  profiles: Map<string, SteamProfile>;
  selectedTrainId: string | null;
  accent: string;
  lightBasemap: boolean;
  /** Length of the glide between two position samples — the poll interval. */
  moveDurationMs: number;
  labels: { player: string; bot: string; stoppedFor: string };
  onSelectTrain: (train: Train) => void;
}

interface Entry {
  marker: L.Marker;
  train: Train;
  isPlayer: boolean;
  root: HTMLDivElement;
  pointer: HTMLSpanElement;
  avatar: HTMLSpanElement;
  label: HTMLSpanElement;
  speed: HTMLSpanElement;
  avatarUrl: string | null | undefined;
  /** Unwrapped rotation, so 350° → 10° turns 20° rather than 340°. */
  rotation: number | null;
}

/**
 * A move is glided only if it is about what the train could cover in one poll
 * at its speed (with slack for a late poll). Anything further is a respawn, a
 * missed poll or a hidden tab catching up: gliding that in a straight line
 * would cut across the countryside for seconds, so it snaps instead.
 */
const GLIDE_MIN_M = 400;
const GLIDE_SPEED_SLACK = 2.5;

/** Polls arriving this many intervals apart mean the page was throttled. */
const STALE_GAP_POLLS = 2.5;

const ANIMATE_CLASS = 'srm-animate-moves';

function tooltipHtml(train: Train, labels: TrainsLayerProps['labels']): string {
  return `<div class="flex flex-col gap-0.5">
    <span class="font-medium">${escapeHtml(train.number)} · ${escapeHtml(train.name)}</span>
    <span class="opacity-65">${escapeHtml(train.startStation)} → ${escapeHtml(train.endStation)}</span>
    <span class="opacity-65">${escapeHtml(motionText(train, labels))} · ${train.isPlayer ? labels.player : labels.bot}</span>
  </div>`;
}

/** Speed while moving, "Stopped for 7 min" while standing. */
function motionText(train: Train, labels: TrainsLayerProps['labels']): string {
  if (train.stoppedSince === null) return `${train.velocity} km/h`;
  return labels.stoppedFor.replace(
    '{time}',
    formatStoppedFor(train.stoppedSince, train.stoppedSinceExact, Date.now()),
  );
}

function buildElement(): Omit<Entry, 'marker' | 'train' | 'isPlayer' | 'avatarUrl' | 'rotation'> {
  const root = document.createElement('div');
  root.className = 'srm-train';

  const halo = document.createElement('span');
  halo.className = 'srm-train__halo';

  const pointer = document.createElement('span');
  pointer.className = 'srm-train__pointer';

  const avatar = document.createElement('span');
  avatar.className = 'srm-train__avatar';

  const label = document.createElement('span');
  label.className = 'srm-train__label';

  const speed = document.createElement('span');
  speed.className = 'srm-train__speed';

  root.append(halo, pointer, avatar, label, speed);
  return { root, pointer, avatar, label, speed };
}

function createIcon(root: HTMLElement, isPlayer: boolean): L.DivIcon {
  // Trains stay small so the map reads as a network overview.
  const size = isPlayer ? 22 : 17;
  root.style.setProperty('--size', `${size}px`);
  return L.divIcon({
    html: root,
    className: 'srm-marker srm-marker--train',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export function TrainsLayer({
  trains,
  profiles,
  selectedTrainId,
  accent,
  lightBasemap,
  moveDurationMs,
  labels,
  onSelectTrain,
}: TrainsLayerProps) {
  const map = useMap();
  const entries = useRef(new Map<string, Entry>());
  const layerGroup = useRef<L.LayerGroup | null>(null);
  /** Set while hidden: the next poll places every train without a glide. */
  const snapNext = useRef(false);
  const lastReconcileAt = useRef<number | null>(null);
  /** Re-enables glides after a snap, once the snapped frame has painted. */
  const resumeGlides = useRef<() => void>(() => {});

  // Latest callbacks/labels for handlers bound once per marker.
  const onSelectRef = useRef(onSelectTrain);
  const labelsRef = useRef(labels);
  useEffect(() => {
    onSelectRef.current = onSelectTrain;
    labelsRef.current = labels;
  });

  /* Layer lifetime + zoom handling ---------------------------------------- */
  useEffect(() => {
    const group = L.layerGroup().addTo(map);
    layerGroup.current = group;
    const container = map.getContainer();
    const store = entries.current;
    container.classList.add(ANIMATE_CLASS);

    let raf = 0;
    const pause = () => {
      cancelAnimationFrame(raf);
      container.classList.remove(ANIMATE_CLASS);
    };
    const resume = () => {
      cancelAnimationFrame(raf);
      // Two frames: let Leaflet's own post-zoom repositioning paint without
      // a transition before glides are switched back on.
      raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(() => container.classList.add(ANIMATE_CLASS));
      });
    };

    map.on('zoomstart', pause);
    map.on('zoomend', resume);
    map.on('viewreset', pause);
    map.on('moveend', resume);
    resumeGlides.current = resume;

    // Alt-tabbed away: freeze glides now, so nothing is mid-slide from a
    // minutes-old position when the page comes back. The first poll after
    // returning places every train directly, then glides resume.
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        snapNext.current = true;
        pause();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      cancelAnimationFrame(raf);
      map.off('zoomstart', pause);
      map.off('zoomend', resume);
      map.off('viewreset', pause);
      map.off('moveend', resume);
      container.classList.remove(ANIMATE_CLASS);
      group.remove();
      store.clear();
      layerGroup.current = null;
    };
  }, [map]);

  useEffect(() => {
    map.getContainer().style.setProperty('--srm-move-ms', `${moveDurationMs}ms`);
  }, [map, moveDurationMs]);

  /* Reconcile markers with the latest poll -------------------------------- */
  useEffect(() => {
    const group = layerGroup.current;
    if (!group) return;
    const store = entries.current;
    const seen = new Set<string>();

    const now = performance.now();
    const gap = lastReconcileAt.current === null ? 0 : now - lastReconcileAt.current;
    lastReconcileAt.current = now;
    // Back from a hidden tab, or polls that were throttled while the window
    // sat behind the game: place everything where it is now.
    const snapAll = snapNext.current || gap > moveDurationMs * STALE_GAP_POLLS;
    snapNext.current = false;
    const container = map.getContainer();
    if (snapAll) container.classList.remove(ANIMATE_CLASS);

    for (const train of trains) {
      seen.add(train.id);
      let entry = store.get(train.id);

      // Player ↔ bot changes the icon size, which only a new icon can do.
      if (entry && entry.isPlayer !== train.isPlayer) {
        group.removeLayer(entry.marker);
        store.delete(train.id);
        entry = undefined;
      }

      const latLng: L.LatLngTuple = [train.position.lat, train.position.lng];

      if (!entry) {
        const parts = buildElement();
        const marker = L.marker(latLng, {
          icon: createIcon(parts.root, train.isPlayer),
          keyboard: false,
          riseOnHover: true,
        });
        const created: Entry = {
          ...parts,
          marker,
          train,
          isPlayer: train.isPlayer,
          avatarUrl: undefined,
          rotation: null,
        };
        marker.on('click', () => onSelectRef.current(created.train));
        // The tooltip shares the marker's glide transition so it rides along
        // with the train, but Leaflet reuses its element between hovers: on
        // opening it would glide in from wherever it was last shown (or from
        // the map's corner the first time). Place it at once instead.
        marker.on('tooltipopen', (event: L.TooltipEvent) => {
          const element = event.tooltip.getElement();
          if (!element) return;
          element.style.transition = 'none';
          event.tooltip.update();
          void element.offsetWidth;
          element.style.transition = '';
        });
        // Built lazily on hover, from whatever the latest poll says.
        marker.bindTooltip(() => tooltipHtml(created.train, labelsRef.current), {
          direction: 'top',
          offset: [0, -20],
          className: 'srm-tooltip srm-tooltip--train',
          opacity: 1,
        });
        store.set(train.id, created);
        entry = created;
        group.addLayer(marker);
      } else {
        const previous = entry.marker.getLatLng();
        if (previous.lat !== latLng[0] || previous.lng !== latLng[1]) {
          const speedMs = (Math.max(train.velocity, entry.train.velocity) / 3.6) * (moveDurationMs / 1000);
          const glideLimit = Math.max(GLIDE_MIN_M, speedMs * GLIDE_SPEED_SLACK);
          const jumped =
            !snapAll &&
            distanceMeters({ lat: previous.lat, lng: previous.lng }, train.position) > glideLimit;
          if (jumped) snapMarker(entry.marker, latLng);
          else entry.marker.setLatLng(latLng);
        }
      }

      entry.train = train;
      updateEntry(entry, train, {
        isSelected: train.id === selectedTrainId,
        avatarUrl: train.driverSteamId ? profiles.get(train.driverSteamId)?.avatar : null,
        accent,
        lightBasemap,
      });

      const tooltip = entry.marker.getTooltip();
      if (tooltip?.isOpen()) tooltip.update();
    }

    for (const [id, entry] of store) {
      if (!seen.has(id)) {
        group.removeLayer(entry.marker);
        store.delete(id);
      }
    }

    if (snapAll && !map.getContainer().classList.contains('leaflet-zoom-anim')) {
      resumeGlides.current();
    }
  }, [map, trains, profiles, selectedTrainId, accent, lightBasemap, moveDurationMs]);

  return null;
}

/** Moves a marker (and its open tooltip) without the glide transition. */
function snapMarker(marker: L.Marker, latLng: L.LatLngTuple) {
  const elements = [marker.getElement(), marker.getTooltip()?.getElement()].filter(
    (el): el is HTMLElement => Boolean(el),
  );
  for (const el of elements) el.style.transition = 'none';
  marker.setLatLng(latLng);
  for (const el of elements) {
    void el.offsetWidth;
    el.style.transition = '';
  }
}

function updateEntry(
  entry: Entry,
  train: Train,
  options: { isSelected: boolean; avatarUrl: string | null | undefined; accent: string; lightBasemap: boolean },
) {
  const { root, pointer, avatar, label, speed } = entry;

  const className = `srm-train ${train.isPlayer ? 'is-player' : 'is-bot'}${options.isSelected ? ' is-selected' : ''}`;
  if (root.className !== className) root.className = className;

  const ring = train.isPlayer ? options.accent : options.lightBasemap ? '#52525b' : '#a1a1aa';
  if (root.style.getPropertyValue('--ring') !== ring) root.style.setProperty('--ring', ring);

  entry.marker.setZIndexOffset(options.isSelected ? 1_000 : train.isPlayer ? 700 : 500);

  // Heading pointer — rotated in place so its CSS transition can run.
  if (train.bearing === null) {
    pointer.style.display = 'none';
  } else {
    const previous = entry.rotation;
    const next =
      previous === null
        ? train.bearing
        : previous + ((((train.bearing - previous) % 360) + 540) % 360) - 180;
    if (next !== previous) {
      entry.rotation = next;
      pointer.style.transform = `rotate(${next}deg)`;
    }
    pointer.style.display = '';
  }

  const avatarUrl = safeImageUrl(options.avatarUrl);
  if (avatarUrl !== entry.avatarUrl) {
    entry.avatarUrl = avatarUrl;
    avatar.innerHTML = avatarUrl
      ? `<img src="${escapeHtml(avatarUrl)}" alt="" loading="lazy" decoding="async" />`
      : botAvatarSvg(train.number);
  }

  if (label.textContent !== train.number) label.textContent = train.number;

  // Speed while moving; while standing, for how long (from a minute up, so
  // a station stop doesn't flash a badge for a few seconds).
  let speedText = '';
  let stopped = false;
  if (train.stoppedSince === null) {
    speedText = train.velocity > 1 ? String(train.velocity) : '';
  } else if (Date.now() - train.stoppedSince >= 60_000) {
    speedText = formatStoppedFor(train.stoppedSince, train.stoppedSinceExact, Date.now());
    stopped = true;
  }
  if (speed.textContent !== speedText) speed.textContent = speedText;
  speed.classList.toggle('is-stopped', stopped);
  speed.hidden = speedText === '';
}

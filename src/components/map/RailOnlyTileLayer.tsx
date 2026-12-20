'use client';

import { createElementObject, createTileLayerComponent, updateGridLayer, withPane } from '@react-leaflet/core';
import { TileLayer as LeafletTileLayer, type Coords, type DoneCallback, type TileLayerOptions } from 'leaflet';

/**
 * OpenRailwayMap tiles with the trams taken out.
 *
 * ORM's raster styles draw every kind of rail, tram lines included, and offer
 * no style without them. In a city like Łódź the tram network outweighs the
 * railway, and once the game network greys these tiles out the tram lines
 * look exactly like track the trains could use. Trams are the one thing ORM
 * draws in pink (lines, stops and their names), so each tile is drawn to a
 * canvas and the pink pixels are cleared, along with the white halos left
 * around the tram stop names.
 *
 * If a tile can't be read (no CORS header), it is shown unchanged.
 */

const HALO_RADIUS = 3;

/**
 * ORM's tram pink (#d877b8) and every tint of it: blended into the white
 * text halos, into the transparent background at line edges, or darkened
 * where it crosses other lines. Red and blue both above green is the mark;
 * nothing else ORM draws is that colour.
 */
function isTramPink(r: number, g: number, b: number): boolean {
  return r - g >= 12 && b - g >= 8 && r >= 120 && b >= 90;
}

function isHalo(r: number, g: number, b: number): boolean {
  return r > 222 && g > 222 && b > 222;
}

/** Grows a mask by `radius` pixels, one axis at a time. */
function dilate(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const rows = new Uint8Array(mask.length);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      const to = Math.min(width - 1, x + radius);
      for (let k = Math.max(0, x - radius); k <= to; k += 1) {
        if (mask[row + k]) {
          rows[row + x] = 1;
          break;
        }
      }
    }
  }
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < height; y += 1) {
    const to = Math.min(height - 1, y + radius);
    for (let x = 0; x < width; x += 1) {
      for (let k = Math.max(0, y - radius); k <= to; k += 1) {
        if (rows[k * width + x]) {
          out[y * width + x] = 1;
          break;
        }
      }
    }
  }
  return out;
}

/**
 * Clears tram pixels from an RGBA tile in place. Halos (the white outline
 * ORM puts around text) and faint anti-aliasing go too unless they sit next
 * to something that stays — and never next to a tram, whose stop names they
 * outlined.
 */
export function stripTrams(data: Uint8ClampedArray, width: number, height: number): void {
  const n = width * height;
  const ink = new Uint8Array(n);
  const tram = new Uint8Array(n);
  for (let p = 0, i = 0; p < n; p += 1, i += 4) {
    const a = data[i + 3]!;
    if (a === 0) continue;
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    if (isTramPink(r, g, b)) {
      tram[p] = 1;
      data[i + 3] = 0;
    } else if (a >= 100 && !isHalo(r, g, b)) {
      ink[p] = 1;
    }
  }

  const nearInk = dilate(ink, width, height, HALO_RADIUS);
  const nearTram = dilate(tram, width, height, HALO_RADIUS);
  for (let p = 0, i = 0; p < n; p += 1, i += 4) {
    if (data[i + 3] === 0 || ink[p]) continue;
    if (nearTram[p] || !nearInk[p]) data[i + 3] = 0;
  }
}

class RailOnlyLayer extends LeafletTileLayer {
  override createTile(coords: Coords, done: DoneCallback): HTMLElement {
    const canvas = document.createElement('canvas');
    const size = this.getTileSize();
    canvas.width = size.x;
    canvas.height = size.y;
    canvas.setAttribute('role', 'presentation');

    const draw = (image: HTMLImageElement, clean: boolean) => {
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) return done(undefined, canvas);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      if (clean) {
        try {
          const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
          stripTrams(pixels.data, canvas.width, canvas.height);
          context.putImageData(pixels, 0, 0);
        } catch {
          // Tainted canvas: keep the tile as it came.
        }
      }
      done(undefined, canvas);
    };

    const url = this.getTileUrl(coords);
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => draw(image, true);
    image.onerror = () => {
      // Retry without CORS: shown as is rather than not at all.
      const plain = new Image();
      plain.onload = () => draw(plain, false);
      plain.onerror = (event) => done(event instanceof Error ? event : new Error('tile'), canvas);
      plain.src = url;
    };
    image.src = url;
    return canvas;
  }
}

export const RailOnlyTileLayer = createTileLayerComponent<
  LeafletTileLayer,
  TileLayerOptions & { url: string }
>(
  function createRailOnlyLayer({ url, ...options }, context) {
    return createElementObject(new RailOnlyLayer(url, withPane(options, context)), context);
  },
  function updateRailOnlyLayer(layer, props, prevProps) {
    updateGridLayer(layer, props, prevProps);
    if (props.url !== prevProps.url) layer.setUrl(props.url);
  },
);

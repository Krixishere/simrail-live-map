/**
 * Photos of real wagons and coaches of the types SimRail uses.
 *
 * Neither SimRail's API nor `railcars.json` has wagon pictures, and the game's
 * own renders are SimRail's copyright. These are freely licensed photos from
 * Wikimedia Commons, stored in `public/wagons/` and listed with their authors
 * in `public/wagons/CREDITS.md`. Each licence asks for the author to be named,
 * so the panel shows the credit under every photo.
 *
 * Keys are the lower-cased SimRail type code (`412W` -> `412w`).
 */

export interface VehiclePhotoCredit {
  author: string;
  license: string;
  /** The file's page on Wikimedia Commons. */
  sourceUrl: string;
}

export interface VehiclePhoto {
  src: string;
  credit: VehiclePhotoCredit;
}

const commons = (file: string) =>
  `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, '_'))}`;

const PHOTOS: Record<string, VehiclePhoto> = {
  // Eaos open wagon (Zastal), the game's coal and ballast wagon.
  '412w': {
    src: '/wagons/412w.webp',
    credit: {
      author: 'Petr Štefek',
      license: 'CC BY-SA 3.0 CZ',
      sourceUrl: commons('Eaos 33 51 535 6 420-8 PL PCCSZ 20080803.jpg'),
    },
  },
  // Falns self-discharging hopper (Zastal), owned by PKP.
  '441v': {
    src: '/wagons/441v.webp',
    credit: {
      author: 'Ketamin',
      license: 'CC BY-SA 2.0 DE',
      sourceUrl: commons('Falns-in-Horka.jpg'),
    },
  },
  // Sgns container flat.
  '434z': {
    src: '/wagons/434z.webp',
    credit: {
      author: 'NAC',
      license: 'CC BY-SA 4.0',
      sourceUrl: commons('Sgns 33 53 4557 929-6 RO-TOUAX Goeschenen 040715.jpg'),
    },
  },
  // Uacs powder silo wagon.
  '408s': {
    src: '/wagons/408s.webp',
    credit: {
      author: 'BB.12069',
      license: 'CC BY 2.0',
      sourceUrl: commons('Uacs CZ.jpg'),
    },
  },
  // 111A second-class coach, PKP Intercity.
  '111a': {
    src: '/wagons/111a.webp',
    credit: {
      author: 'Therud',
      license: 'CC BY-SA 4.0',
      sourceUrl: commons('Passenger coach 111A-30.jpg'),
    },
  },
  // 112A (A9ou) first-class coach.
  '112a': {
    src: '/wagons/112a.webp',
    credit: {
      author: 'Hugh Llewelyn',
      license: 'CC BY-SA 2.0',
      sourceUrl: commons('PL-IRIPK 5151 19-70511-6 (38858147701).jpg'),
    },
  },
};

export function wagonPhoto(typeCode: string): VehiclePhoto | null {
  return PHOTOS[typeCode.toLowerCase()] ?? null;
}

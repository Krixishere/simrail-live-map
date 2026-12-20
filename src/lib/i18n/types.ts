/** Shape every locale file must satisfy. Adding a key breaks all locales at
 *  compile time, which is the point — no silent missing translations. */
export interface Dictionary {
  gate: {
    title: string;
    subtitle: string;
    search: string;
    online: string;
    offline: string;
    enter: string;
    loading: string;
    noResults: string;
    region: string;
    allRegions: string;
    remember: string;
    /** Column headings of the server board. */
    colServer: string;
    colName: string;
    colStatus: string;
  };
  header: {
    drivers: string;
    bots: string;
    boxes: string;
    gameTime: string;
    changeServer: string;
    /** Opens the full server board from the header switcher. */
    allServers: string;
  };
  search: {
    title: string;
    placeholder: string;
    hint: string;
    noResults: string;
    /** Result group headings. */
    groupTrains: string;
    groupStations: string;
  };
  liveView: {
    backToMap: string;
    live: string;
    notFound: string;
    notFoundDesc: string;
    loading: string;
    /** Label of the speed bar's mark: the next signal's limit. */
    limitAtSignal: string;
    /** `{distance}` is formatted, e.g. "900 m". */
    inDistance: string;
    noLimit: string;
    nextStop: string;
  };
  layers: {
    /** Heading over the line keys. */
    legend: string;
    menuTitle: string;
    stations: string;
    bots: string;
    show: string;
    hide: string;
    railwayTracks: string;
    /** SimRail's own lines, bright over greyed real-world rail. */
    gameNetwork: string;
    gameNetworkIn: string;
    gameNetworkOut: string;
    railwaySignals: string;
    railwaySpeed: string;
    osmCaveat: string;
    nonPlayableStations: string;
    remoteStations: string;
    trainRoute: string;
    routeAhead: string;
    routePassed: string;
    routeUnplayable: string;
  };
  settings: {
    title: string;
    language: string;
    appearance: string;
    light: string;
    dark: string;
    mapStyle: string;
    mapDark: string;
    mapLight: string;
    mapVoyager: string;
    mapTerrain: string;
    mapSatellite: string;
    mapOpenRailwayMap: string;
    mapSatelliteRailway: string;
    accent: string;
    sourceCode: string;
    madeBy: string;
  };
  train: {
    /** `{time}` is filled in, e.g. "Stopped for 7 min". */
    stoppedFor: string;
    player: string;
    bot: string;
    xbox: string;
    xboxDesc: string;
    aiDriver: string;
    aiDriverDesc: string;
    outsideArea: string;
    from: string;
    to: string;
    speed: string;
    heading: string;
    nextSignal: string;
    noSignal: string;
    indicated: string;
    distance: string;
    timetable: string;
    noTimetable: string;
    consist: string;
    traction: string;
    brakeRegime: string;
    loadWeight: string;
    producer: string;
    years: string;
    maxSpeed: string;
    tareWeight: string;
    requiresDlc: string;
    centre: string;
    liveView: string;
    follow: string;
    following: string;
    delay: string;
    onTime: string;
    passThrough: string;
    technicalStop: string;
    /** What kind of train it is, from its category code. */
    kinds: Record<
      | 'express'
      | 'interregional'
      | 'regionalFast'
      | 'regional'
      | 'freight'
      | 'lightEngine'
      | 'empty'
      | 'other',
      string
    >;
    consistNotFound: string;
    consistNotFoundDesc: string;
    photoNotFound: string;
    /** `{author}` and `{license}` are filled in. */
    photoBy: string;
    vehicles: string;
    length: string;
    mass: string;
    /** `{model}` is filled in. */
    formationEmu: string;
    /** `{model}` and `{count}` (number of wagons) are filled in. */
    formationHauled: string;
    /** `{model}` is filled in. */
    formationLight: string;
    emptyLoad: string;
    front: string;
    /** `{count}` is filled in. */
    unitsOfType: string;
  };
  station: {
    playerDispatcher: string;
    aiDispatcher: string;
    onDuty: string;
    aiBox: string;
    aiBoxDesc: string;
    nearby: string;
    noNearby: string;
    difficulty: string;
    controlledFrom: string;
    playerDispatcherTip: string;
    aiDispatcherTip: string;
    prefixTip: string;
    difficultyTip: string;
    copyCoords: string;
    copied: string;
    prevPhoto: string;
    nextPhoto: string;
    photo: string;
    departures: string;
    arrivals: string;
    colTime: string;
    colTrain: string;
    colTo: string;
    colFrom: string;
    colPlatform: string;
    statusApproaching: string;
    statusHere: string;
    statusGone: string;
    statusPlanned: string;
    passing: string;
    boardEmpty: string;
    boardError: string;
    inArea: string;
    nextTrain: string;
    /** `{min}` is filled in. */
    inMin: string;
    now: string;
    gameTime: string;
    /** `{point}`: a halt this post supervises. */
    via: string;
  };
  signal: {
    stop: string;
    limit40: string;
    limit50: string;
    limit60: string;
    limit80: string;
    limit100: string;
    limit130: string;
    clear: string;
    unknown: string;
    stopDesc: string;
    limit40Desc: string;
    limit50Desc: string;
    limit60Desc: string;
    limit80Desc: string;
    limit100Desc: string;
    limit130Desc: string;
    clearDesc: string;
    unknownDesc: string;
    vmax: string;
    /** `{speed}` and `{code}` are filled in: a reading drawn as its Ie-1 class. */
    classNote: string;
    /** Credit line under the semaphore; `{author}` becomes a link. */
    artCredit: string;
  };
  cargo: {
    label: string;
    coal: string;
    ballast: string;
    sand: string;
    wood: string;
    petrol: string;
    ethanol: string;
    gas: string;
    containers: string;
    other: string;
  };
  common: {
    platform: string;
    track: string;
    continuesAs: string;
    close: string;
    steamProfile: string;
    connectionLost: string;
    loadingNetwork: string;
    /** After a number: "12 on the site". */
    onSite: string;
    /** Tooltip explaining that number. */
    onSiteTitle: string;
  };
  /** The most-watched trains and stations on a server. */
  watched: {
    /** Short header button label. */
    button: string;
    title: string;
    /** `{server}` is the server code. */
    hint: string;
    empty: string;
    /** Tooltip on a viewer count. */
    viewersTitle: string;
    /** In a train or station panel; `{n}` people, this tab included. */
    watchingNow: string;
  };
  /** Note on the server list after the map left a server; `{server}` is its code. */
  kick: {
    offlineTitle: string;
    resetTitle: string;
    unavailableTitle: string;
    offlineBody: string;
    resetBody: string;
    unavailableBody: string;
    rejoin: string;
  };
}

export const LOCALES = [
  { code: 'pl', label: 'Polski', flag: '🇵🇱' },
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'de', label: 'Deutsch', flag: '🇩🇪' },
  { code: 'cs', label: 'Čeština', flag: '🇨🇿' },
  { code: 'uk', label: 'Українська', flag: '🇺🇦' },
  { code: 'fr', label: 'Français', flag: '🇫🇷' },
  { code: 'es', label: 'Español', flag: '🇪🇸' },
  { code: 'it', label: 'Italiano', flag: '🇮🇹' },
  { code: 'ru', label: 'Русский', flag: '🇷🇺' },
  { code: 'zh', label: '中文', flag: '🇨🇳' },
] as const;

export type LocaleCode = (typeof LOCALES)[number]['code'];

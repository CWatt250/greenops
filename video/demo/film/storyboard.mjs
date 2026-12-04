// Storyboard: every cut and hit sits on the product bed's beat grid (128 BPM: beat 0.46875 s, bar 1.875 s).
// Times are seconds from the start of the film. B(n) = the n-th beat.
export const BEAT = 0.46875;
export const B = (n) => Math.round(n * BEAT * 1000) / 1000;

// scene clips: [id, first beat, last beat]
export const SCENES = [
  ['cold', 0, 16],          // the old way: measuring wheel, paper route sheet, back and forth
  ['logo', 16, 24],         // LawnWatt drop
  ['home', 24, 33],         // real home screen
  ['measure', 33, 72],      // address → satellite → trace → square feet
  ['services', 72, 96],     // what each measured area feeds: mowing, fertilizer, edging, mulch, hardscape
  ['proposal', 96, 116],    // new customer → proposal lines → price
  ['pricing', 116, 144],    // the proposal explained: every service on its own schedule
  ['accept', 144, 160],     // share link → the customer signs on their phone → accepted
  ['schedule', 160, 172],   // the week board
  ['records', 172, 180],    // clients, services, templates, forms (four flashes)
  ['route', 180, 216],      // booked order → Optimize → clean loop → Dispatch
  ['phone', 216, 250],      // crew phone: stops → Get Directions → safety check → clock in → signature → done
  ['board', 250, 260],      // office dispatch board, live
  ['crews', 260, 290],      // mowing belongs to one crew → optimize both crews at once
  ['money', 290, 304],      // invoices → record a payment → billing + QuickBooks export
  ['hours', 304, 314],      // timesheets from clock-ins
  ['chem', 314, 324],       // chemical application log
  ['profit', 324, 338],     // job costing → profitability → analytics
  ['production', 338, 360], // actual production rates → the next proposal priced from them
  ['portal', 360, 374],     // office inbox + the customer's portal on their phone
  ['finish', 374, 392],     // finish card with real totals
];

// narration: clip key → start (s). Durations come from assets/vo/vo.json.
const start = (id) => B(SCENES.find((x) => x[0] === id)[1]);
// Lines 01-07 ride the hand-timed opening scenes; the rest start a fixed offset into their scene.
const REL = {
  '22': ['services', 0.3], '23': ['pricing', 0.3],
  '08': ['accept', 0.325], '09': ['schedule', 0.275], '10': ['route', 0.3], '11': ['route', 7.2], '12': ['route', 14.2],
  '13': ['phone', 2.125], '14': ['phone', 9.725], '15': ['board', 0.2875],
  '24': ['crews', 0.3], '25': ['crews', 6.0],
  '16': ['money', 0.3], '17': ['hours', 0.2375], '18': ['chem', 0.25], '19': ['profit', 0.3125],
  '26': ['production', 0.3], '27': ['production', 5.6],
  '20': ['portal', 0.3], '21': ['finish', 0.7375],
};
export const VO = { '01': 0.35, '02': 7.9, '03': 11.5, '04': 15.6, '05': 19.5, '06': 27.45, '07': 45.25,
  ...Object.fromEntries(Object.entries(REL).map(([k, [id, off]]) => [k, Math.round((start(id) + off) * 1000) / 1000])) };

// named moments used by timeline.js and the sound cues
export const T = {
  // cold open
  c1: 0, c2: B(4), c3: B(8), cOut: B(14),
  // logo
  drop: B(16),
  // home
  home: B(24), ringJobs: 13.75, ringCrews: 14.3, ringRev: 14.85,
  // measure
  m0: B(33), mClickSearch: B(34.5), mType0: 16.32, mTypeStep: 0.125, mSuggest: 17.62, mPick: B(38), mZoomOut: B(40),
  mPlaza: B(41), mArea: B(42),
  trace: { bowl: [20.4, 22.0], northwest: [22.1, 23.0], northeast: [23.1, 24.0], walk: [24.2, 24.8], bed: [24.85, 25.4], curb: [25.45, 26.0] },
  mCount: [25.8, B(58)], mDone: B(58), mPanel: 27.55, mRingTurf: 28.35, mRingPrice: 30.3, mPull: 31.6,
  mGenShot: B(70.5), mGenClick: B(71.5),
  // proposal
  p0: B(96), pType0: 45.8, pTypeStep: 0.075, pSelect: B(100), pCreate: B(101), pFly: 48.45, pRingQty: 49.1, pRingVisit: B(106),
  pReview: B(109), pRingAnnual: B(110.5),
  end: B(392),
};

// UI sounds (assets/sfx/<cue>.mp3) on picture events
export const SFX = [
  { t: T.c1, cue: 'card-snap', vol: 0.5 }, { t: T.c2, cue: 'paper-flip', vol: 0.6 }, { t: T.c3, cue: 'card-snap', vol: 0.5 },
  { t: T.cOut - 1.9, cue: 'riser', vol: 0.55 },
  { t: T.drop, cue: 'impact-bass-1', vol: 0.9 }, { t: T.drop + 0.5, cue: 'sparkle', vol: 0.35 },
  { t: T.home - 0.15, cue: 'whoosh', vol: 0.5 },
  { t: T.ringJobs, cue: 'pop', vol: 0.4 }, { t: T.ringCrews, cue: 'pop', vol: 0.4 }, { t: T.ringRev, cue: 'pop', vol: 0.45 },
  { t: T.m0 - 0.12, cue: 'whoosh-short', vol: 0.5 },
  { t: T.mClickSearch, cue: 'click', vol: 0.5 },
  ...Array.from({ length: 10 }, (_, i) => ({ t: T.mType0 + i * T.mTypeStep, cue: 'key-press', vol: 0.28 })),
  { t: T.mPick, cue: 'click', vol: 0.55 }, { t: T.mPick + 0.05, cue: 'whoosh', vol: 0.45 },
  { t: T.mZoomOut, cue: 'click-soft', vol: 0.45 },
  { t: T.mPlaza, cue: 'card-snap', vol: 0.5 }, { t: T.mArea, cue: 'click', vol: 0.5 },
  ...Object.values(T.trace).flatMap(([a, z]) => [{ t: a, cue: 'click-soft', vol: 0.35 }, { t: z, cue: 'pop', vol: 0.45 }]),
  { t: T.mCount[0], cue: 'data-pulse', vol: 0.4 }, { t: T.mDone, cue: 'ui-lock', vol: 0.7 },
  { t: T.mRingTurf, cue: 'chime', vol: 0.4 }, { t: T.mRingPrice, cue: 'pop', vol: 0.4 },
  { t: T.mGenClick, cue: 'click', vol: 0.55 }, { t: T.p0 - 0.05, cue: 'whoosh-short', vol: 0.45 },
  ...Array.from({ length: 13 }, (_, i) => ({ t: T.pType0 + i * T.pTypeStep, cue: 'key-press', vol: 0.25 })),
  { t: T.pSelect, cue: 'click-soft', vol: 0.45 }, { t: T.pCreate, cue: 'click', vol: 0.55 }, { t: T.pCreate + 0.04, cue: 'whoosh', vol: 0.5 },
  { t: T.pFly, cue: 'send-swoosh', vol: 0.45 }, { t: T.pRingQty, cue: 'ui-lock', vol: 0.55 },
  { t: T.pRingVisit, cue: 'chime', vol: 0.45 }, { t: T.pReview, cue: 'card-snap', vol: 0.5 }, { t: T.pRingAnnual, cue: 'award-chime', vol: 0.5 },
];

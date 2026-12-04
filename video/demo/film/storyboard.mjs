// Storyboard: every cut and hit sits on the product bed's beat grid (128 BPM: beat 0.46875 s, bar 1.875 s).
// Times are seconds from the start of the film. B(n) = the n-th beat.
export const BEAT = 0.46875;
export const B = (n) => Math.round(n * BEAT * 1000) / 1000;

// scene clips: [id, first beat, last beat]
export const SCENES = [
  ['cold', 0, 16],        // the old way: measuring wheel, paper route sheet, back and forth
  ['logo', 16, 24],       // LawnWatt drop
  ['home', 24, 33],       // real home screen
  ['measure', 33, 72],    // address → satellite → trace → square feet
  ['proposal', 72, 92],   // new customer → proposal lines → price
  ['accept', 92, 108],    // share link → the customer signs on their phone → accepted
  ['schedule', 108, 120], // the week board
  ['records', 120, 128],  // clients, services, templates, forms (four flashes)
  ['route', 128, 164],    // booked order → Optimize → clean loop → Dispatch
  ['phone', 164, 198],    // crew phone: today's stops → Get Directions → safety check → clock in → signature → done
  ['board', 198, 208],    // office dispatch board, live
  ['money', 208, 222],    // invoices → record a payment → billing + QuickBooks export
  ['hours', 222, 232],    // timesheets from clock-ins
  ['chem', 232, 242],     // chemical application log
  ['profit', 242, 256],   // job costing → profitability → analytics
  ['portal', 256, 270],   // office inbox + the customer's portal on their phone
  ['finish', 270, 288],   // finish card with real totals
];

// narration: clip key → start (s). Durations come from assets/vo/vo.json.
export const VO = { '01': 0.35, '02': 7.9, '03': 11.5, '04': 15.6, '05': 19.5, '06': 27.45, '07': 34.0,
  '08': 43.45, '09': 50.9, '10': 60.3, '11': 67.2, '12': 74.2, '13': 79.0, '14': 86.6, '15': 93.1,
  '16': 97.8, '17': 104.3, '18': 109.0, '19': 113.75, '20': 120.3, '21': 127.3 };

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
  trace: { bowl: [20.4, 22.0], northwest: [22.1, 23.0], northeast: [23.1, 24.0], walk: [24.2, 24.9], bed: [25.0, 25.7] },
  mCount: [25.8, B(58)], mDone: B(58), mPanel: 27.55, mRingTurf: 28.35, mRingPrice: 30.3, mPull: 31.6,
  mGenShot: B(70.5), mGenClick: B(71.5),
  // proposal
  p0: B(72), pType0: 34.55, pTypeStep: 0.075, pSelect: B(76), pCreate: B(77), pFly: 37.2, pRingQty: 37.85, pRingVisit: B(82),
  pReview: B(85), pRingAnnual: B(86.5),
  end: B(288),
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

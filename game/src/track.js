// Pantai Senja Circuit: one closed spline through twelve control points —
// a fast beach straight, a tightening hairpin, an S-bend through the palm
// grove and a long final corner past the grandstand. The dirt cut across
// the hairpin is the shortcut: slower surface, much shorter line, and the
// item boxes never spawn on it, so taking it is a real trade-off.

import { TRACK_HALF_WIDTH, WORLD_W, WORLD_H } from './config.js';
import { mulberry32 } from './random.js';

const CONTROL = [
  [520, 1380], [1050, 1450], [1620, 1400], [2050, 1180],
  [2180, 820], [1960, 520], [1560, 430], [1280, 640],
  [1020, 470], [700, 380], [430, 620], [380, 1020],
];

const SAMPLES = 720;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack() {
  const pts = [];
  const n = CONTROL.length;
  const per = SAMPLES / n;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < per; j++) pts.push(catmullRom(p0, p1, p2, p3, j / per));
  }
  const samples = pts.map(([x, y], i) => {
    const [nx, ny] = pts[(i + 1) % SAMPLES];
    const [px, py] = pts[(i - 1 + SAMPLES) % SAMPLES];
    let tx = nx - px, ty = ny - py;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len; ty /= len;
    return { x, y, tx, ty, nx: -ty, ny: tx, curve: 0 };
  });
  // Curvature ahead of each sample, so AI (and the racing line) can brake
  // for corners before they arrive.
  for (let i = 0; i < SAMPLES; i++) {
    const a = samples[i], b = samples[(i + 26) % SAMPLES];
    let turn = Math.atan2(b.ty, b.tx) - Math.atan2(a.ty, a.tx);
    if (turn > Math.PI) turn -= Math.PI * 2;
    if (turn < -Math.PI) turn += Math.PI * 2;
    a.turn = turn; // signed: which way the road bends, for apex lines
    a.curve = Math.abs(turn);
  }
  let length = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const a = samples[i], b = samples[(i + 1) % SAMPLES];
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }

  // The shortcut: a dirt chord cutting the hairpin between two samples.
  const cutA = Math.round(SAMPLES * 0.545);
  const cutB = Math.round(SAMPLES * 0.665);
  const shortcut = {
    a: { x: samples[cutA].x, y: samples[cutA].y },
    b: { x: samples[cutB].x, y: samples[cutB].y },
    halfWidth: 58,
    fromIndex: cutA,
    toIndex: cutB,
  };

  // Item-box rows across the asphalt, and boost pads on the exits.
  // One row sits on the hairpin arc the dirt shortcut skips: taking the
  // cut means giving up those boxes, which is the trade-off that matters.
  const boxRows = [0.09, 0.27, 0.44, 0.605, 0.72, 0.88].map((f) => Math.round(SAMPLES * f));
  const itemBoxes = [];
  for (const idx of boxRows) {
    const s = samples[idx];
    for (const off of [-46, 0, 46]) {
      itemBoxes.push({ x: s.x + s.nx * off, y: s.y + s.ny * off, index: idx, taken: 0, spin: (idx + off) % 6 });
    }
  }
  const boostPads = [0.175, 0.5, 0.79, 0.965].map((f) => {
    const idx = Math.round(SAMPLES * f);
    const s = samples[idx];
    return { x: s.x, y: s.y, angle: Math.atan2(s.ty, s.tx), index: idx };
  });

  return {
    samples, count: SAMPLES, length, shortcut, itemBoxes, boostPads,
    halfWidth: TRACK_HALF_WIDTH, worldW: WORLD_W, worldH: WORLD_H,
    startIndex: 0,
  };
}

/** Nearest centreline sample to (x, y), searching a window around `hint`. */
export function nearestSample(track, x, y, hint) {
  const N = track.count;
  let best = hint, bestD = Infinity;
  for (let k = -70; k <= 90; k++) {
    const i = ((hint + k) % N + N) % N;
    const s = track.samples[i];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

function distToSegment(px, py, a, b) {
  const vx = b.x - a.x, vy = b.y - a.y;
  const wx = px - a.x, wy = py - a.y;
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(px - (a.x + vx * t), py - (a.y + vy * t));
}

/** What the kart is driving on: 'asphalt', 'dirt' (shortcut) or 'grass'. */
export function surfaceAt(track, x, y, centreDist) {
  if (centreDist <= track.halfWidth) return 'asphalt';
  const sc = track.shortcut;
  if (distToSegment(x, y, sc.a, sc.b) <= sc.halfWidth) return 'dirt';
  return 'grass';
}

/** A point on the racing line `ahead` samples past `index`, offset sideways. */
export function linePoint(track, index, ahead, offset) {
  const s = track.samples[((index + ahead) % track.count + track.count) % track.count];
  return { x: s.x + s.nx * offset, y: s.y + s.ny * offset, sample: s };
}

/** Deterministic scenery: palms, rocks, tents and lanterns kept off-track. */
export function buildScenery(track, seed) {
  const rand = mulberry32(seed);
  const items = [];
  const clearOfTrack = (x, y, margin) => {
    for (let i = 0; i < track.count; i += 6) {
      const s = track.samples[i];
      if (Math.hypot(s.x - x, s.y - y) < track.halfWidth + margin) return false;
    }
    return distToSegment(x, y, track.shortcut.a, track.shortcut.b) > track.shortcut.halfWidth + margin;
  };
  let guard = 0;
  while (items.length < 150 && guard++ < 4000) {
    const x = 60 + rand() * (WORLD_W - 120);
    const y = 60 + rand() * (WORLD_H - 120);
    if (!clearOfTrack(x, y, 34)) continue;
    // Keep palms and rocks out of the infield lake and the sea.
    const lakeD = ((x - 1180) / 330) ** 2 + ((y - 900) / 220) ** 2;
    if (lakeD < 1 || y > WORLD_H - 150) continue;
    const r = rand();
    items.push({
      kind: r < 0.52 ? 'palm' : r < 0.72 ? 'rock' : r < 0.86 ? 'bush' : 'lantern',
      x, y, scale: 0.75 + rand() * 0.8, rot: rand() * Math.PI * 2, tone: rand(),
    });
  }
  // Festival tents and the grandstand by the start straight.
  for (let i = 0; i < 5; i++) {
    items.push({
      kind: 'tent', x: 760 + i * 130, y: 1175, scale: 1,
      rot: 0, tone: i / 5,
    });
  }
  items.push({ kind: 'grandstand', x: 1660, y: 1135, scale: 1, rot: 0, tone: 0 });
  return items;
}

// The race itself: eight karts, fixed-step physics with real drift, item
// boxes that hand stronger items to whoever is losing, shells, bananas, a
// star that spins rivals on contact, and AI that brakes for corners, hunts
// the racing line and uses its items. No DOM in here — render.js draws the
// state this file keeps, which is also what the play-tests drive headlessly.

import {
  COUNTDOWN_SECONDS, DIFFICULTIES, DRIFT, ITEMS, ITEM_BOX_RESPAWN,
  ITEM_TABLES, KART, RACERS, SHELL_LIFE, SHELL_SPEED,
} from './config.js';
import { buildScenery, buildTrack, linePoint, nearestSample, surfaceAt } from './track.js';
import { mulberry32 } from './random.js';

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

export function createWorld(seed = 7) {
  const track = buildTrack();
  return {
    track,
    scenery: buildScenery(track, seed),
    seed,
    rand: mulberry32(seed * 7919 + 13),
    phase: PHASE_COUNTDOWN,
    countdown: COUNTDOWN_SECONDS,
    time: 0,
    laps: 3,
    difficulty: 'pro',
    karts: [],
    bananas: [],
    shells: [],
    particles: [],
    skids: [],
    events: [],
    banner: '',
    bannerUntil: 0,
    playerIndex: 0,
    results: null,
  };
}

function makeKart(world, racer, gridSlot) {
  const { track } = world;
  // Two columns behind the start line, player in the last row: the first
  // lap is a charge through the pack, which is where the fun is.
  const row = Math.floor(gridSlot / 2);
  const col = gridSlot % 2 === 0 ? -38 : 38;
  const back = 46 + row * 62;
  const idx = ((track.startIndex - Math.round(back / (track.length / track.count))) % track.count + track.count) % track.count;
  const s = track.samples[idx];
  return {
    racer, index: gridSlot, isPlayer: gridSlot === 0,
    x: s.x + s.nx * col, y: s.y + s.ny * col,
    vx: 0, vy: 0, heading: Math.atan2(s.ty, s.tx), speed: 0,
    sampleIndex: idx, centreDist: Math.abs(col), surface: 'asphalt',
    progress: -back / (track.length / track.count), // in samples, unwrapped
    lap: 1, lapStart: 0, lapTimes: [], bestLap: null,
    position: gridSlot + 1, finished: false, finishTime: null,
    item: null, itemCharges: 0, itemCooldown: 0,
    boostUntil: 0, starUntil: 0, spinUntil: 0, graceUntil: 0,
    drifting: false, driftDir: 0, driftCharge: 0, driftTier: 0,
    aiOffset: (world.rand() - 0.5) * 70, aiWobble: world.rand() * Math.PI * 2,
    wrongWay: false, offroad: false, wheelSpin: 0,
  };
}

export function resetRace(world, { laps = 3, difficulty = 'pro', seed = world.seed } = {}) {
  world.rand = mulberry32(seed * 7919 + 13);
  world.laps = laps;
  world.difficulty = difficulty;
  world.phase = PHASE_COUNTDOWN;
  world.countdown = COUNTDOWN_SECONDS;
  world.time = 0;
  world.bananas = [];
  world.shells = [];
  world.particles = [];
  world.skids = [];
  world.events = [];
  world.banner = '';
  world.results = null;
  world.finishAt = null;
  for (const box of world.track.itemBoxes) box.taken = 0;
  // Player starts last; rivals fill the grid ahead in roster order.
  const order = [1, 2, 3, 4, 5, 6, 7, 0];
  world.karts = order.map((racerIdx, slot) => {
    const kart = makeKart(world, RACERS[racerIdx], slot);
    kart.isPlayer = racerIdx === 0;
    if (kart.isPlayer) world.playerIndex = slot;
    return kart;
  });
  updatePositions(world);
  return world;
}

export function playerKart(world) {
  return world.karts[world.playerIndex];
}

function emit(world, type, kart, extra = {}) {
  world.events.push({ type, kart: kart ? kart.index : -1, at: world.time, ...extra });
}

function showBanner(world, text, seconds = 2.4) {
  world.banner = text;
  world.bannerUntil = world.time + seconds;
}

function rollItem(world, position) {
  const table = ITEM_TABLES[position <= 2 ? 0 : position <= 5 ? 1 : 2];
  let total = 0;
  for (const [, w] of table) total += w;
  let roll = world.rand() * total;
  for (const [item, w] of table) {
    roll -= w;
    if (roll <= 0) return item;
  }
  return table[0][0];
}

function giveItem(world, kart) {
  kart.item = rollItem(world, kart.position);
  kart.itemCharges = ITEMS[kart.item].charges || 1;
  kart.itemCooldown = kart.isPlayer ? 0 : 0.8 + world.rand() * 2.2;
  emit(world, 'pickup', kart, { item: kart.item });
}

function spinKart(world, kart, byStar = false) {
  if (world.time < kart.graceUntil || world.time < kart.starUntil) return false;
  kart.spinUntil = world.time + KART.spinSeconds;
  kart.graceUntil = kart.spinUntil + KART.hitGrace;
  kart.drifting = false;
  kart.driftCharge = 0;
  kart.driftTier = 0;
  kart.item = null;
  kart.itemCharges = 0;
  emit(world, byStar ? 'starHit' : 'spin', kart);
  burst(world, kart.x, kart.y, '#ffffff', 14, 130);
  return true;
}

export function burst(world, x, y, color, count, speed) {
  for (let i = 0; i < count; i++) {
    const a = world.rand() * Math.PI * 2;
    const v = speed * (0.35 + world.rand() * 0.85);
    world.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 0.45 + world.rand() * 0.5, age: 0, color, size: 2 + world.rand() * 3.5,
    });
  }
  if (world.particles.length > 700) world.particles.splice(0, world.particles.length - 700);
}

export function useItem(world, kart) {
  if (!kart.item || world.phase !== PHASE_RACING || kart.finished) return;
  if (world.time < kart.spinUntil) return;
  const item = kart.item;
  if (item === 'chili' || item === 'triple') {
    kart.boostUntil = Math.max(kart.boostUntil, world.time) + ITEMS[item].boost;
    emit(world, 'boost', kart);
    burst(world, kart.x, kart.y, '#ffb347', 16, 160);
  } else if (item === 'banana') {
    const bx = kart.x - Math.cos(kart.heading) * 40;
    const by = kart.y - Math.sin(kart.heading) * 40;
    world.bananas.push({ x: bx, y: by, owner: kart.index, born: world.time });
    emit(world, 'drop', kart);
  } else if (item === 'shell') {
    world.shells.push({
      x: kart.x + Math.cos(kart.heading) * 42,
      y: kart.y + Math.sin(kart.heading) * 42,
      vx: Math.cos(kart.heading) * (SHELL_SPEED + Math.max(0, kart.speed) * 0.35),
      vy: Math.sin(kart.heading) * (SHELL_SPEED + Math.max(0, kart.speed) * 0.35),
      owner: kart.index, born: world.time, sampleIndex: kart.sampleIndex,
    });
    emit(world, 'shell', kart);
  } else if (item === 'star') {
    kart.starUntil = world.time + ITEMS.star.seconds;
    emit(world, 'star', kart);
    burst(world, kart.x, kart.y, '#ffe45e', 26, 190);
  }
  kart.itemCharges -= 1;
  if (kart.itemCharges <= 0) kart.item = null;
  kart.itemCooldown = 0.35;
}

/** What an AI driver wants this step: throttle, steer, drift, item. */
function aiControl(world, kart, dt) {
  const diff = DIFFICULTIES[world.difficulty];
  const speedNow = Math.hypot(kart.vx, kart.vy);
  const lookAhead = Math.round(16 + speedNow * 0.11);
  kart.aiWobble += dt * 0.35;
  // Racing line: swing wide, then cut toward the apex of the corner ahead.
  const corner = world.track.samples[(kart.sampleIndex + 40) % world.track.count];
  const apex = Math.max(-52, Math.min(52, corner.turn * 240));
  let offset = kart.aiOffset * 0.45 + Math.sin(kart.aiWobble) * 14 - apex;
  // Dodge bananas sitting on the line.
  for (const b of world.bananas) {
    const d = Math.hypot(b.x - kart.x, b.y - kart.y);
    if (d < 120) offset += (kart.x - b.x) > 0 ? 34 : -34;
  }
  // Hunt an item box when empty-handed.
  let target = linePoint(world.track, kart.sampleIndex, lookAhead, offset);
  if (!kart.item) {
    let best = null, bestD = 340;
    for (const box of world.track.itemBoxes) {
      if (box.taken > world.time) continue;
      const aheadBy = ((box.index - kart.sampleIndex) % world.track.count + world.track.count) % world.track.count;
      if (aheadBy > 85) continue; // only boxes up the road, never behind
      const d = Math.hypot(box.x - kart.x, box.y - kart.y);
      if (d < bestD) { bestD = d; best = box; }
    }
    if (best) target = best;
  }
  const want = Math.atan2(target.y - kart.y, target.x - kart.x);
  const diffAngle = wrapAngle(want - kart.heading);
  const steer = Math.max(-1, Math.min(1, diffAngle * 2.6));
  // Brake for the corner that is coming, not the one we are in.
  const ahead = world.track.samples[(kart.sampleIndex + 34) % world.track.count];
  const cornerFactor = Math.max(0.52, 1 - ahead.curve * 1.15);
  // Mild rubber-banding keeps the pack honest without feeling scripted.
  const player = playerKart(world);
  const gap = (player.progress - kart.progress) / world.track.count; // laps
  const rubber = 1 + Math.max(-diff.rubber, Math.min(diff.rubber, gap * 0.55));
  const pace = kart.racer.skill * diff.aiSpeed * rubber * (0.965 + diff.aiSkill * 0.035);
  const targetSpeed = KART.topSpeed * pace * cornerFactor;
  // Latch the drift through the corner: a driver who lifts off the moment
  // the nose points the right way never charges a mini-turbo.
  if (Math.abs(diffAngle) > 0.5 && speedNow > DRIFT.minSpeed + 25) {
    kart.aiDriftUntil = world.time + 0.95;
    kart.aiDriftSteer = Math.sign(diffAngle);
  }
  const aiDrifting = world.time < (kart.aiDriftUntil || 0) && speedNow > DRIFT.minSpeed;
  return {
    throttle: speedNow < targetSpeed ? 1 : 0,
    brake: speedNow > targetSpeed * 1.12 && Math.abs(diffAngle) > 0.35,
    steer: aiDrifting ? kart.aiDriftSteer * 0.85 : steer,
    drift: aiDrifting,
    useItem: Boolean(kart.item) && kart.itemCooldown <= 0 &&
      world.rand() < dt * (0.25 + kart.racer.aggression * 0.9),
  };
}

function stepKart(world, kart, control, dt) {
  const now = world.time;
  const spinning = now < kart.spinUntil;
  const boosting = now < kart.boostUntil || now < kart.starUntil;
  const fx = Math.cos(kart.heading), fy = Math.sin(kart.heading);
  let fSpeed = kart.vx * fx + kart.vy * fy;
  let lSpeed = -kart.vx * fy + kart.vy * fx;

  kart.steerVisual = (kart.steerVisual || 0) +
    ((control.steer || 0) - (kart.steerVisual || 0)) * Math.min(1, dt * 14);
  if (spinning) {
    // Exactly one full turn over the spin, ending on the original heading.
    kart.heading += dt * (Math.PI * 2 / KART.spinSeconds);
    fSpeed *= Math.max(0, 1 - dt * 3.2);
    lSpeed *= Math.max(0, 1 - dt * 3.2);
  } else {
    // Steering: sharper while drifting, useless at a standstill.
    const speedFactor = Math.min(1, Math.abs(fSpeed) / 130);
    const turn = KART.turnRate * (kart.drifting ? DRIFT.steerBonus : 1);
    kart.heading += control.steer * turn * speedFactor * dt * (fSpeed < 0 ? -1 : 1);

    // Drift state: hold drift + steer at speed to charge a mini-turbo.
    const wantDrift = control.drift && Math.abs(control.steer) > 0.25 &&
      fSpeed > DRIFT.minSpeed && kart.surface !== 'grass';
    if (wantDrift && !kart.drifting) {
      kart.drifting = true;
      kart.driftDir = Math.sign(control.steer);
      kart.driftCharge = 0;
      kart.driftTier = 0;
    }
    if (kart.drifting) {
      const holdingLine = control.drift && Math.abs(control.steer) > 0.1 &&
        kart.surface !== 'grass';
      if (!holdingLine || fSpeed < DRIFT.minSpeed * 0.72) {
        if (kart.driftTier > 0) {
          kart.boostUntil = Math.max(kart.boostUntil, now) +
            (kart.driftTier === 2 ? DRIFT.orangeBoost : DRIFT.blueBoost);
          emit(world, 'miniTurbo', kart, { tier: kart.driftTier });
          burst(world, kart.x, kart.y, kart.driftTier === 2 ? '#ff9f1c' : '#4cc9f0', 18, 170);
        }
        kart.drifting = false;
        kart.driftCharge = 0;
        kart.driftTier = 0;
      } else {
        // Steering into the drift charges at full rate; counter-steering
        // to hold the line charges slower, so the turbo is still earned.
        kart.driftCharge += dt * (Math.sign(control.steer) === kart.driftDir ? 1 : 0.45);
        const tier = kart.driftCharge >= DRIFT.chargeOrange ? 2
          : kart.driftCharge >= DRIFT.chargeBlue ? 1 : 0;
        if (tier > kart.driftTier) {
          kart.driftTier = tier;
          emit(world, 'driftTier', kart, { tier });
        }
      }
    }

    // Engine, brake and surface caps.
    const cap = boosting ? KART.boostTop
      : kart.surface === 'grass' ? KART.grassTop
      : kart.surface === 'dirt' ? KART.dirtTop : KART.topSpeed;
    if (control.throttle > 0) {
      const accel = (boosting ? KART.boostAccel : KART.engine) * control.throttle;
      fSpeed += accel * dt * Math.max(0.12, 1 - fSpeed / (cap * 1.18));
    }
    if (control.brake) {
      fSpeed -= KART.brake * dt;
      if (fSpeed < -KART.reverseMax) fSpeed = -KART.reverseMax;
    }
    if (boosting && fSpeed < KART.topSpeed) fSpeed += KART.boostAccel * 0.55 * dt;
    fSpeed -= fSpeed * KART.drag * dt;
    if (!control.throttle && !control.brake) {
      fSpeed -= Math.sign(fSpeed) * Math.min(Math.abs(fSpeed), KART.rolling * dt);
    }
    if (fSpeed > cap && !boosting) fSpeed = Math.max(cap, fSpeed - 340 * dt);
  }

  // Grip: kill lateral slide, gently while drifting so the kart arcs.
  const grip = kart.drifting ? KART.driftGrip
    : kart.surface === 'grass' ? KART.grassGrip : KART.grip;
  lSpeed *= Math.exp(-grip * dt);

  const nfx = Math.cos(kart.heading), nfy = Math.sin(kart.heading);
  kart.vx = nfx * fSpeed - nfy * lSpeed;
  kart.vy = nfy * fSpeed + nfx * lSpeed;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.x = Math.max(30, Math.min(world.track.worldW - 30, kart.x));
  kart.y = Math.max(30, Math.min(world.track.worldH - 30, kart.y));
  kart.speed = fSpeed;
  kart.wheelSpin += fSpeed * dt * 0.09;
  kart.offroad = kart.surface === 'grass';

  if (kart.drifting && Math.abs(fSpeed) > 120) {
    world.skids.push({
      x: kart.x - nfx * 16, y: kart.y - nfy * 16, age: 0,
      color: kart.driftTier === 2 ? 'rgba(255,159,28,0.55)'
        : kart.driftTier === 1 ? 'rgba(76,201,240,0.5)' : 'rgba(30,30,40,0.4)',
    });
    if (world.skids.length > 900) world.skids.splice(0, world.skids.length - 900);
  }
  if (boosting && world.rand() < 0.75) {
    world.particles.push({
      x: kart.x - nfx * 26, y: kart.y - nfy * 26,
      vx: -nfx * 130 + (world.rand() - 0.5) * 60,
      vy: -nfy * 130 + (world.rand() - 0.5) * 60,
      life: 0.32, age: 0, color: now < kart.starUntil ? '#ffe45e' : '#ff8c42',
      size: 3.5 + world.rand() * 3,
    });
  }
  if (now < kart.starUntil && world.rand() < 0.9) {
    burst(world, kart.x, kart.y, '#fff3b0', 1, 70);
  }
}

function updateProgress(world, kart) {
  const near = nearestSample(world.track, kart.x, kart.y, kart.sampleIndex);
  const N = world.track.count;
  let delta = near.index - kart.sampleIndex;
  if (delta > N / 2) delta -= N;
  if (delta < -N / 2) delta += N;
  kart.progress += delta;
  kart.sampleIndex = near.index;
  kart.centreDist = near.dist;
  kart.surface = surfaceAt(world.track, kart.x, kart.y, near.dist);
  const s = world.track.samples[near.index];
  const along = kart.vx * s.tx + kart.vy * s.ty;
  kart.wrongWay = along < -45 && Math.hypot(kart.vx, kart.vy) > 70;

  const lap = Math.floor(kart.progress / N) + 1;
  if (lap > kart.lap && !kart.finished && world.phase === PHASE_RACING) {
    const lapTime = world.time - kart.lapStart;
    if (kart.lap >= 1 && lapTime > 8) {
      kart.lapTimes.push(lapTime);
      if (!kart.bestLap || lapTime < kart.bestLap) kart.bestLap = lapTime;
    }
    kart.lapStart = world.time;
    kart.lap = lap;
    if (lap > world.laps) {
      kart.finished = true;
      kart.finishTime = world.time;
      emit(world, 'finish', kart);
      if (kart.isPlayer) {
        showBanner(world, `FINISH — P${kart.position}!`, 4);
      }
    } else if (kart.isPlayer) {
      emit(world, 'lap', kart, { lap });
      showBanner(world, lap === world.laps ? 'FINAL LAP!' : `LAP ${lap} / ${world.laps}`);
    }
  }
}

function updatePositions(world) {
  const sorted = [...world.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((kart, i) => { kart.position = i + 1; });
  return sorted;
}

function collideKarts(world) {
  const karts = world.karts;
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = KART.radius * 2 - 4;
      if (d === 0 || d >= min) continue;
      const push = (min - d) / 2;
      const ux = dx / d, uy = dy / d;
      a.x -= ux * push; a.y -= uy * push;
      b.x += ux * push; b.y += uy * push;
      const aStar = world.time < a.starUntil, bStar = world.time < b.starUntil;
      if (aStar && !bStar) spinKart(world, b, true);
      else if (bStar && !aStar) spinKart(world, a, true);
      else {
        // A firm but fair shove: trade a little momentum, nobody spins.
        const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
        if (rel < 0) {
          a.vx += ux * rel * 0.42; a.vy += uy * rel * 0.42;
          b.vx -= ux * rel * 0.42; b.vy -= uy * rel * 0.42;
          if (Math.abs(rel) > 90) emit(world, 'bump', a);
        }
      }
    }
  }
}

function stepProjectiles(world, dt) {
  // Bananas wait where they fell; the owner gets a brief grace.
  world.bananas = world.bananas.filter((banana) => {
    for (const kart of world.karts) {
      if (kart.finished) continue;
      if (kart.index === banana.owner && world.time - banana.born < 1.2) continue;
      if (Math.hypot(kart.x - banana.x, kart.y - banana.y) < KART.radius + 12) {
        if (world.time < kart.starUntil) {
          burst(world, banana.x, banana.y, '#ffd23f', 10, 120);
          return false;
        }
        if (spinKart(world, kart)) return false;
      }
    }
    return true;
  });
  // Shells run up the track, homing gently on the kart ahead of the owner.
  world.shells = world.shells.filter((shell) => {
    if (world.time - shell.born > SHELL_LIFE) return false;
    const near = nearestSample(world.track, shell.x, shell.y, shell.sampleIndex);
    shell.sampleIndex = near.index;
    const s = world.track.samples[(near.index + 10) % world.track.count];
    let tx = s.x - shell.x, ty = s.y - shell.y;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl; ty /= tl;
    const sp = Math.hypot(shell.vx, shell.vy) || SHELL_SPEED;
    shell.vx += (tx * sp - shell.vx) * Math.min(1, dt * 3.4);
    shell.vy += (ty * sp - shell.vy) * Math.min(1, dt * 3.4);
    shell.x += shell.vx * dt;
    shell.y += shell.vy * dt;
    if (world.rand() < 0.6) {
      world.particles.push({
        x: shell.x, y: shell.y, vx: 0, vy: -24, life: 0.3, age: 0,
        color: 'rgba(255,255,255,0.7)', size: 2.5,
      });
    }
    for (const kart of world.karts) {
      if (kart.finished) continue;
      if (kart.index === shell.owner && world.time - shell.born < 0.8) continue;
      if (Math.hypot(kart.x - shell.x, kart.y - shell.y) < KART.radius + 13) {
        if (world.time < kart.starUntil) {
          burst(world, shell.x, shell.y, '#7a4a21', 12, 140);
          return false;
        }
        if (spinKart(world, kart)) return false;
        // The shell still shatters on a kart in its grace window.
        burst(world, shell.x, shell.y, '#c98d54', 10, 130);
        return false;
      }
    }
    return true;
  });
}

function stepPickups(world) {
  for (const box of world.track.itemBoxes) {
    if (box.taken > world.time) continue;
    for (const kart of world.karts) {
      if (kart.item || kart.finished) continue;
      if (Math.hypot(kart.x - box.x, kart.y - box.y) < KART.radius + 17) {
        box.taken = world.time + ITEM_BOX_RESPAWN;
        giveItem(world, kart);
        burst(world, box.x, box.y, '#7bf1a8', 12, 130);
        break;
      }
    }
  }
  for (const pad of world.track.boostPads) {
    for (const kart of world.karts) {
      if (kart.finished) continue;
      if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < 52) {
        if (world.time >= kart.boostUntil - 0.05) emit(world, 'pad', kart);
        kart.boostUntil = Math.max(kart.boostUntil, world.time + 0.85);
      }
    }
  }
}

/**
 * Advance the race one fixed step. `playerControl` is
 * { throttle, brake, steer, drift, useItem } for the human kart; pass
 * `autopilot: true` to let the AI drive Ember too (screenshot scenes).
 */
export function stepWorld(world, dt, playerControl, { autopilot = false } = {}) {
  if (world.phase === PHASE_COUNTDOWN) {
    const before = Math.ceil(world.countdown);
    world.countdown -= dt;
    const after = Math.ceil(world.countdown);
    if (after !== before && after > 0) emit(world, 'count', null, { n: after });
    if (world.countdown <= 0) {
      world.phase = PHASE_RACING;
      world.time = 0;
      for (const kart of world.karts) {
        kart.lapStart = 0;
        // Launch boost: hold the throttle through the countdown and the
        // kart leaves with a burst; rivals nail it about half the time.
        const launched = kart.isPlayer && !autopilot
          ? Boolean(playerControl && playerControl.throttle)
          : world.rand() < 0.5;
        if (launched) {
          kart.boostUntil = 0.85;
          emit(world, 'boost', kart);
        }
      }
      showBanner(world, 'GO!', 1.1);
      emit(world, 'go', null);
    }
    return;
  }
  world.time += dt;
  for (const kart of world.karts) {
    if (kart.itemCooldown > 0) kart.itemCooldown -= dt;
    if (kart.finished) {
      // Winners cruise the racing line at parade pace while the rest race
      // on, instead of rolling off into the beach.
      const cruise = aiControl(world, kart, dt);
      cruise.throttle = Math.hypot(kart.vx, kart.vy) < 150 ? 0.45 : 0;
      cruise.brake = false;
      cruise.drift = false;
      cruise.useItem = false;
      stepKart(world, kart, cruise, dt);
      continue;
    }
    const control = kart.isPlayer && !autopilot
      ? playerControl
      : aiControl(world, kart, dt);
    if (control.useItem) useItem(world, kart);
    stepKart(world, kart, control, dt);
  }
  collideKarts(world);
  for (const kart of world.karts) updateProgress(world, kart);
  updatePositions(world);
  stepPickups(world);
  stepProjectiles(world, dt);
  for (const p of world.particles) p.age += dt;
  world.particles = world.particles.filter((p) => p.age < p.life);
  for (const s of world.skids) s.age += dt;
  world.skids = world.skids.filter((s) => s.age < 7);

  const player = playerKart(world);
  if (player.finished && world.phase === PHASE_RACING) {
    // Let the field stream home for a few seconds, then call it.
    if (!world.finishAt) world.finishAt = world.time + 3.5;
    if (world.time >= world.finishAt || world.karts.every((k) => k.finished)) {
      world.phase = PHASE_FINISHED;
      world.results = updatePositions(world).map((kart) => ({
        name: kart.racer.name, color: kart.racer.color, isPlayer: kart.isPlayer,
        position: kart.position, finishTime: kart.finishTime, bestLap: kart.bestLap,
      }));
      emit(world, 'results', null);
    }
  }
}

export function formatTime(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return '--:--.-';
  const tenths = Math.round(seconds * 10);
  const m = Math.floor(tenths / 600);
  const s = (tenths - m * 600) / 10;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

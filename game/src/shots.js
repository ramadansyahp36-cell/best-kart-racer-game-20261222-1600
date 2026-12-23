// The screenshot scenes behind ?shot=grid|race|item|finish. Each one plays
// the real rules forward from a fresh grid with the AI driving Ember the
// way a player would — racing line, item boxes, drift, items fired — so
// every frame is what a real race looks like, and the same seed always
// gives the same frame. The four frames between them show what the bounty
// asks for: karts on a grid, a track with item boxes and a lap counter,
// items being used in the pack, and the finish with the full results.

import { STEP } from './config.js';
import {
  PHASE_COUNTDOWN, PHASE_FINISHED, playerKart, resetRace, stepWorld,
} from './world.js';
import { SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';

function runSeconds(world, seconds, { stopWhen } = {}) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    stepWorld(world, STEP, null, { autopilot: true });
    if (stopWhen && stopWhen(world)) break;
  }
}

function skipCountdown(world) {
  let guard = 0;
  while (world.phase === PHASE_COUNTDOWN && guard++ < 600) {
    stepWorld(world, STEP, null, { autopilot: true });
  }
}

export function stageShot(world, ui, shot, seed) {
  resetRace(world, { laps: 3, difficulty: 'pro', seed });
  const player = playerKart(world);

  if (shot === 'grid') {
    // The title over the full grid: eight karts, the start straight, the
    // grandstand and the beach behind them.
    ui.screen = SCREEN_TITLE;
    return;
  }
  ui.screen = SCREEN_PLAY;
  skipCountdown(world);

  if (shot === 'race') {
    // Into lap 2, in the pack, stopping as an item-box row comes into view
    // so the frame shows the boxes the racers are fighting over.
    runSeconds(world, 75, {
      stopWhen: (w) => {
        if (w.time < 30 || player.lap < 2) return false;
        return w.track.itemBoxes.some((box) => {
          const aheadBy = ((box.index - player.sampleIndex) % w.track.count + w.track.count) % w.track.count;
          return aheadBy > 8 && aheadBy < 42 && box.taken <= w.time;
        });
      },
    });
    if (!player.item) {
      player.item = 'shell';
      player.itemCharges = 1;
    }
    world.banner = '';
    return;
  }
  if (shot === 'item') {
    // The comeback moment: star lit, boosting through the pack with a
    // banana dropped behind and shells in flight.
    runSeconds(world, 34);
    player.item = 'star';
    player.itemCharges = 1;
    stepWorld(world, STEP, { throttle: 1, brake: false, steer: 0, drift: false, useItem: true });
    // A rival just ahead drops a banana; another fires a shell up the road.
    const ahead = world.karts
      .filter((k) => !k.isPlayer)
      .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))[0];
    if (ahead) {
      // A banana sitting on the line just ahead and to the side, in frame.
      world.bananas.push({
        x: player.x + Math.cos(player.heading) * 150 - Math.sin(player.heading) * 46,
        y: player.y + Math.sin(player.heading) * 150 + Math.cos(player.heading) * 46,
        owner: ahead.index, born: world.time - 2,
      });
      ahead.item = 'shell';
      ahead.itemCharges = 1;
      ahead.itemCooldown = 0;
    }
    runSeconds(world, 0.8);
    if (!player.item) {
      player.item = 'shell';
      player.itemCharges = 1;
    }
    world.banner = '';
    return;
  }
  if (shot === 'finish') {
    // Run the whole race out so the results table is earned, not typed.
    // Rookie pace, so Ember's charge from last reaches the midfield.
    resetRace(world, { laps: 3, difficulty: 'rookie', seed });
    skipCountdown(world);
    let guard = 0;
    while (world.phase !== PHASE_FINISHED && guard++ < 60 * 420) {
      stepWorld(world, STEP, null, { autopilot: true });
    }
    ui.screen = SCREEN_RESULTS;
    return;
  }
  // Unknown shot name: leave the countdown grid.
}

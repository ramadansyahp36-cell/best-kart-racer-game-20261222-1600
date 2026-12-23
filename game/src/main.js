// Senja Grand Prix: the fixed-step loop, the screens (title, race, pause,
// results), the buttons, and the wiring between input, world, render and
// sound. The simulation always advances in 1/60 steps, so the race plays
// the same on a 60 Hz and a 144 Hz screen.

import { STEP } from './config.js';
import { createInput } from './input.js';
import {
  SCREEN_PAUSED, SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE, createRenderer,
} from './render.js';
import { createSound } from './sound.js';
import { stageShot } from './shots.js';
import {
  PHASE_FINISHED, createWorld, playerKart, resetRace, stepWorld,
} from './world.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 7;
const shot = params.get('shot');

const world = createWorld(seed);
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const sound = createSound();
const ui = {
  screen: SCREEN_TITLE,
  difficulty: 'pro',
  laps: 3,
  muted: false,
  buttons: [],
};

resetRace(world, { laps: ui.laps, difficulty: ui.difficulty, seed });
if (shot) {
  stageShot(world, ui, shot, seed);
  renderer.snapCamera();
  renderer.draw(world, ui);
  status.textContent = `Senja Grand Prix screenshot scene: ${shot}`;
} else {
  status.textContent = 'Senja Grand Prix: press Enter or click Start Race.';
}

function startRace() {
  resetRace(world, { laps: ui.laps, difficulty: ui.difficulty, seed: (Math.random() * 1e9) | 0 });
  ui.screen = SCREEN_PLAY;
  renderer.snapCamera();
  sound.unlock();
  sound.startMusic();
  status.textContent = 'Race started. You are Ember, starting last of eight.';
}

function handleAction(action) {
  if (!action) return;
  sound.unlock();
  sound.click();
  if (action.startsWith('difficulty:')) ui.difficulty = action.split(':')[1];
  else if (action.startsWith('laps:')) ui.laps = Number(action.split(':')[1]);
  else if (action === 'start' || action === 'restart') startRace();
  else if (action === 'title') {
    ui.screen = SCREEN_TITLE;
    resetRace(world, { laps: ui.laps, difficulty: ui.difficulty, seed });
    renderer.snapCamera();
    sound.stopMusic();
  }
}

function handleEvents() {
  const player = playerKart(world);
  for (const event of world.events) {
    const mine = event.kart === player.index;
    switch (event.type) {
      case 'count': sound.count(event.n); break;
      case 'go': sound.count(0); break;
      case 'pickup': if (mine) sound.pickup(); break;
      case 'boost': case 'pad': if (mine) sound.boost(); break;
      case 'miniTurbo': if (mine) sound.miniTurbo(event.tier); break;
      case 'driftTier': if (mine) sound.driftTier(event.tier); break;
      case 'drop': if (mine) sound.drop(); break;
      case 'shell': if (mine) sound.shell(); break;
      case 'star': if (mine) sound.star(); break;
      case 'spin': case 'starHit': if (mine) sound.spin(); break;
      case 'bump': if (mine) sound.bump(); break;
      case 'lap': sound.lap(event.lap === world.laps); break;
      case 'finish': if (mine) sound.finish(); break;
      default: break;
    }
  }
  world.events.length = 0;
}

let last = performance.now();
let accumulator = 0;

function frame(now) {
  requestAnimationFrame(frame);
  if (shot) return; // screenshot scenes hold their staged frame
  let frameMs = now - last;
  last = now;
  if (frameMs > 250) frameMs = 250;
  accumulator += frameMs / 1000;

  const click = input.takeClick();
  if (click && (ui.screen === SCREEN_TITLE || ui.screen === SCREEN_RESULTS)) {
    const hit = ui.buttons.find((b) =>
      click.x >= b.x && click.x <= b.x + b.w && click.y >= b.y && click.y <= b.y + b.h);
    if (hit) handleAction(hit.action);
  }
  if (input.wasPressed('KeyM')) ui.muted = sound.toggleMute();
  if (ui.screen === SCREEN_TITLE && (input.wasPressed('Enter') || input.wasPressed('Space'))) {
    startRace();
  } else if (ui.screen === SCREEN_PLAY && input.wasPressed('KeyP')) {
    ui.screen = SCREEN_PAUSED;
    sound.stopMusic();
  } else if (ui.screen === SCREEN_PAUSED && (input.wasPressed('KeyP') || input.wasPressed('Escape'))) {
    ui.screen = SCREEN_PLAY;
    sound.startMusic();
  } else if ((ui.screen === SCREEN_PLAY || ui.screen === SCREEN_PAUSED || ui.screen === SCREEN_RESULTS)
    && input.wasPressed('KeyR')) {
    startRace();
  }

  let steps = 0;
  if (ui.screen === SCREEN_PLAY) {
    while (accumulator >= STEP && steps < 8) {
      stepWorld(world, STEP, input.control());
      accumulator -= STEP;
      steps++;
    }
    if (steps === 8) accumulator = 0;
    handleEvents();
    const player = playerKart(world);
    sound.engine(player.speed / 430, world.phase !== PHASE_FINISHED);
    if (world.phase === PHASE_FINISHED && ui.screen === SCREEN_PLAY) {
      ui.screen = SCREEN_RESULTS;
      sound.stopMusic();
      status.textContent = `Race finished. You placed P${player.position} of ${world.karts.length}.`;
    }
  } else {
    accumulator = 0;
    sound.engine(0, false);
  }

  renderer.draw(world, ui);
  // On a high-Hz screen some frames run zero fixed steps; keep the item
  // press alive until a step actually consumes it.
  input.endFrame(ui.screen !== SCREEN_PLAY || steps > 0);
}

requestAnimationFrame(frame);

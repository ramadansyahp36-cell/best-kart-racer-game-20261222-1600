// Senja Grand Prix — every number that shapes the race lives here, so the
// feel can be tuned in one place: kart physics, drift, items, AI pace and
// the three difficulty steps a player picks on the title screen.

export const STEP = 1 / 60; // fixed simulation step, seconds
export const WORLD_W = 2600;
export const WORLD_H = 1800;
export const TRACK_HALF_WIDTH = 82; // asphalt half-width in world units

export const KART = {
  radius: 21,
  engine: 355, // acceleration at full throttle
  brake: 520,
  reverseMax: 95,
  topSpeed: 372,
  drag: 0.42, // fraction of speed shed per second at speed
  rolling: 26, // constant slowdown, units/s^2
  turnRate: 2.55, // rad/s at racing speed
  grip: 9.5, // lateral velocity killed per second on asphalt
  driftGrip: 2.1, // ...and while drifting, so the kart slides
  grassGrip: 4.2,
  grassTop: 168, // off the asphalt the kart bogs down to this
  dirtTop: 335, // the dirt shortcut is slower than asphalt, but much shorter
  boostTop: 505,
  boostAccel: 620,
  spinSeconds: 1.15, // a hit spins you exactly once, for this long
  hitGrace: 1.6, // seconds of immunity after a spin ends
};

export const DRIFT = {
  minSpeed: 150, // slower than this, Shift does nothing
  chargeBlue: 0.55, // seconds of drift for a blue mini-turbo
  chargeOrange: 1.25, // ...and for the longer orange one
  blueBoost: 0.75,
  orangeBoost: 1.45,
  steerBonus: 1.35, // drifting turns sharper than gripping
};

export const ITEMS = {
  chili: { name: 'Turbo Chili', short: 'CHILI', color: '#e4572e', boost: 1.5 },
  triple: { name: 'Triple Chili', short: 'CHILI x3', color: '#f4841f', boost: 1.5, charges: 3 },
  banana: { name: 'Banana Peel', short: 'BANANA', color: '#ffd23f' },
  shell: { name: 'Coconut Shell', short: 'SHELL', color: '#7a4a21' },
  star: { name: 'Starfruit Star', short: 'STAR', color: '#ffe45e', seconds: 6.5 },
};

// Comeback weighting: the further back you are, the stronger the item the
// box hands you. Index 0 is the race leader's table, index 2 the tail's.
export const ITEM_TABLES = [
  [['banana', 42], ['chili', 34], ['shell', 24]],
  [['chili', 36], ['shell', 30], ['banana', 20], ['triple', 14]],
  [['triple', 34], ['star', 26], ['shell', 24], ['chili', 16]],
];

export const DIFFICULTIES = {
  rookie: { label: 'Rookie', aiSpeed: 0.9, aiSkill: 0.86, rubber: 0.08 },
  pro: { label: 'Pro', aiSpeed: 0.985, aiSkill: 0.95, rubber: 0.06 },
  legend: { label: 'Legend', aiSpeed: 1.045, aiSkill: 1.0, rubber: 0.04 },
};

// The eight racers on the grid. The player always drives Ember, the orange
// kart; every rival has its own colour, name and driving temperament.
export const RACERS = [
  { name: 'Ember', color: '#e4572e', dark: '#a63a1a', helmet: '#fff3e0', skill: 1.0, aggression: 0.5 },
  { name: 'Lagoon', color: '#1b9aaa', dark: '#0f6b77', helmet: '#e0fbff', skill: 0.99, aggression: 0.65 },
  { name: 'Violet', color: '#8338ec', dark: '#5a22a8', helmet: '#f3e8ff', skill: 0.985, aggression: 0.8 },
  { name: 'Sunbeam', color: '#ffbe0b', dark: '#c78f00', helmet: '#fff8db', skill: 0.98, aggression: 0.45 },
  { name: 'Coral', color: '#ef476f', dark: '#b51f47', helmet: '#ffe5ec', skill: 0.975, aggression: 0.7 },
  { name: 'Palm', color: '#2a9d4f', dark: '#176b32', helmet: '#e6ffed', skill: 0.97, aggression: 0.4 },
  { name: 'Berry', color: '#4361ee', dark: '#2b3fa8', helmet: '#e0e7ff', skill: 0.965, aggression: 0.6 },
  { name: 'Slate', color: '#5a6b7a', dark: '#39454f', helmet: '#edf2f7', skill: 0.96, aggression: 0.55 },
];

export const COUNTDOWN_SECONDS = 3.2;
export const ITEM_BOX_RESPAWN = 6;
export const SHELL_SPEED = 560;
export const SHELL_LIFE = 7;

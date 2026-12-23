// Keyboard and mouse, boiled down to the five things a kart understands.
// Arrows or WASD drive, Shift drifts, Space (or a click) fires the item,
// P pauses, M mutes, Enter starts and restarts.

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  let mouseItem = false;
  let click = null;

  const GAME_KEYS = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight',
  ]);

  addEventListener('keydown', (e) => {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    click = {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
    mouseItem = true;
  });

  const down = (...codes) => codes.some((c) => keys.has(c));

  return {
    /** The human kart's control for this step. */
    control() {
      const control = {
        throttle: down('ArrowUp', 'KeyW') ? 1 : 0,
        brake: down('ArrowDown', 'KeyS'),
        steer: (down('ArrowLeft', 'KeyA') ? -1 : 0) + (down('ArrowRight', 'KeyD') ? 1 : 0),
        drift: down('ShiftLeft', 'ShiftRight'),
        useItem: pressed.has('Space') || pressed.has('KeyE') || mouseItem,
      };
      mouseItem = false;
      return control;
    },
    /** True once per physical press — for menus, pause and mute. */
    wasPressed(code) {
      return pressed.has(code);
    },
    takeClick() {
      const c = click;
      click = null;
      return c;
    },
    /** Clear one-shot presses, but only once a step or menu consumed them. */
    endFrame(consumed = true) {
      if (consumed) pressed.clear();
    },
  };
}

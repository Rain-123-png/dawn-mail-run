// input.js — keyboard and mouse controls. Arrow keys (or mouse position)
// pitch and roll, W/S work the throttle, A/D the rudder. One-shot keys
// (drop crate, camera, pause...) are reported through a callback queue.
export function createInput(canvas, onAction) {
  const keys = new Set();
  const mouse = { active: false, x: 0, y: 0, seenAt: -1e9 };
  let usingMouse = false;

  const ACTION_KEYS = {
    Space: 'drop', KeyC: 'camera', KeyR: 'restart', KeyP: 'pause',
    KeyM: 'mute', Enter: 'confirm', KeyH: 'help',
  };

  window.addEventListener('keydown', (ev) => {
    if (ev.code === 'Space' || ev.code.startsWith('Arrow')) ev.preventDefault();
    if (!ev.repeat && ACTION_KEYS[ev.code]) onAction(ACTION_KEYS[ev.code]);
    keys.add(ev.code);
    if (ev.code.startsWith('Arrow')) usingMouse = false;
  });
  window.addEventListener('keyup', (ev) => keys.delete(ev.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointermove', (ev) => {
    mouse.x = (ev.clientX / window.innerWidth) * 2 - 1;
    mouse.y = (ev.clientY / window.innerHeight) * 2 - 1;
    mouse.seenAt = performance.now();
    usingMouse = true;
  });
  canvas.addEventListener('pointerdown', () => onAction('pointer'));

  // Smoothed control positions so the plane answers firmly, not twitchily.
  const smooth = { pitch: 0, roll: 0, yaw: 0 };

  function read(dt) {
    let pitch = 0, roll = 0, yaw = 0;
    if (keys.has('ArrowUp')) pitch -= 1;    // push: nose down
    if (keys.has('ArrowDown')) pitch += 1;  // pull: nose up
    if (keys.has('ArrowLeft')) roll -= 1;
    if (keys.has('ArrowRight')) roll += 1;
    if (keys.has('KeyA')) yaw -= 1;
    if (keys.has('KeyD')) yaw += 1;

    const mouseFresh = usingMouse && performance.now() - mouse.seenAt < 4000;
    if (mouseFresh && pitch === 0 && roll === 0) {
      const dead = 0.07;
      const mx = Math.abs(mouse.x) < dead ? 0 : mouse.x;
      const my = Math.abs(mouse.y) < dead ? 0 : mouse.y;
      roll = Math.max(-1, Math.min(1, mx * 1.5));
      pitch = Math.max(-1, Math.min(1, my * 1.5)); // mouse down = pull back
    }

    const rate = Math.min(1, dt * 7);
    smooth.pitch += (pitch - smooth.pitch) * rate;
    smooth.roll += (roll - smooth.roll) * rate;
    smooth.yaw += (yaw - smooth.yaw) * rate;

    let throttleDelta = 0;
    if (keys.has('KeyW') || keys.has('ShiftLeft') || keys.has('ShiftRight')) throttleDelta += 0.55;
    if (keys.has('KeyS') || keys.has('ControlLeft') || keys.has('ControlRight')) throttleDelta -= 0.55;

    return {
      pitch: smooth.pitch,
      roll: smooth.roll,
      yaw: smooth.yaw,
      throttleDelta,
      brake: keys.has('KeyB') || (keys.has('KeyS') && throttleDelta < 0),
    };
  }

  return { read, keys };
}

// input.js — keyboard and mouse pilot controls.
//
// Arrows or mouse steer (pull back / mouse low = nose up, like a stick),
// W/S work the throttle, A/D rudder, Space drops the mail crate, C swaps
// camera, R restarts the sortie, P pauses, M mutes. One-shot actions are
// reported as flags the game loop consumes and clears.

export function createInput(target) {
  const keys = new Set();
  const state = {
    pitch: 0,
    roll: 0,
    rudder: 0,
    throttleDelta: 0,
    brake: false,
    dropPressed: false,
    cameraPressed: false,
    restartPressed: false,
    pausePressed: false,
    mutePressed: false,
    startPressed: false,
    anyGesture: false,
  };
  let mouseX = 0;
  let mouseY = 0;
  let mouseSeenAt = -Infinity;

  target.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    keys.add(e.code);
    state.anyGesture = true;
    if (e.code === 'Space') { state.dropPressed = true; e.preventDefault(); }
    if (e.code === 'KeyC') state.cameraPressed = true;
    if (e.code === 'KeyR') state.restartPressed = true;
    if (e.code === 'KeyP' || e.code === 'Escape') state.pausePressed = true;
    if (e.code === 'KeyM') state.mutePressed = true;
    if (e.code === 'Enter') state.startPressed = true;
    if (e.code.startsWith('Arrow')) e.preventDefault();
  });
  target.addEventListener('keyup', (e) => keys.delete(e.code));
  target.addEventListener('pointermove', (e) => {
    const r = target.getBoundingClientRect();
    mouseX = ((e.clientX - r.left) / r.width) * 2 - 1;
    mouseY = ((e.clientY - r.top) / r.height) * 2 - 1;
    mouseSeenAt = performance.now();
  });
  target.addEventListener('pointerdown', () => {
    state.anyGesture = true;
    state.startPressed = true;
  });

  const clamp = (v) => Math.max(-1, Math.min(1, v));
  const dead = (v) => (Math.abs(v) < 0.09 ? 0 : v);

  // Recompute the continuous axes once per frame.
  state.update = () => {
    const keyPitch = (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0);
    const keyRoll = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
    const mouseFresh = performance.now() - mouseSeenAt < 5000;
    // Mouse low on screen = stick pulled back = nose up.
    const mousePitch = mouseFresh ? dead(clamp(mouseY * 1.7)) : 0;
    const mouseRoll = mouseFresh ? dead(clamp(mouseX * 1.7)) : 0;
    state.pitch = keyPitch !== 0 ? keyPitch : mousePitch;
    state.roll = keyRoll !== 0 ? keyRoll : mouseRoll;
    state.rudder = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    state.throttleDelta =
      ((keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0)) * 0.55;
    state.brake = keys.has('KeyB') || keys.has('ShiftLeft') || keys.has('ShiftRight');
    return state;
  };

  // Clear one-shot flags after the loop has read them.
  state.consume = () => {
    state.dropPressed = false;
    state.cameraPressed = false;
    state.restartPressed = false;
    state.pausePressed = false;
    state.mutePressed = false;
    state.startPressed = false;
  };

  return state;
}

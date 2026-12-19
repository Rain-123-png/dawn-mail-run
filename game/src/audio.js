// audio.js — fully synthesised WebAudio: no audio files anywhere.
//
// Engine putter follows the throttle, wind follows airspeed, and short
// one-shots mark rings, drops, touchdowns, the stall horn and the finish
// fanfare. Everything starts on the first user gesture, as browsers demand.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;
  let windGain = null;
  let hornOsc = null;
  let hornGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);

    // Engine: a low sawtooth through a muffling filter, chopped by an LFO
    // so it putters like a small radial at dawn.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 52;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const putter = ctx.createOscillator();
    putter.type = 'square';
    putter.frequency.value = 13;
    const putterDepth = ctx.createGain();
    putterDepth.gain.value = 0.35;
    putter.connect(putterDepth);
    putterDepth.connect(engineGain.gain);
    engineOsc.connect(engineFilter).connect(engineGain).connect(master);
    engineOsc.start();
    putter.start();

    // Wind: looping filtered noise.
    const noise = noiseSource();
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter).connect(windGain).connect(master);
    noise.start();

    // Stall horn, gated by the game loop.
    hornOsc = ctx.createOscillator();
    hornOsc.type = 'square';
    hornOsc.frequency.value = 415;
    hornGain = ctx.createGain();
    hornGain.gain.value = 0;
    hornOsc.connect(hornGain).connect(master);
    hornOsc.start();
    return true;
  }

  function noiseSource() {
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    return src;
  }

  function tone(freq, at, dur, type = 'sine', vol = 0.18, slideTo = null) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(vol, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(gain).connect(master);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  return {
    unlock() { ensure(); },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.9;
      return muted;
    },
    // Continuous sounds, called every frame while flying.
    update(throttle, speed, stalled, engineOn) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const rpm = engineOn ? 0.25 + throttle * 0.75 : 0;
      engineOsc.frequency.setTargetAtTime(46 + rpm * 74, t, 0.08);
      engineFilter.frequency.setTargetAtTime(320 + rpm * 900, t, 0.1);
      engineGain.gain.setTargetAtTime(engineOn ? 0.05 + throttle * 0.11 : 0, t, 0.1);
      windGain.gain.setTargetAtTime(Math.min(0.22, (speed / 60) ** 2 * 0.22), t, 0.15);
      hornGain.gain.setTargetAtTime(stalled ? 0.045 : 0, t, 0.03);
    },
    silence() {
      if (!ctx) return;
      const t = ctx.currentTime;
      engineGain.gain.setTargetAtTime(0, t, 0.1);
      windGain.gain.setTargetAtTime(0, t, 0.1);
      hornGain.gain.setTargetAtTime(0, t, 0.03);
    },
    chime(centre) {
      if (!ensure()) return;
      const t = ctx.currentTime;
      tone(centre ? 1318 : 1046, t, 0.35, 'sine', 0.16);
      tone(centre ? 1760 : 1318, t + 0.09, 0.45, 'sine', 0.14);
    },
    whistle() {
      if (!ensure()) return;
      tone(1500, ctx.currentTime, 0.9, 'sine', 0.07, 620);
    },
    thud(hard) {
      if (!ensure()) return;
      const t = ctx.currentTime;
      tone(hard ? 58 : 74, t, 0.28, 'sine', hard ? 0.4 : 0.25, 38);
      const noise = noiseSource();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 300;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(hard ? 0.3 : 0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      noise.connect(filter).connect(gain).connect(master);
      noise.start(t);
      noise.stop(t + 0.3);
    },
    splash() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      const noise = noiseSource();
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(500, t);
      filter.frequency.exponentialRampToValueAtTime(1600, t + 0.4);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.25, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
      noise.connect(filter).connect(gain).connect(master);
      noise.start(t);
      noise.stop(t + 0.8);
    },
    fanfare() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      [523, 659, 784, 1046].forEach((f, i) =>
        tone(f, t + i * 0.16, 0.55, 'triangle', 0.2));
      tone(1318, t + 0.68, 0.9, 'triangle', 0.16);
    },
    sadTrombone() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      [392, 370, 349, 311].forEach((f, i) =>
        tone(f, t + i * 0.24, 0.34, 'sawtooth', 0.06, f * 0.94));
    },
  };
}

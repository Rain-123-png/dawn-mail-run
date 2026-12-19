// audio.js — everything is synthesised with WebAudio: a puttering engine
// whose note follows the throttle, wind over the canopy, and small
// musical cues for rings, landings and trouble. No audio files.
export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null, engineOsc2 = null, engineGain = null, engineFilter = null;
  let windGain = null, windFilter = null;
  let muted = false;

  function ensureStarted() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.85;
    master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, plus a putter LFO on gain.
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.frequency.value = 27.5;
    const putter = ctx.createOscillator();
    putter.type = 'sine';
    putter.frequency.value = 11;
    const putterDepth = ctx.createGain();
    putterDepth.gain.value = 0.35;
    putter.connect(putterDepth);
    putterDepth.connect(engineGain.gain);
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start(); engineOsc2.start(); putter.start();

    // Wind: filtered noise, louder and brighter with airspeed.
    const noiseLen = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 600;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    noise.start();
  }

  // Called every frame with engine rpm 0..1 and airspeed m/s.
  function update(rpm, speed, airborne) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const freq = 48 + rpm * 118;
    engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    engineOsc2.frequency.setTargetAtTime(freq / 2, t, 0.06);
    engineFilter.frequency.setTargetAtTime(320 + rpm * 1150, t, 0.08);
    engineGain.gain.setTargetAtTime(0.028 + rpm * 0.085, t, 0.09);
    const wind = airborne ? Math.max(0, (speed - 18) / 55) : Math.max(0, (speed - 24) / 80);
    windGain.gain.setTargetAtTime(wind * 0.16, t, 0.15);
    windFilter.frequency.setTargetAtTime(420 + speed * 16, t, 0.2);
  }

  function tone(freq, start, dur, type = 'sine', gain = 0.16) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    const t0 = ctx.currentTime + start;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  function thud(strength = 0.5) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    const t0 = ctx.currentTime;
    osc.frequency.setValueAtTime(96, t0);
    osc.frequency.exponentialRampToValueAtTime(38, t0 + 0.22);
    g.gain.setValueAtTime(strength * 0.5, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + 0.35);
  }

  return {
    ensureStarted,
    update,
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.85;
      return muted;
    },
    ringChime() { tone(1318, 0, 0.5); tone(1760, 0.09, 0.65); },
    dropWhistle() {
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const t0 = ctx.currentTime;
      osc.frequency.setValueAtTime(1500, t0);
      osc.frequency.exponentialRampToValueAtTime(420, t0 + 0.9);
      g.gain.setValueAtTime(0.05, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.95);
      osc.connect(g); g.connect(master);
      osc.start(t0); osc.stop(t0 + 1);
    },
    splash() { thud(0.35); tone(320, 0.02, 0.4, 'triangle', 0.1); },
    touchdown(quality) {
      thud(quality === 'smooth' ? 0.3 : quality === 'firm' ? 0.55 : 0.9);
      if (quality === 'smooth') { tone(784, 0.12, 0.4); tone(1046, 0.24, 0.55); }
    },
    crash() { thud(1); tone(110, 0, 0.9, 'sawtooth', 0.12); tone(73, 0.1, 1.1, 'sawtooth', 0.1); },
    stallHorn() { tone(466, 0, 0.22, 'square', 0.045); },
    fanfare() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.14, 0.7, 'triangle', 0.15));
      tone(1318, 0.6, 1.1, 'triangle', 0.14);
    },
  };
}

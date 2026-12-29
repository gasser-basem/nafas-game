// Alexandria street sounds - WebAudio player for the game.
//
//   import { loadSounds, play, createEngine } from './sounds.js';
//   const bank = await loadSounds('./sounds/');
//   play(bank, 'horn');
//   const engine = createEngine(bank, 'engine_loop');   // starts looping
//   engine.setSpeed(48);                                // km/h, bends the pitch
//   engine.stop();
//
// On iOS the audio context starts suspended: call unlock(bank) from inside the
// first tap or key press, otherwise nothing plays.

const VOLUME = {
  engine_loop: 0.55, engine_idle: 0.55, horn: 0.5, horn_far: 0.35,
  indicator_tick: 0.35, door_open: 0.45, door_close: 0.55,
  footstep_1: 0.4, footstep_2: 0.4, footstep_3: 0.4, footstep_4: 0.4,
  street_alex: 0.3, radio: 0.32,
};

export const NAMES = Object.keys(VOLUME);

export async function loadSounds(dir = './sounds/') {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  const bank = { ctx, buffers: {} };
  await Promise.all(NAMES.map(async (name) => {
    const res = await fetch(`${dir}${name}.ogg`);
    const buf = await res.arrayBuffer();
    bank.buffers[name] = await ctx.decodeAudioData(buf);
  }));
  return bank;
}

export function unlock(bank) {
  if (bank.ctx.state === 'suspended') bank.ctx.resume();
}

export function play(bank, name, opts = {}) {
  const buf = bank.buffers[name];
  if (!buf) throw new Error('play: unknown sound ' + name);
  const src = bank.ctx.createBufferSource();
  src.buffer = buf;
  if (opts.rate) src.playbackRate.value = opts.rate;
  src.loop = !!opts.loop;
  const gain = bank.ctx.createGain();
  gain.gain.value = (opts.volume ?? 1) * (VOLUME[name] ?? 0.5);
  src.connect(gain).connect(bank.ctx.destination);
  src.start(0);
  return { src, gain, stop: () => { try { src.stop(); } catch (e) {} } };
}

// Looping engine whose pitch follows road speed. 0 km/h = idle, 60 km/h = top of the range.
export function createEngine(bank, name = 'engine_loop', opts = {}) {
  const buf = bank.buffers[name];
  const src = bank.ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const gain = bank.ctx.createGain();
  gain.gain.value = 0;
  const filter = bank.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 2400;
  src.connect(filter).connect(gain).connect(bank.ctx.destination);
  src.start(0);
  const maxRate = opts.maxRate ?? 2.1;
  let speed = 0;
  const target = (kmh) => 1 + (Math.max(0, Math.min(60, kmh)) / 60) * (maxRate - 1);
  return {
    setSpeed(kmh) { speed = kmh; src.playbackRate.setTargetAtTime(target(kmh), bank.ctx.currentTime, 0.08); },
    setVolume(v) { gain.gain.setTargetAtTime(v, bank.ctx.currentTime, 0.1); },
    start(v = 0.5) { gain.gain.setTargetAtTime(v, bank.ctx.currentTime, 0.2); },
    stop() { gain.gain.setTargetAtTime(0, bank.ctx.currentTime, 0.15); setTimeout(() => { try { src.stop(); } catch (e) {} }, 400); },
    get speed() { return speed; },
  };
}

export default { NAMES, loadSounds, unlock, play, createEngine };

// snd/pack.js — the real Alexandria sound pack.
// SFX: Freesound (CC0 / CC BY), music: Kevin MacLeod (CC BY 4.0, credited in-game).
const BASE = './snd/pack/';
const PACK = {
  engine: ['engine_54909', 'engine_186935', 'engine_187564'],
  horn: ['horn_869031', 'horn_212444'],
  brake: ['brake_456764', 'brake_58150'],
  door: ['door_387983', 'door_556689'],
  indicator: ['indicator_384405', 'indicator_544640'],
  traffic: ['traffic_811787'],
  sea: ['sea_468751'],
  rain: ['rain_212580'],
  adhan: ['adhan_30s_low'],
  music: ['ibn_al_noor', 'desert_city', 'tabuk'],
};
const path = (cat, f) => BASE + (cat === 'music' ? 'music/' : 'sfx/' + cat + '/') + f + '.mp3';

async function decodeAll(ctx, cat) {
  const files = PACK[cat] || [];
  const out = [];
  for (const f of files) {
    try {
      const r = await fetch(path(cat, f));
      if (!r.ok) continue;
      out.push(await ctx.decodeAudioData(await r.arrayBuffer()));
    } catch (e) { /* one missing file must not stop the rest */ }
  }
  return out;
}

export function createSoundPack(ctx) {
  const bufs = {};
  const api = {
    ready: false,
    vol: { master: 1, engine: 0.7, sfx: 0.75, radio: 0.4 },
    engine: null,
    async load(cats) {
      await Promise.all(cats.map(async (c) => { if (!bufs[c]) bufs[c] = await decodeAll(ctx, c); }));
      return api;
    },
    has(cat) { return !!(bufs[cat] && bufs[cat].length); },
    play(cat, opts = {}) {
      const arr = bufs[cat];
      if (!arr || !arr.length) return null;
      const src = ctx.createBufferSource();
      src.buffer = arr[(Math.random() * arr.length) | 0];
      if (opts.rate) src.playbackRate.value = opts.rate;
      const g = ctx.createGain();
      const v = (opts.volume ?? 1) * api.vol.sfx * api.vol.master;
      g.gain.value = v;
      src.connect(g).connect(ctx.destination);
      src.start(0);
      return { src, gain: g };
    },
    setEngineVol(v) { api.vol.engine = v; if (api.engine) api.engine.setVolume(v); },
    setSfxVol(v) { api.vol.sfx = v; if (api.amb) api.amb.setVolume(v * 0.22); },
    setRadioVol(v) { api.vol.radio = v; if (api.radio) api.radio.setVolume(v * api.vol.master); },
    setMuted(m) {
      api.vol.master = m ? 0 : 1;
      if (api.engine) api.engine.setVolume(api.vol.engine);
      if (api.amb) api.amb.setVolume(api.vol.sfx * 0.22);
      if (api.radio) api.radio.setVolume(api.vol.radio);
    },
  };

  // ---- engine: three loops crossfaded by road speed
  api.makeEngine = () => {
    const list = bufs.engine || [];
    if (!list.length) return null;
    const loops = list.map((buf) => {
      const s = ctx.createBufferSource();
      s.buffer = buf; s.loop = true;
      const g = ctx.createGain(); g.gain.value = 0;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 3200;
      s.connect(f).connect(g).connect(ctx.destination);
      s.start(0);
      return { s, g };
    });
    const N = loops.length;
    let kmh = 0;
    const weight = (i, v) => {
      if (N === 1) return 1;
      const t = Math.min(1, Math.max(0, v / 85));           // 0..1 over the speed range
      const c = (i / (N - 1));                              // each loop owns a slice
      const d = Math.abs(t - c) / (1 / (N - 1));
      return Math.max(0, 1 - d);
    };
    const apply = () => {
      for (let i = 0; i < N; i++) {
        const w = weight(i, kmh);
        loops[i].g.gain.setTargetAtTime(w * api.vol.engine * api.vol.master * 0.5, ctx.currentTime, 0.12);
        try { loops[i].s.playbackRate.setTargetAtTime(0.82 + (kmh / 90) * 0.55 + i * 0.02, ctx.currentTime, 0.15); } catch (e) {}
      }
    };
    const eng = {
      setSpeed(v) { kmh = Math.abs(v) || 0; apply(); },
      setVolume() { apply(); },
      start() { apply(); },
      stop() { for (const l of loops) l.g.gain.setTargetAtTime(0, ctx.currentTime, 0.2); },
    };
    api.engine = eng;
    return eng;
  };

  // ---- looping ambience (street traffic, sea, rain)
  api.makeAmbient = (cat, level = 0.2) => {
    const arr = bufs[cat] || [];
    if (!arr.length) return null;
    const s = ctx.createBufferSource();
    s.buffer = arr[0]; s.loop = true;
    const g = ctx.createGain(); g.gain.value = level * api.vol.sfx * api.vol.master;
    s.connect(g).connect(ctx.destination);
    s.start(0);
    const amb = { setVolume(v) { g.gain.setTargetAtTime(v, ctx.currentTime, 0.3); }, stop() { try { s.stop(); } catch (e) {} } };
    api.amb = amb;
    return amb;
  };

  // ---- radio: the Kevin MacLeod tracks, one after the other
  api.makeRadio = () => {
    const arr = bufs.music || [];
    if (!arr.length) return null;
    const gain = ctx.createGain();
    gain.gain.value = api.vol.radio * api.vol.master;
    gain.connect(ctx.destination);
    let i = 0, src = null, on = false;
    const startOne = () => {
      try { if (src) src.stop(); } catch (e) {}
      src = ctx.createBufferSource();
      src.buffer = arr[i % arr.length];
      src.connect(gain);
      src.onended = () => { if (on) { i++; startOne(); } };
      src.start(0);
    };
    const radio = {
      start() { if (on) return; on = true; startOne(); },
      stop() { on = false; try { src.stop(); } catch (e) {} },
      next() { if (!on) { radio.start(); return; } i++; startOne(); },
      get playing() { return on; },
      setVolume(v) { gain.gain.setTargetAtTime(v, ctx.currentTime, 0.2); },
    };
    api.radio = radio;
    return radio;
  };

  return api;
}

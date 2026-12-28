import { registerFunction, registerMethod } from "./init.js";
import { isValidEntity } from "../../world/entities.js";

function throwErr(state, msg, fallback) {
  // Mirrors RuntimeContext:throw: raises only under @strict, otherwise returns the fallback.
  if (typeof state?.throw === "function") return state.throw(msg, fallback);
  return fallback;
}

function clamp(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function isOwner(state, ent) {
  const owner = state?.player ?? state?.owner ?? null;
  if (!owner || !ent) return true; // do not block in headless tests without an owner
  if (ent === state?.entity) return true;
  if (ent.owner && owner) return ent.owner === owner;
  return true;
}

function normalizeIndex(index) {
  if (typeof index === "number" && Number.isFinite(index)) return Math.floor(index);
  return String(index ?? "");
}

function getChipId(state) {
  return state?.entity?.entIndex ?? state?.uid ?? state?.chipId ?? "default";
}

function pushSoundLog(state, msg) {
  const logs = state?.logs ?? state?.context?.logs ?? state?.self?.logs;
  if (Array.isArray(logs)) logs.push(msg);
}

const SOUND_NAME = /"([^"\n]+\.wav)"/gi;

/** Short sounds that the code of a chip has the whole names of, those that it puts together are not known. */
function findSounds({ source, includeSources }) {
  const found = new Set();
  for (const code of [source.buffer, ...Object.values(includeSources)]) {
    for (const [, name] of code.matchAll(SOUND_NAME)) found.add(name);
  }
  return [...found];
}

/** `adapter` plays the sounds, see createCoreRegistry(). */
export function registerSoundLib(registry, { sound: adapter = null } = {}) {
  const { __e2: e2, world: { clock, convars } } = registry;
  const defineLimit = (name, value, options) => {
    convars.define(name, value, options);
    return () => convars.getNumber(name);
  };
  const maxSounds = defineLimit("wire_expression2_maxsounds", 128, { type: "integer", min: 1 });
  const burstMax = defineLimit("wire_expression2_sound_burst_max", 64, { type: "integer", min: 0 });
  const burstRateSec = defineLimit("wire_expression2_sound_burst_rate", 0, { type: "number", min: 0 });

  adapter?.setMasterVolume?.(convars.getNumber("volume"));
  convars.onChange((name, value) => {
    if (name === "volume") adapter?.setMasterVolume?.(value);
  });

  // The game has its sounds on the disk, here they come from the site: too late for the first notes of a song
  if (adapter?.preload) e2.registerCallback("construct", ({ chip }) => adapter.preload(findSounds(chip.program)));

  // chipId -> { sounds, count, burst, lastRefill, stopTimers, fadeTimers }
  const chipStates = new Map();

  const getSoundData = (state) => {
    const id = getChipId(state);
    let data = chipStates.get(id);
    if (!data) {
      data = {
        sounds: new Map(),
        count: 0,
        burst: burstMax(),
        lastRefill: clock.nowSec(),
        stopTimers: new Map(), // key of a sound -> timer that ends it after its duration
        fadeTimers: new Set()
      };
      chipStates.set(id, data);
    }
    return data;
  };

  const refillBurst = (data) => {
    const currentBurstMax = burstMax();
    const currentBurstRate = burstRateSec();
    data.burst = Math.min(data.burst, currentBurstMax);
    if (currentBurstRate <= 0) {
      data.burst = currentBurstMax;
      return;
    }
    const now = clock.nowSec();
    const elapsed = now - data.lastRefill;
    if (elapsed >= currentBurstRate) {
      const add = Math.floor(elapsed / currentBurstRate);
      data.burst = Math.min(currentBurstMax, data.burst + add);
      data.lastRefill = now - (elapsed % currentBurstRate);
    }
  };

  const clearTimers = (data) => {
    for (const timer of [...data.stopTimers.values(), ...data.fadeTimers]) timer.remove();
    data.stopTimers.clear();
    data.fadeTimers.clear();
  };

  const soundStop = (state, rawIndex, fade = 0) => {
    const data = getSoundData(state);
    const key = normalizeIndex(rawIndex);
    const sound = data.sounds.get(key);
    if (!sound) return;
    data.stopTimers.get(key)?.remove();
    data.stopTimers.delete(key);

    const f = Math.abs(Number(fade) || 0);
    if (f === 0) {
      sound.playing = false;
      adapter?.stop?.(sound);
      data.sounds.delete(key);
      data.count = Math.max(0, data.count - 1);
      return;
    }

    sound.fading = true;
    adapter?.fadeOut?.(sound, f);
    const timer = clock.createTimer(f * 1000, () => {
      data.fadeTimers.delete(timer);
      soundStop(state, key, 0);
    });
    data.fadeTimers.add(timer);
  };

  const soundPurge = (state) => {
    const data = getSoundData(state);
    clearTimers(data);
    for (const sound of data.sounds.values()) {
      sound.playing = false;
      adapter?.stop?.(sound);
    }
    data.sounds.clear();
    data.count = 0;
  };

  const isAllowed = (state, data) => {
    refillBurst(data);
    if (data.count >= maxSounds()) return false;
    if (data.burst <= 0) return false;
    data.burst -= 1;
    return true;
  };

  const soundCreate = (state, entity, rawIndex, duration, path, fade = 0) => {
    const soundPath = String(path ?? "");
    if (!soundPath) return;

    const data = getSoundData(state);
    if (!isAllowed(state, data)) return;

    const key = normalizeIndex(rawIndex);
    if (data.sounds.has(key)) {
      soundStop(state, key, 0);
    }

    const entry = {
      key,
      entity,
      path: soundPath,
      volume: 1,
      pitch: 100,
      dsp: 0,
      level: 75,
      playing: true,
      fading: false
    };

    data.sounds.set(key, entry);
    data.count += 1;
    adapter?.play?.(entry, {
      duration: Number(duration) || 0,
      fade: Number(fade) || 0,
      allowLoop: true
    });
    pushSoundLog(state, `[soundPlay] ${key} "${soundPath}"`);

    const dur = Math.abs(Number(duration) || 0);
    const f = Math.abs(Number(fade) || 0);
    if (dur > 0 || f > 0) data.stopTimers.set(key, clock.createTimer(dur * 1000, () => soundStop(state, key, f)));
  };

  // The next sound makes new data for the chip
  registry?.__e2?.registerCallback("destruct", (self) => {
    soundPurge(self);
    chipStates.delete(getChipId(self));
  });

  // Play
  for (const sig of ["soundPlay(n,n,s)", "soundPlay(s,n,s)"]) {
    registerFunction(registry, sig, (state, args) => {
      soundCreate(state, state?.entity ?? null, args?.[0], args?.[1], args?.[2], 0);
    }, 25, null);
  }
  for (const sig of ["soundPlay(n,n,s,n)", "soundPlay(s,n,s,n)"]) {
    registerFunction(registry, sig, (state, args) => {
      soundCreate(state, state?.entity ?? null, args?.[0], args?.[1], args?.[2], args?.[3]);
    }, 25, null);
  }
  for (const sig of ["soundPlay(n,n,s)", "soundPlay(s,n,s)"]) {
    registerMethod(registry, "e", sig, (state, args) => {
      const ent = args?.[0];
      if (!isValidEntity(ent)) return throwErr(state, "Invalid entity!", null);
      if (!isOwner(state, ent)) return throwErr(state, "You do not own this entity!", null);
      soundCreate(state, ent, args?.[1], args?.[2], args?.[3], 0);
    }, 25, null);
  }
  for (const sig of ["soundPlay(n,n,s,n)", "soundPlay(s,n,s,n)"]) {
    registerMethod(registry, "e", sig, (state, args) => {
      const ent = args?.[0];
      if (!isValidEntity(ent)) return throwErr(state, "Invalid entity!", null);
      if (!isOwner(state, ent)) return throwErr(state, "You do not own this entity!", null);
      soundCreate(state, ent, args?.[1], args?.[2], args?.[3], args?.[4]);
    }, 25, null);
  }

  // Stop / Volume / Pitch / DSP / Level / Playing
  for (const sig of ["soundStop(n)", "soundStop(s)"]) {
    registerFunction(registry, sig, (state, args) => {
      soundStop(state, args?.[0], 0);
    }, 5, null);
  }
  for (const sig of ["soundStop(n,n)", "soundStop(s,n)"]) {
    registerFunction(registry, sig, (state, args) => {
      soundStop(state, args?.[0], args?.[1]);
    }, 5, null);
  }

  for (const sig of ["soundVolume(n,n)", "soundVolume(s,n)"]) {
    registerFunction(registry, sig, (state, args) => {
      const s = getSoundData(state).sounds.get(normalizeIndex(args?.[0]));
      if (!s) return throwErr(state, `Invalid sound: ${args?.[0]}`, null);
      s.volume = clamp(args?.[1], 0, 1);
      adapter?.setVolume?.(s, s.volume, 0);
    }, 5, null);
  }
  for (const sig of ["soundVolume(n,n,n)", "soundVolume(s,n,n)"]) {
    registerFunction(registry, sig, (state, args) => {
      const s = getSoundData(state).sounds.get(normalizeIndex(args?.[0]));
      if (!s) return throwErr(state, `Invalid sound: ${args?.[0]}`, null);
      s.volume = clamp(args?.[1], 0, 1);
      adapter?.setVolume?.(s, s.volume, Math.abs(Number(args?.[2]) || 0));
    }, 5, null);
  }

  for (const sig of ["soundPitch(n,n)", "soundPitch(s,n)"]) {
    registerFunction(registry, sig, (state, args) => {
      const s = getSoundData(state).sounds.get(normalizeIndex(args?.[0]));
      if (!s) return throwErr(state, `Invalid sound: ${args?.[0]}`, null);
      s.pitch = clamp(args?.[1], 0, 255);
      adapter?.setPitch?.(s, s.pitch, 0);
    }, 5, null);
  }
  for (const sig of ["soundPitch(n,n,n)", "soundPitch(s,n,n)"]) {
    registerFunction(registry, sig, (state, args) => {
      const s = getSoundData(state).sounds.get(normalizeIndex(args?.[0]));
      if (!s) return throwErr(state, `Invalid sound: ${args?.[0]}`, null);
      s.pitch = clamp(args?.[1], 0, 255);
      adapter?.setPitch?.(s, s.pitch, Math.abs(Number(args?.[2]) || 0));
    }, 5, null);
  }

  for (const sig of ["soundDSP(n,n)", "soundDSP(s,n)"]) {
    registerFunction(registry, sig, (state, args) => {
      const s = getSoundData(state).sounds.get(normalizeIndex(args?.[0]));
      if (!s) return;
      s.dsp = clamp(args?.[1], 0, 34);
    }, 5, null);
  }
  for (const sig of ["soundLevel(n,n)", "soundLevel(s,n)"]) {
    registerFunction(registry, sig, (state, args) => {
      const s = getSoundData(state).sounds.get(normalizeIndex(args?.[0]));
      if (!s) return;
      s.level = clamp(args?.[1], 20, 150);
    }, 5, null);
  }

  for (const sig of ["soundDSP(n)", "soundDSP(s)"]) {
    registerFunction(registry, sig, (state, args) => {
      return getSoundData(state).sounds.get(normalizeIndex(args?.[0]))?.dsp ?? 0;
    }, 2, "n");
  }
  for (const sig of ["soundLevel(n)", "soundLevel(s)"]) {
    registerFunction(registry, sig, (state, args) => {
      return getSoundData(state).sounds.get(normalizeIndex(args?.[0]))?.level ?? 0;
    }, 2, "n");
  }
  for (const sig of ["soundPitch(n)", "soundPitch(s)"]) {
    registerFunction(registry, sig, (state, args) => {
      return getSoundData(state).sounds.get(normalizeIndex(args?.[0]))?.pitch ?? 0;
    }, 2, "n");
  }
  for (const sig of ["soundVolume(n)", "soundVolume(s)"]) {
    registerFunction(registry, sig, (state, args) => {
      return getSoundData(state).sounds.get(normalizeIndex(args?.[0]))?.volume ?? 0;
    }, 2, "n");
  }
  for (const sig of ["soundPlaying(n)", "soundPlaying(s)"]) {
    registerFunction(registry, sig, (state, args) => {
      return getSoundData(state).sounds.get(normalizeIndex(args?.[0]))?.playing ? 1 : 0;
    }, 2, "n");
  }

  // Purge & Duration
  registerFunction(registry, "soundPurge()", (state) => {
    soundPurge(state);
  }, 5, null);

  // Nobody knows how long a sound is before it is loaded
  registerFunction(registry, "soundDuration(s)", () => 0, 5000, "n");

  // EmitSound
  const emitHandler = (state, args, level = 75, pitch = 100, volume = 1) => {
    const ent = args?.[0];
    if (!isValidEntity(ent)) return throwErr(state, "Invalid entity!", null);
    if (!isOwner(state, ent)) return throwErr(state, "You do not own this entity!", null);
    const data = getSoundData(state);
    if (!isAllowed(state, data)) return;
    const path = String(args?.[1] ?? "");
    adapter?.emit?.(ent, path, {
      level,
      pitch,
      volume,
      loop: false,
      allowLoop: false
    });
    pushSoundLog(state, `[emitSound] "${path}"`);
  };

  registerMethod(registry, "e", "emitSound(s)", (s, a) => emitHandler(s, a), 20, null);
  registerMethod(registry, "e", "emitSound(s,n)", (s, a) => emitHandler(s, a, a?.[2]), 20, null);
  registerMethod(registry, "e", "emitSound(s,n,n)", (s, a) => emitHandler(s, a, a?.[2], a?.[3]), 20, null);
  registerMethod(registry, "e", "emitSound(s,n,n,n)", (s, a) => emitHandler(s, a, a?.[2], a?.[3], a?.[4]), 20, null);
  registerMethod(registry, "e", "emitSoundStop(s)", (state, args) => {
    const ent = args?.[0];
    if (!isValidEntity(ent)) return throwErr(state, "Invalid entity!", null);
    if (!isOwner(state, ent)) return throwErr(state, "You do not own this entity!", null);
    adapter?.stopEmitted?.(ent, String(args?.[1] ?? ""));
    pushSoundLog(state, `[emitSoundStop] "${args?.[1] ?? ""}"`);
  }, 20, null);

  return { soundPurge, getSoundData };
}
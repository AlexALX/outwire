// js/platform/sound.js
// Sounds of chips in the browser, played with Web Audio or, if it is not there, with <audio>.

const LONG_SOUND_S = 30; // music: decoded it takes 10 MB for each minute, so it is not kept
const PRELOADS_AT_ONCE = 8;

/** Does the user pay for what is loaded? Not all browsers tell it. */
function isCostly({ connection } = globalThis.navigator ?? {}) {
  return Boolean(connection?.saveData) || connection?.type === "cellular";
}

/** @returns {{ url: string, ownPath: string }} where the site has a sound, and what it is called in UserFiles */
function resolveSound(path) {
  const raw = String(path ?? "").trim().replace(/\\/g, "/");
  // Signs before the name tell the game how to play it: "#music/song.mp3"
  const normalized = raw.replace(/^sound\//i, "").replace(/^[*#@<>^)}$!?]+/, "").replace(/^\/+/, "");
  const parts = normalized.split("/");
  if (!normalized || parts.some((part) => part === ".." || part === ".")) {
    throw new Error(`Invalid sound path "${path}"`);
  }
  const encodedPath = parts.map(encodeURIComponent).join("/");
  if (normalized.startsWith("e2files/")) return { url: `./${encodedPath}`, ownPath: normalized };
  return { url: `./external/sound/${encodedPath}`, ownPath: `sound/${normalized}` };
}

function clamp(value, min, max) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : min;
}

function setParam(param, value, context) {
  if (typeof param?.setValueAtTime === "function") {
    param.setValueAtTime(value, context.currentTime);
  } else if (param) {
    param.value = value;
  }
}

function rampParam(param, value, duration, context) {
  if (!param) return;
  const now = context.currentTime;
  const seconds = Math.max(0, Number(duration) || 0);
  param.cancelScheduledValues?.(now);
  if (seconds > 0 && typeof param.linearRampToValueAtTime === "function") {
    param.setValueAtTime?.(param.value, now);
    param.linearRampToValueAtTime(value, now + seconds);
  } else {
    setParam(param, value, context);
  }
}

function readAscii(view, offset, length) {
  if (offset < 0 || offset + length > view.byteLength) return "";
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

export function parseWavLoopMetadata(arrayBuffer) {
  if (!(arrayBuffer instanceof ArrayBuffer) || arrayBuffer.byteLength < 12) {
    return null;
  }

  const view = new DataView(arrayBuffer);
  if (readAscii(view, 0, 4) !== "RIFF" || readAscii(view, 8, 4) !== "WAVE") {
    return null;
  }

  let sampleRate = 0;
  let smplLoop = null;
  const cuePoints = new Map();
  const labeledRegions = [];

  let offset = 12;
  while (offset + 8 <= view.byteLength) {
    const chunkId = readAscii(view, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;
    const dataEnd = Math.min(view.byteLength, dataStart + chunkSize);

    if (chunkId === "fmt " && chunkSize >= 8 && dataStart + 8 <= view.byteLength) {
      sampleRate = view.getUint32(dataStart + 4, true);
    } else if (chunkId === "smpl" && chunkSize >= 36 && dataStart + 36 <= view.byteLength) {
      const numSampleLoops = view.getUint32(dataStart + 28, true);
      const samplerDataSize = view.getUint32(dataStart + 32, true);
      const loopsOffset = dataStart + 36 + samplerDataSize;

      for (let i = 0; i < numSampleLoops; i += 1) {
        const loopOffset = loopsOffset + i * 24;
        if (loopOffset + 24 > dataEnd) break;
        const startSample = view.getUint32(loopOffset + 8, true);
        const endSample = view.getUint32(loopOffset + 12, true);
        if (endSample > startSample) {
          smplLoop = { startSample, endSample };
          break;
        }
      }
    } else if (chunkId === "cue " && chunkSize >= 4 && dataStart + 4 <= view.byteLength) {
      const cueCount = view.getUint32(dataStart, true);
      for (let i = 0; i < cueCount; i += 1) {
        const cueOffset = dataStart + 4 + i * 24;
        if (cueOffset + 24 > dataEnd) break;
        const cueId = view.getUint32(cueOffset, true);
        const sampleOffset = view.getUint32(cueOffset + 20, true);
        cuePoints.set(cueId, sampleOffset);
      }
    } else if (chunkId === "LIST" && chunkSize >= 4 && readAscii(view, dataStart, 4) === "adtl") {
      let subOffset = dataStart + 4;
      while (subOffset + 8 <= dataEnd) {
        const subId = readAscii(view, subOffset, 4);
        const subSize = view.getUint32(subOffset + 4, true);
        const subStart = subOffset + 8;
        const subEnd = Math.min(dataEnd, subStart + subSize);

        if (subId === "ltxt" && subSize >= 20 && subStart + 20 <= dataEnd) {
          const cueId = view.getUint32(subStart, true);
          const sampleLength = view.getUint32(subStart + 4, true);
          const startSample = cuePoints.get(cueId);
          if (typeof startSample === "number" && sampleLength > 0) {
            labeledRegions.push({
              startSample,
              endSample: startSample + sampleLength
            });
          }
        }
        subOffset = subStart + subSize + (subSize % 2);
      }
    }

    offset = dataStart + chunkSize + (chunkSize % 2);
  }

  if (!sampleRate || sampleRate <= 0) return null;

  const chosen = smplLoop || labeledRegions[0] || null;
  if (!chosen) return null;

  return {
    loop: true,
    loopStart: chosen.startSample / sampleRate,
    loopEnd: chosen.endSample / sampleRate,
    source: smplLoop ? "smpl" : "adtl"
  };
}

/**
 * @param {object} [options]
 * @param {import("./user_files.js").UserFiles} [options.userFiles] sounds of the user, which are played instead of those of the site
 * @param {string[]} [options.loopingSounds]
 */
export function createBrowserSound(options = {}) {
  const { userFiles = null } = options;
  const activeByEntity = new Map();
  const hookedEntities = new WeakSet();
  const pendingHtmlPlayback = new Map();
  const pendingWebAudioPlayback = new Set();
  const decodedAssets = new Map();
  const playbackBySound = new WeakMap();
  const forcedLoopPaths = new Set(
    Array.isArray(options.loopingSounds)
      ? options.loopingSounds.map((p) => String(p ?? "").trim().replace(/\\/g, "/").replace(/^sound\//i, "").toLowerCase())
      : []
  );

  let audioContext = null;
  let audioContextUnavailable = false;
  let masterVolume = 1;

  const isForcedLoopPath = (path) => {
    const normalized = String(path ?? "")
      .trim()
      .replace(/\\/g, "/")
      .replace(/^sound\//i, "")
      .toLowerCase();
    return forcedLoopPaths.has(normalized);
  };

  const clearVolumeRamp = (playback) => {
    if (playback.volumeRamp !== null) {
      clearInterval(playback.volumeRamp);
      playback.volumeRamp = null;
    }
  };

  const finishPlayback = (playback) => {
    if (playback.finished) return;
    playback.finished = true;
    pendingWebAudioPlayback.delete(playback);
    if (playback.audio) pendingHtmlPlayback.delete(playback.audio);
    clearVolumeRamp(playback);

    if (playback.sound) {
      if (playbackBySound.get(playback.sound) === playback) {
        playbackBySound.delete(playback.sound);
      }
      playback.sound.playing = false;
    }

    const sounds = activeByEntity.get(playback.entity);
    const entries = sounds?.get(playback.path);
    if (!entries) return;
    entries.delete(playback);
    if (entries.size === 0) sounds.delete(playback.path);
    if (sounds.size === 0) activeByEntity.delete(playback.entity);

    playback.source?.disconnect?.();
    playback.gain?.disconnect?.();
  };

  const resolveEffectiveLoop = (playback) => {
    if (!playback.allowLoop) return false;
    if (typeof playback.loop === "boolean") return playback.loop;
    if (isForcedLoopPath(playback.path)) return true;
    return Boolean(playback.loopMeta?.loop);
  };

  const startWebAudioPlayback = (playback) => {
    if (playback.finished || playback.stopped || !playback.buffer) {
      pendingWebAudioPlayback.delete(playback);
      return;
    }
    if (!audioContext || audioContext.state !== "running") return;

    pendingWebAudioPlayback.delete(playback);
    try {
      const source = audioContext.createBufferSource();
      const gain = audioContext.createGain();
      const shouldLoop = resolveEffectiveLoop(playback);

      source.buffer = playback.buffer;
      source.loop = shouldLoop;

      if (shouldLoop) {
        const start = playback.loopStart ?? playback.loopMeta?.loopStart ?? 0;
        const end = playback.loopEnd ?? playback.loopMeta?.loopEnd ?? 0;
        if (Number.isFinite(start) && start >= 0 && start < playback.buffer.duration) {
          source.loopStart = start;
        }
        if (Number.isFinite(end) && end > source.loopStart && end <= playback.buffer.duration) {
          source.loopEnd = end;
        }
      }

      setParam(source.playbackRate, playback.pitch, audioContext);
      setParam(gain.gain, playback.volume * masterVolume, audioContext);
      source.connect(gain);
      gain.connect(audioContext.destination);
      source.onended = () => {
        if (!source.loop || playback.stopped) {
          finishPlayback(playback);
        }
      };
      playback.source = source;
      playback.gain = gain;
      source.start();
      playback.started = true;
    } catch (error) {
      finishPlayback(playback);
      console.error(`[E2 sound] Could not play "${playback.path}"`, error);
    }
  };

  const startPendingWebAudioPlayback = () => {
    for (const playback of Array.from(pendingWebAudioPlayback)) {
      startWebAudioPlayback(playback);
    }
  };

  const getAudioContext = () => {
    if (audioContext || audioContextUnavailable) return audioContext;
    const AudioContextConstructor = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (typeof AudioContextConstructor !== "function") return null;

    try {
      audioContext = new AudioContextConstructor();
      audioContext.addEventListener?.("statechange", () => {
        if (audioContext?.state === "running") startPendingWebAudioPlayback();
      });
    } catch (error) {
      audioContextUnavailable = true;
      console.error("[E2 sound] Could not initialize Web Audio; using HTML audio", error);
    }
    return audioContext;
  };

  const resumeAudioContext = () => {
    const context = getAudioContext();
    if (!context) return;
    if (context.state === "running") {
      startPendingWebAudioPlayback();
      return;
    }

    let resume;
    try {
      resume = context.resume?.();
    } catch (error) {
      if (error?.name !== "NotAllowedError") {
        console.error("[E2 sound] Could not resume Web Audio", error);
      }
      return;
    }
    if (resume && typeof resume.then === "function") {
      resume.then(startPendingWebAudioPlayback).catch((error) => {
        if (error?.name !== "NotAllowedError") {
          console.error("[E2 sound] Could not resume Web Audio", error);
        }
      });
    } else if (context.state === "running") {
      startPendingWebAudioPlayback();
    }
  };

  const fetchSound = async (url, priority = "auto") => {
    const response = await globalThis.fetch(url, { priority });
    if (!response.ok) throw new Error(`HTTP ${response.status} while loading "${url}"`);
    return response.arrayBuffer();
  };

  const readOwnSound = async (path) => {
    const bytes = await userFiles.readBytes(path);
    if (!bytes) throw new Error(`"${path}" is not there any more`);
    return bytes.slice().buffer; // the decoder takes it away
  };

  const loadAsset = (path, context, priority) => {
    if (userFiles && !userFiles.isReady) return userFiles.ready.then(() => loadAsset(path, context, priority));
    const { url, ownPath } = resolveSound(path);
    const own = userFiles?.find(ownPath);
    const key = own ? `${ownPath.toLowerCase()} ${own.updatedAt}` : url;
    const cached = decodedAssets.get(key);
    if (cached) return cached;

    const forget = () => {
      if (decodedAssets.get(key) === request) decodedAssets.delete(key);
    };
    const request = (own ? readOwnSound(ownPath) : fetchSound(url, priority)).then(async (data) => {
      const loopMeta = parseWavLoopMetadata(data.slice(0));
      const buffer = await context.decodeAudioData(data);
      if (buffer.duration > LONG_SOUND_S) forget();
      return { buffer, loopMeta };
    });

    decodedAssets.set(key, request);
    request.catch(forget);
    return request;
  };

  const waitingPreloads = new Set();
  let preloadCount = 0; // of those that are loading

  // A sound that is played meanwhile does not wait for the others, see loadAsset()
  const continuePreload = (context) => {
    for (const path of waitingPreloads) {
      if (preloadCount >= PRELOADS_AT_ONCE) return;
      waitingPreloads.delete(path);
      preloadCount += 1;
      // Scripts also name sounds of the game that the site does not have. If one is played, it says so
      Promise.resolve().then(() => loadAsset(path, context, "low")).catch(() => {}).finally(() => {
        preloadCount -= 1;
        continuePreload(context);
      });
    }
  };

  const trackPlayback = (playback) => {
    let sounds = activeByEntity.get(playback.entity);
    if (!sounds) {
      sounds = new Map();
      activeByEntity.set(playback.entity, sounds);
    }
    let entries = sounds.get(playback.path);
    if (!entries) {
      entries = new Set();
      sounds.set(playback.path, entries);
    }
    entries.add(playback);

    if (
      playback.entity &&
      typeof playback.entity === "object" &&
      !hookedEntities.has(playback.entity) &&
      playback.entity.onRemove instanceof Set
    ) {
      hookedEntities.add(playback.entity);
      playback.entity.onRemove.add(() => stopAll(playback.entity));
    }

    if (playback.sound) playbackBySound.set(playback.sound, playback);
  };

  const handleHtmlPlaybackError = (error, playback) => {
    if (playback.finished) return;
    if (error?.name === "NotAllowedError") {
      pendingHtmlPlayback.set(playback.audio, playback);
      return;
    }
    finishPlayback(playback);
    console.error(`[E2 sound] Could not play "${playback.path}"`, error);
  };

  const playHtmlAudio = (playback) => {
    let result;
    try {
      result = playback.audio.play();
    } catch (error) {
      handleHtmlPlaybackError(error, playback);
      return;
    }
    if (result && typeof result.catch === "function") {
      result.catch((error) => handleHtmlPlaybackError(error, playback));
    }
  };

  const retryPendingPlayback = () => {
    for (const [audio, playback] of pendingHtmlPlayback) {
      pendingHtmlPlayback.delete(audio);
      if (!playback.finished) playHtmlAudio(playback);
    }
    resumeAudioContext();
  };

  const stopPlayback = (playback) => {
    if (!playback || playback.finished) return;
    playback.stopped = true;
    pendingWebAudioPlayback.delete(playback);
    if (playback.audio) {
      pendingHtmlPlayback.delete(playback.audio);
      playback.audio.loop = false;
      playback.audio.pause();
      playback.audio.currentTime = 0;
    }
    if (playback.source && playback.started) {
      try {
        playback.source.loop = false;
        playback.source.stop();
      } catch (error) {
        if (error?.name !== "InvalidStateError") {
          console.error(`[E2 sound] Could not stop "${playback.path}"`, error);
        }
      }
    }
    finishPlayback(playback);
  };

  const stopAll = (entity) => {
    const sounds = activeByEntity.get(entity);
    if (!sounds) return;
    for (const entries of sounds.values()) {
      for (const playback of Array.from(entries)) stopPlayback(playback);
    }
  };

  const rampHtmlVolume = (playback, volume, duration) => {
    clearVolumeRamp(playback);
    const seconds = Math.max(0, Number(duration) || 0);
    const targetVolume = volume * masterVolume;
    if (!playback.audio || seconds === 0) {
      if (playback.audio) playback.audio.volume = targetVolume;
      return;
    }

    const startVolume = playback.audio.volume;
    const startTime = Date.now();
    playback.volumeRamp = setInterval(() => {
      if (playback.finished || !playback.audio) {
        clearVolumeRamp(playback);
        return;
      }
      const progress = Math.min(1, (Date.now() - startTime) / (seconds * 1000));
      playback.audio.volume = startVolume + (targetVolume - startVolume) * progress;
      if (progress === 1) clearVolumeRamp(playback);
    }, 16);
  };

  const setVolume = (playback, volume, duration = 0) => {
    if (!playback || playback.finished) return;
    const nextVolume = clamp(volume, 0, 1);
    playback.volume = nextVolume;
    if (playback.gain && audioContext) {
      rampParam(playback.gain.gain, nextVolume * masterVolume, duration, audioContext);
    } else {
      rampHtmlVolume(playback, nextVolume, duration);
    }
  };

  const setPitch = (playback, pitch, duration = 0) => {
    if (!playback || playback.finished) return;
    const nextPitch = Math.max(0.01, clamp(pitch, 0, 255) / 100);
    playback.pitch = nextPitch;
    if (playback.source && audioContext) {
      rampParam(playback.source.playbackRate, nextPitch, duration, audioContext);
    } else if (playback.audio) {
      playback.audio.playbackRate = nextPitch;
    }
  };

  const createPlayback = (entity, path, options = {}, sound = null) => {
    const soundPath = String(path ?? "");
    const allowLoop = options.allowLoop !== false;
    const explicitLoop =
      allowLoop && typeof options.loop === "boolean"
        ? options.loop
        : allowLoop && typeof sound?.loop === "boolean"
          ? sound.loop
          : null;

    const playback = {
      entity,
      path: soundPath,
      sound,
      volume: clamp(options.volume ?? 1, 0, 1),
      pitch: Math.max(0.01, clamp(options.pitch ?? 100, 0, 255) / 100),
      allowLoop,
      loop: explicitLoop,
      loopStart: Number.isFinite(Number(options.loopStart ?? sound?.loopStart))
        ? Number(options.loopStart ?? sound?.loopStart)
        : null,
      loopEnd: Number.isFinite(Number(options.loopEnd ?? sound?.loopEnd))
        ? Number(options.loopEnd ?? sound?.loopEnd)
        : null,
      loopMeta: null,
      audio: null,
      source: null,
      gain: null,
      buffer: null,
      started: false,
      stopped: false,
      finished: false,
      volumeRamp: null
    };
    trackPlayback(playback);

    const context = getAudioContext();
    if (context && typeof globalThis.fetch === "function") {
      let request;
      try {
        request = loadAsset(soundPath, context);
      } catch (error) {
        finishPlayback(playback);
        console.error(`[E2 sound] Failed to load "${soundPath}"`, error);
        return playback;
      }
      request.then(({ buffer, loopMeta }) => {
        if (playback.finished) return;
        playback.buffer = buffer;
        playback.loopMeta = loopMeta;
        pendingWebAudioPlayback.add(playback);
        resumeAudioContext();
      }).catch((error) => {
        if (playback.finished) return;
        finishPlayback(playback);
        console.error(`[E2 sound] Failed to load "${soundPath}"`, error);
      });
      resumeAudioContext();
      return playback;
    }

    if (typeof globalThis.Audio !== "function") {
      finishPlayback(playback);
      console.error("[E2 sound] Audio playback is not available in this environment");
      return playback;
    }

    try {
      const shouldLoop = allowLoop && (explicitLoop ?? isForcedLoopPath(soundPath));
      playback.audio = new globalThis.Audio(resolveSound(soundPath).url);
      playback.audio.loop = Boolean(shouldLoop);
      playback.audio.volume = playback.volume * masterVolume;
      playback.audio.playbackRate = playback.pitch;
      if (!playback.audio.loop) {
        playback.audio.addEventListener("ended", () => finishPlayback(playback), { once: true });
      }
      playback.audio.addEventListener("error", () => {
        if (playback.finished) return;
        finishPlayback(playback);
        console.error(`[E2 sound] Failed to load "${soundPath}"`);
      }, { once: true });
      playHtmlAudio(playback);
    } catch (error) {
      finishPlayback(playback);
      console.error(`[E2 sound] Failed to create audio for "${soundPath}"`, error);
    }
    return playback;
  };

  const document = globalThis.document;
  document?.addEventListener?.("pointerdown", retryPendingPlayback, true);
  document?.addEventListener?.("keydown", retryPendingPlayback, true);

  return {
    /** Loads sounds before they are played, in the background. @param {string[]} paths */
    preload(paths) {
      if (!paths.length || isCostly() || typeof globalThis.fetch !== "function") return;
      const context = getAudioContext();
      if (!context) return;
      for (const path of paths) waitingPreloads.add(path);
      continuePreload(context);
    },

    setMasterVolume(volume) {
      masterVolume = clamp(volume, 0, 1);
      for (const sounds of activeByEntity.values()) {
        for (const entries of sounds.values()) {
          for (const playback of entries) {
            if (playback.gain && audioContext) {
              playback.gain.gain.cancelScheduledValues?.(audioContext.currentTime);
              setParam(playback.gain.gain, playback.volume * masterVolume, audioContext);
            } else if (playback.audio) {
              clearVolumeRamp(playback);
              playback.audio.volume = playback.volume * masterVolume;
            }
          }
        }
      }
    },

    play(sound, options = {}) {
      if (!sound || typeof sound !== "object") return;
      stopPlayback(playbackBySound.get(sound));
      createPlayback(sound.entity ?? null, sound.path, {
        pitch: sound.pitch,
        volume: sound.volume,
        allowLoop: options.allowLoop !== false,
        loop: options.loop ?? sound.loop,
        loopStart: options.loopStart ?? sound.loopStart,
        loopEnd: options.loopEnd ?? sound.loopEnd
      }, sound);
    },

    stop(sound) {
      stopPlayback(playbackBySound.get(sound));
    },

    fadeOut(sound, duration) {
      setVolume(playbackBySound.get(sound), 0, duration);
    },

    setVolume(sound, volume, duration = 0) {
      setVolume(playbackBySound.get(sound), volume, duration);
    },

    setPitch(sound, pitch, duration = 0) {
      setPitch(playbackBySound.get(sound), pitch, duration);
    },

    emit(entity, path, options = {}) {
      createPlayback(entity, path, {
        ...options,
        loop: false,
        allowLoop: false
      });
    },

    stopEmitted(entity, path) {
      const entries = activeByEntity.get(entity)?.get(String(path ?? ""));
      if (!entries) return;
      for (const playback of Array.from(entries)) stopPlayback(playback);
    }
  };
}
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";
import { createBrowserSound } from "../../js/platform/sound.js";
import { Entity } from "../../js/world/entities.js";

test("browser sound adapter resolves sound paths from the sound directory", () => {
  const previousAudio = globalThis.Audio;
  const createdAudios = [];
  globalThis.Audio = class {
    constructor(src) {
      this.src = src;
      createdAudios.push(this);
    }

    addEventListener() {}
    play() {}
    pause() {}
  };

  try {
    const adapter = createBrowserSound();
    adapter.emit({}, "sound/generaluser-gs/bongo rim.wav");
    assert.equal(createdAudios[0].src, "./external/sound/generaluser-gs/bongo%20rim.wav");
  } finally {
    if (previousAudio === undefined) delete globalThis.Audio;
    else globalThis.Audio = previousAudio;
  }
});

test("browser sound adapter retries blocked playback after a user gesture", async () => {
  const previousAudio = globalThis.Audio;
  const previousDocument = globalThis.document;
  const listeners = new Map();
  let playCount = 0;
  globalThis.document = {
    addEventListener: (type, listener) => listeners.set(type, listener)
  };
  globalThis.Audio = class {
    addEventListener() {}
    play() {
      playCount += 1;
      if (playCount === 1) {
        const error = new Error("Playback requires a user gesture");
        error.name = "NotAllowedError";
        return Promise.reject(error);
      }
      return Promise.resolve();
    }
    pause() {}
  };

  try {
    const adapter = createBrowserSound();
    adapter.emit({}, "generaluser-gs/agogo.wav");
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(playCount, 1);

    listeners.get("pointerdown")();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(playCount, 2);
  } finally {
    if (previousAudio === undefined) delete globalThis.Audio;
    else globalThis.Audio = previousAudio;
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test("Web Audio caches decoded samples and cancels notes stopped while loading", async () => {
  const previousAudioContext = globalThis.AudioContext;
  const previousWebkitAudioContext = globalThis.webkitAudioContext;
  const previousFetch = globalThis.fetch;
  let fetchCount = 0;
  let decodeCount = 0;
  let resolveFetch;
  const fetchResponse = new Promise((resolve) => {
    resolveFetch = resolve;
  });
  const sources = [];
  const gains = [];
  const makeParam = (value) => ({
    value,
    setValueAtTime(nextValue) { this.value = nextValue; },
    linearRampToValueAtTime(nextValue) { this.value = nextValue; },
    cancelScheduledValues() {}
  });
  globalThis.fetch = (url) => {
    fetchCount += 1;
    assert.equal(url, "./external/sound/generaluser-gs/finger%20bass-g1.wav");
    return fetchResponse;
  };
  globalThis.AudioContext = class {
    constructor() {
      this.state = "running";
      this.currentTime = 0;
      this.destination = {};
    }

    addEventListener() {}
    decodeAudioData() {
      decodeCount += 1;
      return Promise.resolve({ duration: 1 });
    }
    createBufferSource() {
      const source = {
        playbackRate: makeParam(1),
        connect() {},
        disconnect() {},
        start() { this.started = true; },
        stop() { this.stopped = true; this.onended?.(); }
      };
      sources.push(source);
      return source;
    }
    createGain() {
      const gain = { gain: makeParam(1), connect() {}, disconnect() {} };
      gains.push(gain);
      return gain;
    }
  };

  try {
    const adapter = createBrowserSound();
    const entity = { entIndex: 32 };
    const stoppedBeforeLoad = {
      entity,
      path: "generaluser-gs/finger bass-g1.wav",
      pitch: 100,
      volume: 1,
      playing: true
    };
    adapter.play(stoppedBeforeLoad);
    adapter.stop(stoppedBeforeLoad);

    const liveSound = {
      entity,
      path: "generaluser-gs/finger bass-g1.wav",
      pitch: 100,
      volume: 1,
      playing: true
    };
    adapter.play(liveSound);
    adapter.setPitch(liveSound, 150);
    adapter.setMasterVolume(0.5);
    adapter.setVolume(liveSound, 0.4);
    assert.equal(fetchCount, 1);

    resolveFetch({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8))
    });
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(decodeCount, 1);
    assert.equal(sources.length, 1);
    assert.equal(sources[0].started, true);
    assert.equal(sources[0].playbackRate.value, 1.5);
    assert.equal(gains[0].gain.value, 0.2);
    assert.equal(stoppedBeforeLoad.playing, false);

    adapter.stop(liveSound);
    assert.equal(sources[0].stopped, true);
  } finally {
    if (previousAudioContext === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = previousAudioContext;
    if (previousWebkitAudioContext === undefined) delete globalThis.webkitAudioContext;
    else globalThis.webkitAudioContext = previousWebkitAudioContext;
    if (previousFetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = previousFetch;
  }
});

test("sounds that the code names are loaded before they are played, a missing one stops nothing", async (t) => {
  const waiting = new Map(), previous = globalThis.AudioContext;
  t.mock.method(globalThis, "fetch", (url) => new Promise((resolve) => waiting.set(decodeURI(url.split("/").pop()), resolve)));
  let decoded = 0;
  globalThis.AudioContext = class {
    state = "suspended";
    addEventListener() {}
    async resume() {}
    async decodeAudioData() { decoded += 1; return { duration: 1 }; }
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = previous;
  });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const answer = (name, ok = true) => waiting.get(name)({ ok, status: ok ? 200 : 404, arrayBuffer: async () => new ArrayBuffer(8) });

  const registry = createCoreRegistry({ sound: createBrowserSound() });
  const names = Array.from({ length: 10 }, (_, index) => `n${index}.wav`);
  await createChip(`#include "lib"
# "comment.wav"
Names = array("${names.join('", "')}", "n0.wav", "song.mp3", "last.wav")`, registry, {
    loadInclude: async () => 'function string getSound() { return "inc.wav" }'
  });
  await settle();
  assert.deepEqual([...waiting.keys()], names.slice(0, 8), "not all at once");

  answer("n0.wav", false);
  for (const name of names.slice(1, 8)) answer(name);
  await settle();
  assert.deepEqual([...waiting.keys()], [...names, "last.wav", "inc.wav"]);
  for (const name of ["n8.wav", "n9.wav", "last.wav", "inc.wav"]) answer(name);
  await settle();
  assert.equal(decoded, 11);

  await createChip('Name = "n1.wav"', registry);
  await settle();
  assert.equal(globalThis.fetch.mock.callCount(), 12, "a sound that is there is not loaded again");
});

test("Web Audio resumes pending notes after a user gesture", async () => {
  const previousAudioContext = globalThis.AudioContext;
  const previousFetch = globalThis.fetch;
  const previousDocument = globalThis.document;
  const listeners = new Map();
  let unlocked = false;
  let sourceCount = 0;
  globalThis.document = {
    addEventListener: (type, listener) => listeners.set(type, listener)
  };
  globalThis.fetch = async () => ({
    ok: true,
    arrayBuffer: async () => new ArrayBuffer(8)
  });
  globalThis.AudioContext = class {
    constructor() {
      this.state = "suspended";
      this.currentTime = 0;
      this.destination = {};
    }

    addEventListener() {}
    decodeAudioData() { return Promise.resolve({ duration: 1 }); }
    resume() {
      if (!unlocked) {
        const error = new Error("User gesture required");
        error.name = "NotAllowedError";
        return Promise.reject(error);
      }
      this.state = "running";
      return Promise.resolve();
    }
    createBufferSource() {
      sourceCount += 1;
      return {
        playbackRate: { value: 1, setValueAtTime(value) { this.value = value; } },
        connect() {},
        start() {},
        stop() {},
        disconnect() {}
      };
    }
    createGain() {
      return {
        gain: { value: 1, setValueAtTime(value) { this.value = value; } },
        connect() {},
        disconnect() {}
      };
    }
  };

  try {
    const adapter = createBrowserSound();
    adapter.emit({}, "generaluser-gs/agogo.wav");
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(sourceCount, 0);

    unlocked = true;
    listeners.get("pointerdown")();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(sourceCount, 1);
  } finally {
    if (previousAudioContext === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = previousAudioContext;
    if (previousFetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = previousFetch;
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test("E2 soundPlay uses browser audio and supports pitch, volume, and stop", async () => {
  const previousAudio = globalThis.Audio;
  const createdAudios = [];
  globalThis.Audio = class {
    constructor(src) {
      this.src = src;
      this.volume = 1;
      this.playbackRate = 1;
      this.currentTime = 0;
      this.pauseCount = 0;
      createdAudios.push(this);
    }

    addEventListener() {}
    play() { return Promise.resolve(); }
    pause() { this.pauseCount += 1; }
  };

  try {
    const registry = createCoreRegistry({ sound: createBrowserSound() });
    const chip = await createChip(`
event chat(Target:entity, Said:string, Team:number) {
  Target:soundPlay(1, 0, "generaluser-gs/agogo.wav")
  soundPitch(1, 150)
  soundVolume(1, 0.4)
  soundStop(1)
}
`, registry);
    const entity = new Entity({ entIndex: 11, className: "prop_physics" });
    chip.executeEvent("chat", [entity, "", 0]);

    assert.equal(createdAudios.length, 1);
    assert.equal(createdAudios[0].src, "./external/sound/generaluser-gs/agogo.wav");
    assert.equal(createdAudios[0].playbackRate, 1.5);
    assert.equal(createdAudios[0].volume, 0.4);
    assert.equal(createdAudios[0].pauseCount, 1);
  } finally {
    if (previousAudio === undefined) delete globalThis.Audio;
    else globalThis.Audio = previousAudio;
  }
});

test("the soundPlay example plays a sample from an E2 timer", async () => {
  const previousAudio = globalThis.Audio;
  const createdAudios = [];
  globalThis.Audio = class {
    constructor(src) {
      this.src = src;
      createdAudios.push(this);
    }

    addEventListener() {}
    play() { return Promise.resolve(); }
    pause() {}
  };

  const registry = createCoreRegistry({ sound: createBrowserSound() });
  let chip;

  try {
    const source = await readFile(new URL("../../samples/expression2/sound_play_test.txt", import.meta.url), "utf8");
    chip = await createChip(source, registry);
    for (let i = 0; i < 4; i += 1) registry.world.clock.step(250);
    await new Promise((resolve) => setTimeout(resolve, 0));

    assert.equal(chip.vars.Calls, 1);
    assert.equal(chip.vars.SoundPlaying, 1);
    assert.equal(createdAudios[0]?.src, "./external/sound/generaluser-gs/agogo.wav");
  } finally {
    chip?.stop();
    if (previousAudio === undefined) delete globalThis.Audio;
    else globalThis.Audio = previousAudio;
  }
});

test("sound limits follow live Wiremod convars", () => {
  const played = [];
  const registry = createCoreRegistry({
    sound: { play: (sound) => played.push(sound) }
  });
  const convars = registry.world.convars;
  const soundPlay = registry.functions["soundPlay(s,n,s)"].fn;

  convars.set("wire_expression2_maxsounds", 1);
  const firstChip = { entity: { entIndex: 21 } };
  soundPlay(firstChip, ["first", 0, "generaluser-gs/agogo.wav"]);
  soundPlay(firstChip, ["second", 0, "generaluser-gs/agogo.wav"]);
  assert.equal(played.length, 1);

  convars.set("wire_expression2_maxsounds", 2);
  soundPlay(firstChip, ["second", 0, "generaluser-gs/agogo.wav"]);
  assert.equal(played.length, 2);

  convars.set("wire_expression2_sound_burst_max", 1);
  convars.set("wire_expression2_sound_burst_rate", 1000);
  const secondChip = { entity: { entIndex: 22 } };
  soundPlay(secondChip, ["first", 0, "generaluser-gs/agogo.wav"]);
  soundPlay(secondChip, ["second", 0, "generaluser-gs/agogo.wav"]);
  assert.equal(played.length, 3);

  convars.set("wire_expression2_sound_burst_rate", 0);
  soundPlay(secondChip, ["second", 0, "generaluser-gs/agogo.wav"]);
  assert.equal(played.length, 4);
});

const STORAGE_KEY = "e2js_master_volume";

function isValidVolume(value) {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

/** @param {{ slider: HTMLInputElement, output?: HTMLElement }} options output: gets the volume in percent */
export function attachMasterVolumeControl({
  slider,
  output,
  convars,
  storage: providedStorage,
  eventTarget = globalThis
}) {
  if (!slider || !convars?.has?.("volume")) return () => {};

  let storage = providedStorage ?? null;
  let storageEnabled = true;
  if (providedStorage === undefined) {
    try {
      storage = globalThis.localStorage ?? null;
    } catch (error) {
      storageEnabled = false;
      console.warn("[E2 sound] Could not access saved volume", error);
    }
  }

  const disableStorage = (error) => {
    if (!storageEnabled) return;
    storageEnabled = false;
    console.warn("[E2 sound] Could not save volume preference", error);
  };

  if (storageEnabled && storage) {
    try {
      const saved = storage.getItem(STORAGE_KEY);
      if (saved !== null) {
        const volume = Number(saved);
        if (isValidVolume(volume)) convars.set("volume", volume);
        else console.warn(`[E2 sound] Ignoring invalid saved volume "${saved}"`);
      }
    } catch (error) {
      disableStorage(error);
    }
  }

  const render = (volume) => {
    const value = Number(volume);
    const sliderValue = String(value);
    if (slider.value !== sliderValue) slider.value = sliderValue;
    const text = `${Math.round(value * 100)}%`;
    if (output) output.textContent = text;
    slider.setAttribute("aria-valuetext", text);
  };

  const save = (volume) => {
    if (!storageEnabled || !storage) return;
    try {
      storage.setItem(STORAGE_KEY, String(volume));
    } catch (error) {
      disableStorage(error);
    }
  };

  render(convars.getNumber("volume"));
  let sliderInteraction = false;
  let syncingStorage = false;
  const unsubscribe = convars.onChange((name, value) => {
    if (name !== "volume") return;
    render(value);
    if (!sliderInteraction && !syncingStorage) save(value);
  });

  const onInput = () => {
    sliderInteraction = true;
    convars.set("volume", slider.value);
  };
  const onChange = () => {
    sliderInteraction = false;
    save(convars.getNumber("volume"));
  };
  const onStorage = (event) => {
    if (event.key !== STORAGE_KEY) return;
    syncingStorage = true;
    try {
      if (event.newValue === null) {
        convars.set("volume", 1);
        return;
      }
      const volume = Number(event.newValue);
      if (!isValidVolume(volume)) {
        console.warn(`[E2 sound] Ignoring invalid shared volume "${event.newValue}"`);
        return;
      }
      convars.set("volume", volume);
    } finally {
      syncingStorage = false;
    }
  };

  slider.addEventListener("input", onInput);
  slider.addEventListener("change", onChange);
  eventTarget?.addEventListener?.("storage", onStorage);

  return () => {
    unsubscribe();
    slider.removeEventListener("input", onInput);
    slider.removeEventListener("change", onChange);
    eventTarget?.removeEventListener?.("storage", onStorage);
  };
}

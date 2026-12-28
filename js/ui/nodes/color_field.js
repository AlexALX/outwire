// js/ui/nodes/color_field.js
// Fields of the inspector with a history: colors to choose from, and inputs that give many values on their way.

const drawSwatch = ({ color, title }) => `
  <button type="button" class="color-swatch" data-color="${color}" data-hint="${title}" aria-label="${title}"></button>`;

/**
 * An input that gives a value for every letter or every step of the mouse. Going back is one step.
 * @param {HTMLInputElement} input
 * @param {{ onStart: () => (() => void), onInput: () => void }} handlers onStart: a value starts to change, returns what
 *   to call when that is over
 */
export function bindSteps(input, { onStart, onInput }) {
  let end = null;
  input.addEventListener("input", () => {
    end ??= onStart();
    onInput();
  });
  input.addEventListener("change", () => {
    end?.();
    end = null;
  });
}

/**
 * @param {object} options
 * @param {string} options.label what gets the color
 * @param {string[]} options.colors "#rrggbb"
 * @param {{ title: string, getColor: () => string }|null} [options.usual] the color without an own one, which is ""
 * @param {() => (() => void)} options.onStart see bindSteps()
 * @param {(color: string) => void} options.onChange
 * @returns {{ el: HTMLElement, update: (color: string) => void }}
 */
export function createColorField({ label, colors, usual = null, onStart, onChange }) {
  const el = document.createElement("div");
  el.className = "inspector-field";
  const swatches = [...(usual ? [{ color: "", title: usual.title }] : []), ...colors.map((color) => ({ color, title: color }))];
  el.innerHTML = `
    <span>Color</span>
    <div class="color-choice" role="group" aria-label="${label}">
      ${swatches.map(drawSwatch).join("")}
      <input type="color" data-hint="Any other color" aria-label="Any other color" />
    </div>`;
  const btns = el.querySelectorAll("[data-color]");
  const ownInput = el.querySelector("input");
  for (const btn of btns) {
    btn.onclick = () => {
      const end = onStart();
      onChange(btn.dataset.color);
      end();
    };
  }
  bindSteps(ownInput, { onStart, onInput: () => onChange(ownInput.value) });
  return {
    el,
    update(color) {
      for (const btn of btns) {
        btn.style.setProperty("--swatch-color", btn.dataset.color || usual.getColor());
        btn.setAttribute("aria-pressed", String(btn.dataset.color === color));
      }
      ownInput.value = color || usual.getColor();
      ownInput.classList.toggle("is-used", Boolean(color) && !colors.includes(color));
    }
  };
}

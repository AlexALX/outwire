// js/ui/editor/tabs/tab_scroll.js
// Tabs that have no room beside each other: the wheel and two arrows go through them. The buttons are only there while they are needed.

const PAGE = 0.8; // how much of the visible part one click goes on
const CLICK_PAUSE = 400; // ms, a click in this time goes on from where the last one will end

/**
 * @param {object} els
 * @param {HTMLElement} els.bar all of it
 * @param {HTMLElement} els.list what scrolls
 * @param {HTMLElement} els.buttons for tabs without room, with a button for each [data-scroll]
 * @param {HTMLElement} els.newButton it always has its place
 * @returns {{ update: () => void, showActive: () => void }} update: there are other tabs
 */
export function attachTabScroll({ bar, list, buttons, newButton }) {
  const arrows = [...buttons.querySelectorAll("[data-scroll]")];
  let goal = 0, clickedAt = -Infinity;

  const updateArrows = () => {
    const end = list.scrollWidth - list.clientWidth;
    for (const arrow of arrows) arrow.disabled = arrow.dataset.scroll < 0 ? list.scrollLeft < 1 : list.scrollLeft > end - 1;
  };
  const showActive = () => list.querySelector(".is-active")?.scrollIntoView({ block: "nearest", inline: "nearest" });

  function update() {
    const wasHidden = buttons.hidden;
    // Without the buttons there is more room, so it is measured as if they were not there, or they would come and go
    buttons.hidden = list.scrollWidth <= bar.clientWidth - newButton.offsetWidth + 1;
    if (wasHidden && !buttons.hidden) showActive(); // they can be above it now
    updateArrows();
  }

  buttons.addEventListener("click", ({ target }) => {
    const direction = Number(target.closest("[data-scroll]")?.dataset.scroll);
    if (!direction) return;
    const now = performance.now(), from = now - clickedAt < CLICK_PAUSE ? goal : list.scrollLeft;
    clickedAt = now;
    goal = Math.max(0, Math.min(list.scrollWidth - list.clientWidth, from + direction * list.clientWidth * PAGE));
    list.scrollTo({ left: goal, behavior: "smooth" });
  });
  bar.addEventListener("wheel", (e) => {
    if (e.deltaX || list.scrollWidth <= list.clientWidth) return;
    e.preventDefault();
    list.scrollLeft += e.deltaY;
  }, { passive: false });
  list.addEventListener("scroll", updateArrows, { passive: true });
  new ResizeObserver(update).observe(bar);
  return { update, showActive };
}

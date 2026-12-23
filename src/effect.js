// One run of the effect. The dark page always lies on top, clipped to the liquid: it grows out of the
// hole on the way to dark and back into it on the way to light. It can be turned round at any moment,
// and then ends on the page it started from.
import { ART, ART_CSS, COLOURS } from "./art.js";
import { floodFrames, sinkFrames, UNIT } from "./shapes.js";
import * as timeline from "./timeline.js";

// Missing on a server, where this is only imported.
const root = globalThis.document?.documentElement;
// The performing copy's box, in units around the hole: wide enough for the cover lying beside it,
// since only what's inside the box is sure to be in the transition's picture.
const STAGE = { left: 43, top: 20, size: 122 };

// The page's own names would lift those parts above the liquid, and its own colour fades would show
// the old colours surfacing, so both are set aside while this runs.
const PAGE_CSS = `
  :root[data-manhole-page] { transition: none !important; }
  :root[data-manhole-page] :not(manhole-stage), :root[data-manhole-page] :not(manhole-stage)::before, :root[data-manhole-page] :not(manhole-stage)::after { view-transition-name: none !important; transition: none !important; }
  :root[data-manhole-page="light"] { view-transition-name: manhole-light !important; }
  :root[data-manhole-page="dark"] { view-transition-name: manhole-dark !important; }
  :root[data-manhole-page]::view-transition-group(*), :root[data-manhole-page]::view-transition-image-pair(*), :root[data-manhole-page]::view-transition-old(*), :root[data-manhole-page]::view-transition-new(*) { animation: none; }
  :root[data-manhole-page]::view-transition-old(manhole-stage) { display: none; }
  :root[data-manhole-page]::view-transition-group(manhole-dark) { z-index: 1; background: var(--manhole-flood); }
  :root[data-manhole-page]::view-transition-group(manhole-stage) { z-index: 2; }
  manhole-stage { position: fixed; z-index: 2147483647; pointer-events: none; view-transition-name: manhole-stage; }
  .manhole-solid { position: fixed; z-index: 2147483646; inset: 0; background: var(--manhole-flood); pointer-events: none; }
`;

let pageSheet = null;
function stylePage() {
  if (!pageSheet) {
    pageSheet = new CSSStyleSheet();
    pageSheet.replaceSync(PAGE_CSS);
  }
  // Checked each time, since the page may have replaced the whole list.
  if (!document.adoptedStyleSheets.includes(pageSheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, pageSheet];
}

/**
 * @param {{
 *   host: HTMLElement, art: HTMLElement, from: "light" | "dark", rate: number,
 *   apply: (theme: "light" | "dark") => void,
 * }} options  art: the switch's own picture, which is copied. apply: changes the page.
 */
export function startEffect({ host, art, from, rate, apply }) {
  const to = from === "dark" ? "light" : "dark";
  const box = host.getBoundingClientRect();
  const scale = box.width / UNIT;
  const hole = { x: box.left + box.width / 2, y: box.top + box.height / 2, rim: box.width / 2 - 1 };
  // Above: how far the picture being clipped starts above the visible page.
  const flood = (above = 0) => floodFrames({ ...hole, y: hole.y + above, width: innerWidth, height: innerHeight + above });

  let forwards = true;
  let finished = false;
  let animations = [];
  const wanted = () => (forwards ? to : from);
  const finish = () => {
    finished = true;
    for (const animation of animations) animation.finish();
  };
  const play = (element, keyframes, pseudoElement) => {
    const animation = element.animate(keyframes, { duration: timeline.TOTAL_MS, fill: "both", pseudoElement });
    animation.playbackRate = forwards ? rate : -rate;
    animations.push(animation);
    return animation;
  };

  stylePage();
  const coverAt = getComputedStyle(art.querySelector(".cover")).transform;
  const stage = createStage(art, box, scale);
  root.style.setProperty("--manhole-flood", getComputedStyle(art.querySelector(".level")).backgroundColor);

  function performOnStage() {
    const part = (name) => stage.shadowRoot.querySelector(name);
    const level = timeline.levelKeyframes(to, sinkFrames({ bold: "small" in art.dataset }));
    play(part(".level"), level);
    play(part(".wet"), level);
    play(part(".glint"), timeline.glintKeyframes(to));
    play(part(".rim"), timeline.rimKeyframes(to));
    play(part(".face.dark"), timeline.faceKeyframes(to));
    return play(part(".cover"), timeline.coverKeyframes(coverAt));
  }

  async function withViewTransition() {
    const transition = document.startViewTransition(() => {
      apply(to);
      root.dataset.manholePage = to;
    });
    transition.finished.catch(() => {});
    const ready = await transition.ready.then(() => true, () => false);
    if (!ready || finished) {
      transition.skipTransition();
      await transition.updateCallbackDone;
      return;
    }
    // Keeps both pictures up until the page beneath is the right one, even after turning round.
    const hold = root.animate({ opacity: [1, 1] }, { duration: 1, pseudoElement: "::view-transition" });
    hold.pause();
    try {
      play(root, timeline.liquidKeyframes(to, flood(hiddenAbove(stage))), "::view-transition-group(manhole-dark)");
      play(root, timeline.surfaceKeyframes(to), `::view-transition-${to === "dark" ? "new" : "old"}(manhole-dark)`);
      await performOnStage().finished;
      apply(wanted());
    } finally {
      hold.cancel();
      transition.skipTransition();
    }
    await transition.finished.catch(() => {});
  }

  // Both pages can't be on screen at once, so solid colour covers the change, whichever way it's going.
  async function withSolidColour() {
    const solid = Object.assign(document.createElement("div"), { className: "manhole-solid" });
    root.append(solid);
    // The liquid was drawn to cover the window as it was.
    addEventListener("resize", finish);
    let watching = true;
    try {
      play(solid, timeline.solidKeyframes(to, flood()));
      const main = performOnStage();
      let shown = from;
      (function watch() {
        if (!watching) return;
        const passed = Number(main.currentTime) >= timeline.coveredAt(to);
        if (shown !== (passed ? to : from)) apply((shown = passed ? to : from));
        requestAnimationFrame(watch);
      })();
      await main.finished;
    } finally {
      watching = false;
      removeEventListener("resize", finish);
      solid.remove();
    }
  }

  async function run() {
    host.toggleAttribute("performing", true);
    // The page's picture is named by its mode. The stage is in both pictures, or the old one would show a gap.
    root.dataset.manholePage = from;
    root.append(stage);
    try {
      await (document.startViewTransition ? withViewTransition() : withSolidColour());
    } catch (error) {
      // The effect is decoration: whatever stops it, the mode still changes.
      console.warn("manhole-toggle: the mode changed without its effect.", error);
    } finally {
      finished = true;
      apply(wanted());
      for (const animation of animations) animation.cancel();
      stage.remove();
      root.style.removeProperty("--manhole-flood");
      // Settles the page's colours while its own fades are still set aside, or they'd fade in from the wrong ones.
      root.getBoundingClientRect();
      delete root.dataset.manholePage;
      host.toggleAttribute("performing", false);
    }
  }

  return {
    done: run(),
    /** Turns it round. Returns the mode it's now heading for. */
    reverse() {
      forwards = !forwards;
      for (const animation of animations) animation.playbackRate = forwards ? rate : -rate;
      return wanted();
    },
    /** Jumps to the end of the way it's going. */
    finish,
  };
}

function createStage(art, box, scale) {
  const stage = document.createElement("manhole-stage");
  Object.assign(stage.style, {
    left: `${box.left - STAGE.left * scale}px`,
    top: `${box.top - STAGE.top * scale}px`,
    width: `${STAGE.size * scale}px`,
    height: `${STAGE.size * scale}px`,
  });
  stage.ariaHidden = "true";
  // The copy takes its colours from where the switch is, which may set its own.
  const colours = getComputedStyle(art);
  const shadow = stage.attachShadow({ mode: "open" });
  shadow.innerHTML = `<div class="art">${ART}</div>`;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(ART_CSS);
  shadow.adoptedStyleSheets = [sheet];
  const copy = shadow.firstElementChild;
  Object.assign(copy.dataset, art.dataset);
  for (const name of COLOURS) {
    const value = colours.getPropertyValue(name);
    if (value) copy.style.setProperty(name, value);
  }
  Object.assign(copy.style, { left: `${STAGE.left * scale}px`, top: `${STAGE.top * scale}px`, transform: `scale(${scale})` });
  return stage;
}

// On a phone a view transition's picture also covers the area behind the address bar, so it starts
// above the visible page. The browser has placed the stage within it, which tells by how much.
function hiddenAbove(stage) {
  const { transform } = getComputedStyle(root, "::view-transition-group(manhole-stage)");
  return new DOMMatrix(transform).f - stage.getBoundingClientRect().top;
}

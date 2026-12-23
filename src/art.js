// What the switch looks like: a hole with a cover on it. The same art is used for the switch itself
// and for the copy that performs above the page. Drawn in a 44-unit box and scaled to size.

const SUN = `<circle cx="12" cy="12" r="3"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/>`;
const MOON = `<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>`;
const NOTCHES = Array.from({ length: 6 }, (_, index) => `<path d="M23 7.5v2.5" transform="rotate(${index * 60 + 30} 23 23)"/>`).join("");

const face = (mode, icon) => `<span class="face ${mode}"><svg class="notches" viewBox="0 0 46 46">${NOTCHES}</svg><svg class="icon" viewBox="0 0 24 24">${icon}</svg></span>`;

export const ART = `
  <span class="hole"><span class="wet"></span><span class="level"></span><span class="glint"></span></span>
  <span class="rim"></span>
  <svg class="feelers" viewBox="0 0 44 44"><path d="M30 12C36 10 35 2 42 -1C46 -2.500 48 1 46.500 2.500C45.500 .8 43.500 .8 42 2.500C38.500 6 40 13 35 16Z"/><path d="M35 17C40 17 42 12 47 12.500C50 13 50.500 16 48.500 17C48.500 15 47 14.500 45.500 15.500C42.500 17.500 41 21 36.500 21Z"/></svg>
  <span class="cover">${face("light", SUN)}${face("dark", MOON)}</span>`;

export const ART_CSS = `
  .art { position: absolute; top: 0; left: 0; width: 44px; height: 44px; transform-origin: 0 0; pointer-events: none; }
  .art > * { position: absolute; inset: 0; border-radius: 50%; }
  .hole {
    overflow: hidden;
    background: radial-gradient(circle at 50% 60%, #060504 0 20%, #1c1712 21% 29%, #2f2720 30% 39%, #4b4035 40% 49%, #6d6051 50% 59%, #93846f 60%);
  }
  .rim { box-shadow: 0 0 0 2px var(--rim); }
  .level, .wet { position: absolute; inset: 0; background: var(--liquid); clip-path: circle(0); }
  /* A lighter copy just above the liquid, for a wet edge. */
  .wet { top: -1px; height: 46px; background: var(--edge); }
  .glint { position: absolute; top: 13px; left: 14px; width: 7px; height: 3px; border-radius: 50%; background: var(--glint); rotate: -28deg; opacity: 0; }

  /* Both faces are there at once, so each has its own mode's colours rather than the page's. */
  .face {
    position: absolute; inset: -1px; display: grid; place-items: center; border-radius: 50%;
    color: var(--mark);
    /* Rings as a gradient: Firefox's page captures square off inset shadows on a tilted circle. */
    background: radial-gradient(circle closest-side, var(--metal) 78%, color-mix(in srgb, var(--mark) 45%, var(--metal)) 78.5% 82%, var(--metal) 82.5% 91%, var(--mark) 91.5%);
  }
  .face.light { --metal: var(--manhole-cover-light, #dcd8ce); --mark: var(--manhole-mark-light, #1d1c1a); }
  .face.dark { --metal: var(--manhole-cover-dark, #3b3a38); --mark: var(--manhole-mark-dark, #f6f1e7); clip-path: circle(0%); }
  [data-theme="dark"] .face.dark { clip-path: circle(80%); }
  .face > svg { grid-area: 1 / 1; fill: currentColor; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .icon { width: 20px; height: 20px; }
  .notches { width: 100%; height: 100%; stroke-width: 3; }
  /* Small, the notches only crowd the sun or moon. */
  [data-small] .notches { display: none; }
  [data-small] .icon { width: 27px; height: 27px; }

  /* A record: grooves catching the light, and the label in the middle carries the sun or moon. */
  [data-cover="vinyl"] .face {
    --label: var(--manhole-label-light, #c23a1d); --on-label: #fff6ec;
    background:
      radial-gradient(circle, var(--label) 0 41%, transparent 42%),
      conic-gradient(from 20deg, transparent 0 8%, rgb(255 255 255 / 22%) 13%, transparent 19% 56%, rgb(255 255 255 / 16%) 62%, transparent 69%),
      repeating-radial-gradient(circle, #1a1918 0 1.1px, #33312e 1.2px 1.9px);
    box-shadow: 0 0 0 .5px rgb(255 255 255 / 30%);
    color: var(--on-label);
  }
  [data-cover="vinyl"] .face.dark { --label: var(--manhole-label-dark, #ff7a4d); --on-label: #1c0c05; }
  [data-cover="vinyl"] .notches { display: none; }
  [data-cover="vinyl"] .icon { width: 13px; height: 13px; }
  [data-cover="vinyl"][data-small] .icon { width: 17px; height: 17px; }

  .feelers { overflow: visible; fill: var(--liquid); opacity: 0; scale: 0; transform-origin: 32px 17px; }
  .art { --liquid: var(--manhole-liquid, #060504); --edge: var(--manhole-edge, #a3947f); --glint: var(--manhole-glint, #efe6d8); --rim: var(--manhole-rim, #8d867b); }
  .art[data-liquid="slime"] { --liquid: var(--manhole-liquid, #3f9b0b); --edge: var(--manhole-edge, #a6e34a); --glint: var(--manhole-glint, #efffc9); }

  /* High contrast drops gradients and shadows. Without a solid face, the sun would show through the moon. */
  @media (forced-colors: active) {
    .art[data-cover] .face { box-sizing: border-box; border: 2px solid ButtonText; background: ButtonFace; color: ButtonText; }
    .rim { box-sizing: border-box; border: 1px solid ButtonText; }
  }
`;

/** What a page can set to recolour the switch. */
export const COLOURS = [
  ...["liquid", "edge", "glint", "rim"],
  ...["cover-light", "mark-light", "cover-dark", "mark-dark"],
  ...["label-light", "label-dark"],
].map((name) => `--manhole-${name}`);

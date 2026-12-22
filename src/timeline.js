// When everything happens, as keyframes over one shared length of time. Every part runs for all of
// it, so the whole effect can be sped up, slowed down or turned round by changing the parts alike.

export const TOTAL_MS = 1100;

// When the liquid is on the page, and when it starts to rise in the hole, fills it, sinks and is gone.
const TIMES = {
  dark: { page: [230, 790], rise: 50, full: 255, sink: 660, gone: 900 },
  light: { page: [110, 600], rise: 230, full: 370, sink: 560, gone: 900 },
};
// The cover opens fast, since a thumb hides that on a phone, and closes slowly enough to be seen.
const LIFTED = 40;
const OPEN = 170;
const CLOSING = 810;
const OVER_THE_HOLE = 985;
const SHUT = 1035;
const FACE_CHANGE = [850, 945];
// Without view transitions, solid colour hides the change of page and then clears.
const CLEARS_MS = 100;

const at = (ms) => ms / TOTAL_MS;
const between = ([from, to], share) => at(from + (to - from) * share);
const step = (ms, before, after) => [
  { offset: at(ms - 1), opacity: before },
  { offset: at(ms), opacity: after },
];

/** When solid colour covers the whole page, so the page beneath can change unseen. */
export const coveredAt = (theme) => (theme === "dark" ? TIMES.dark.page[1] : TIMES.light.page[0]);

const flow = (theme, frames) => {
  const shapes = theme === "dark" ? frames : [...frames].reverse();
  return [
    { offset: 0, clipPath: shapes[0] },
    ...shapes.map((clipPath, index) => ({ offset: between(TIMES[theme].page, index / (shapes.length - 1)), clipPath })),
    { offset: 1, clipPath: shapes.at(-1) },
  ];
};
const inOrder = (keyframes) => keyframes.sort((a, b) => a.offset - b.offset);

/** The liquid on the page. It's only there while the hole, which is just as wide, is open. */
export function liquidKeyframes(theme, frames) {
  const [start, end] = TIMES[theme].page;
  const [before, after] = theme === "dark" ? [0, 1] : [1, 0];
  return inOrder([{ offset: 0, opacity: before }, { offset: 1, opacity: after }, ...step(theme === "dark" ? start : end, before, after), ...flow(theme, frames)]);
}

/** The same, as solid colour over the page itself, for browsers without view transitions. */
export function solidKeyframes(theme, frames) {
  const [start, end] = TIMES[theme].page;
  const opacity =
    theme === "dark"
      ? [{ offset: 0, opacity: 0 }, ...step(start, 0, 1), { offset: at(end), opacity: 1 }, { offset: at(end + CLEARS_MS), opacity: 0 }, { offset: 1, opacity: 0 }]
      : [{ offset: 0, opacity: 0 }, { offset: at(start - 5), opacity: 1 }, ...step(end, 1, 0), { offset: 1, opacity: 0 }];
  return inOrder([...opacity, ...flow(theme, frames)]);
}

/** The dark page surfacing through the liquid, or sinking back into it. */
export function surfaceKeyframes(theme) {
  const { page } = TIMES[theme];
  const [first, last] = theme === "dark" ? [[0.35, 0], [0.85, 1]] : [[0.15, 1], [0.65, 0]];
  return [
    { offset: 0, opacity: first[1] },
    ...[first, last].map(([share, opacity]) => ({ offset: between(page, share), opacity })),
    { offset: 1, opacity: last[1] },
  ];
}

/** @param {string} from  where the cover is now: it may already be ajar under the pointer */
export function coverKeyframes(from = "none") {
  const aside = "translate(-22px, 33px) rotate(-52deg)";
  const raised = "0 4px 0 rgb(0 0 0 / 38%)";
  const flat = "0 0 0 rgb(0 0 0 / 38%)";
  return [
    { offset: 0, transform: from, boxShadow: flat, easing: "cubic-bezier(.3, 0, .6, 1)" },
    { offset: at(LIFTED), transform: "translate(-1px, -3px) rotate(-4deg) scale(1.08)", boxShadow: raised, easing: "cubic-bezier(.3, 0, .2, 1)" },
    { offset: at(OPEN), transform: aside },
    { offset: at(CLOSING), transform: aside, easing: "cubic-bezier(.5, 0, .5, 1)" },
    { offset: at(OVER_THE_HOLE), transform: "translate(0px, -3px) rotate(3deg) scale(1.1)", boxShadow: raised, easing: "cubic-bezier(.5, 0, 1, .6)" },
    { offset: at(SHUT), transform: "scale(.95)", boxShadow: flat, easing: "ease-out" },
    { offset: 1, transform: "none", boxShadow: flat },
  ];
}

// The dark face opens over the light one from the middle, or closes; fading would blur the two together.
export function faceKeyframes(theme) {
  const [from, to] = theme === "dark" ? ["circle(0%)", "circle(80%)"] : ["circle(80%)", "circle(0%)"];
  const [start, end] = FACE_CHANGE;
  return [{ offset: 0, clipPath: from }, { offset: at(start), clipPath: from }, { offset: at(end), clipPath: to }, { offset: 1, clipPath: to }];
}

/** The liquid inside the hole: empty, full, and empty again. */
export function levelKeyframes(theme, sinking) {
  const { rise, full, sink, gone } = TIMES[theme];
  const along = (shapes, times) => shapes.map((clipPath, index) => ({ offset: between(times, index / (shapes.length - 1)), clipPath }));
  const empty = sinking.at(-1);
  return [{ offset: 0, clipPath: empty }, ...along([...sinking].reverse(), [rise, full]), ...along(sinking, [sink, gone]), { offset: 1, clipPath: empty }];
}

// The liquid runs over the rim while the hole is full, so it only shows faintly then.
export function rimKeyframes(theme) {
  const { full, sink } = TIMES[theme];
  return [
    { offset: 0, opacity: 1 },
    { offset: at(full - 40), opacity: 1 },
    { offset: at(full + 40), opacity: 0.2 },
    { offset: at(sink), opacity: 0.2 },
    { offset: at(sink + 80), opacity: 1 },
    { offset: 1, opacity: 1 },
  ];
}

export function glintKeyframes(theme) {
  const { full, sink, gone } = TIMES[theme];
  const sunk = (share) => between([sink, gone], share);
  return [
    { offset: 0, opacity: 0, transform: "none" },
    { offset: at(full - 60), opacity: 0, transform: "none" },
    { offset: at(full), opacity: 0.9, transform: "none" },
    { offset: at(sink), opacity: 0.9, transform: "none" },
    { offset: sunk(0.55), opacity: 0.8, transform: "translate(5px, 9px) scale(.5)" },
    { offset: sunk(0.75), opacity: 0, transform: "translate(6px, 12px) scale(.2)" },
    { offset: 1, opacity: 0, transform: "translate(6px, 12px) scale(.2)" },
  ];
}

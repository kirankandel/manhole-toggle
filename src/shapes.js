// The outlines of the liquid. Every frame of a set is an SVG path with the same number of points, so
// the browser can animate from one to the next as a clip-path.

const FLOOD_POINTS = 480;
const FLOOD_FRAMES = 16;
// Past this many half-widths a tendril no longer moves the outline.
const NEGLIGIBLE = 8;

const SINK_POINTS = 140;
const SINK_STEPS = 20;
// The hole is drawn in a 44-unit box and seen from slightly above, so what's deeper sits lower.
export const UNIT = 44;
const CENTRE = UNIT / 2;
const DEPTH = 5;

const clamp = (value) => Math.min(1, Math.max(0, value));

function createTendrils(count, { width, length, delay, bend = [0, 0], scatter = 0.8 }, random) {
  const between = ([from, to]) => from + (to - from) * random();
  return Array.from({ length: count }, (_, index) => ({
    angle: ((index + scatter * random()) / count) * 2 * Math.PI,
    halfWidth: between(width),
    length: between(length),
    delay: between(delay),
    bend: between(bend),
  }));
}

function angleBetween(a, b) {
  const difference = Math.abs(a - b) % (2 * Math.PI);
  return Math.min(difference, 2 * Math.PI - difference);
}

const toPath = (points) => `path("M${points.join("L")}Z")`;

/**
 * The liquid flooding the page: tendrils shoot out of the hole first, then the body follows.
 * @param {{ x: number, y: number, rim: number, width: number, height: number, random?: () => number }} options
 *   the middle and radius of the hole it starts from, and the size of the screen it has to cover
 * @returns {string[]} clip-path values, from the edge of the hole to everything covered
 */
export function floodFrames({ x, y, rim, width, height, random = Math.random }) {
  const reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
  const wobble = random() * 2 * Math.PI;
  // A few long limbs, and many thin strands fraying their edges.
  const tendrils = [
    ...createTendrils(15, { width: [0.05, 0.13], length: [0.2, 0.6], delay: [0, 0.2], bend: [-0.5, 0.5] }, random),
    ...createTendrils(34, { width: [0.014, 0.03], length: [0.06, 0.24], delay: [0.05, 0.45], bend: [-1.2, 1.2] }, random),
  ];
  return Array.from({ length: FLOOD_FRAMES }, (_, index) => toPath(floodOutline({ x, y, rim, reach, tendrils, wobble }, index / (FLOOD_FRAMES - 1))));
}

function floodOutline({ x, y, rim, reach, tendrils, wobble }, progress) {
  const body = reach * 1.12 * progress ** 1.9;
  const growing = tendrils.map((tendril) => ({
    ...tendril,
    grown: 1 - (1 - clamp((progress - tendril.delay) / 0.6)) ** 2,
    // Its angle narrows as it grows, or it would fan out with distance.
    halfWidth: tendril.halfWidth * (1 - 0.6 * progress),
  }));
  return Array.from({ length: FLOOD_POINTS }, (_, index) => {
    const angle = (index / FLOOD_POINTS) * 2 * Math.PI;
    let stretch = 0;
    let lean = 0;
    for (const { angle: middle, halfWidth, length, bend, grown } of growing) {
      const apart = angleBetween(angle, middle);
      if (apart > halfWidth * NEGLIGIBLE) continue;
      // Pointed at the tip and webbed where two meet, the way something sticky pulls apart.
      const pull = length * grown * Math.exp(-Math.sqrt(apart * apart + 0.000016) / halfWidth);
      stretch += pull;
      lean += bend * pull;
    }
    const uneven = 1 + 0.05 * Math.sin(3 * angle + wobble) * (1 - progress);
    const radius = rim + body * uneven + reach * stretch;
    const direction = angle + lean;
    return `${(x + radius * Math.cos(direction)).toFixed(1)} ${(y + radius * Math.sin(direction)).toFixed(1)}`;
  });
}

/**
 * The liquid in the hole as it sinks out of sight. It grips the rim, strands stretch and spring back
 * one by one, and all of it twists as it's pulled down. Reversed, it climbs out.
 * @param {{ bold?: boolean, random?: () => number }} [options]  bold: fewer, thicker strands, for a small switch
 * @returns {string[]} clip-path values for a 44-unit box, from full to gone
 */
export function sinkFrames({ bold = false, random = Math.random } = {}) {
  // A few thick strands hold on longest; the thin ones between them are scattered, not evenly spaced.
  const strands = [
    ...createTendrils(3, { width: bold ? [0.26, 0.42] : [0.2, 0.34], length: [23, 25], delay: [0.6, 0.86] }, random),
    ...createTendrils(bold ? 3 : 7, { width: bold ? [0.12, 0.2] : [0.05, 0.12], length: [15, 25], delay: [0.25, 0.7], scatter: 2 }, random),
  ];
  const wobble = random() * 2 * Math.PI;
  const turn = random() < 0.5 ? -1 : 1;
  return Array.from({ length: SINK_STEPS + 1 }, (_, step) => toPath(sinkOutline({ strands, wobble, turn }, step / SINK_STEPS)));
}

function sinkOutline({ strands, wobble, turn }, progress) {
  const body = 26 * (1 - progress) ** 1.25;
  return Array.from({ length: SINK_POINTS }, (_, index) => {
    const angle = (index / SINK_POINTS) * 2 * Math.PI;
    let radius = body * (1 + 0.09 * Math.sin(3 * angle + wobble + 5 * progress) * Math.sin(Math.PI * progress));
    for (const { angle: middle, halfWidth, length, delay: letsGo } of strands) {
      const hold = 1 - clamp((progress - letsGo) / 0.13) ** 0.7;
      const apart = angleBetween(angle, middle) / (halfWidth * (1 - 0.45 * progress));
      radius = Math.max(radius, body + (length - body) * hold * Math.exp(-(apart ** 0.85)));
    }
    const direction = angle + turn * 1.5 * progress * (1 - Math.min(1, radius / 24));
    return `${(CENTRE + radius * Math.cos(direction)).toFixed(2)} ${(CENTRE + DEPTH * progress + radius * Math.sin(direction)).toFixed(2)}`;
  });
}

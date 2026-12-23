// <manhole-toggle>: the dark mode switch itself. It follows whatever sets the page's mode, remembers
// what's chosen, and hands the show to effect.js.
import { ART, ART_CSS } from "./art.js";
import { startEffect } from "./effect.js";
import { UNIT } from "./shapes.js";
import { TOTAL_MS } from "./timeline.js";

const QUICK_MS = 550;
// Below this, thin strands and fine marks can't be made out.
const SMALL_PX = 60;
const SEEN_KEY = "manhole-toggle.seen";

// Sites that render on a server import this there too, where there's no page and nothing to define.
const root = globalThis.document?.documentElement;
const deviceDark = globalThis.matchMedia?.("(prefers-color-scheme: dark)");
const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

// The switch whose effect is running. The page is shared, so there's only ever one.
let performer = null;
const switches = new Set();
// What was chosen for each attribute when storage couldn't keep it, or wasn't asked to.
const unsaved = new Map();

// Storage can be blocked; the switch still works, it just doesn't remember.
function read(store, key) {
  try {
    return window[store].getItem(key);
  } catch {
    return null;
  }
}
function write(store, key, value) {
  try {
    window[store].setItem(key, value);
    return true;
  } catch (error) {
    console.warn("manhole-toggle: could not remember that.", error);
    return false;
  }
}

const opposite = (theme) => (theme === "dark" ? "light" : "dark");

const CSS = `
  :host { display: inline-block; width: var(--manhole-size, 44px); height: var(--manhole-size, 44px); flex: none; vertical-align: middle; }
  :host([hidden]) { display: none; }
  button { position: relative; display: block; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; border-radius: 50%; background: none; cursor: pointer; -webkit-tap-highlight-color: transparent; }
  button:focus-visible { outline: none; }
  /* Drawn over the art and sized in proportion, since the rim grows with the switch. */
  button:focus-visible::after { content: ""; position: absolute; inset: -4.6%; border-radius: 50%; outline: 3px solid var(--manhole-focus, #2872d4); outline-offset: 3px; pointer-events: none; }
  .cover { transition: transform 260ms cubic-bezier(.2, .8, .3, 1.2); }
  .feelers { transition: scale 200ms ease-in, opacity 0s 200ms; }
  /* Ajar under the pointer, with something feeling its way out. */
  @media (hover: hover) {
    button:hover .cover { transform: translate(-5px, 5px) rotate(-14deg); }
    button:hover .feelers { scale: 1; opacity: 1; transition: scale 420ms 120ms cubic-bezier(.2, .8, .3, 1.3), opacity 0s 120ms; animation: feel 1.5s 540ms ease-in-out infinite alternate; }
  }
  button:focus-visible .cover { transform: translate(-5px, 5px) rotate(-14deg); }
  button:focus-visible .feelers { scale: 1; opacity: 1; }
  @keyframes feel { from { rotate: 0deg; } 40% { rotate: 9deg; } to { rotate: -7deg; } }
  @media (prefers-reduced-motion: reduce) { .cover, .feelers { transition: none !important; animation: none !important; } }
  /* Its copy is performing. */
  :host([performing]) .art { visibility: hidden; }
  ${ART_CSS}
`;

export class ManholeToggle extends (globalThis.HTMLElement ?? class {}) {
  static observedAttributes = ["label", "liquid", "cover", "attribute"];

  #button;
  #art;
  #effect = null;
  // Where the page is heading, which during the effect may not be what it shows yet.
  #theme = "light";
  // What the page was last known to show, to tell the effect's own changes from anyone else's.
  #pageShows = null;
  #resize = new ResizeObserver(() => this.#fit());
  #pageChanges = new MutationObserver(() => this.#follow());

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: "open" });
    shadow.innerHTML = `<button type="button" role="switch"><div class="art" aria-hidden="true">${ART}</div></button>`;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    shadow.adoptedStyleSheets = [sheet];
    this.#button = shadow.firstElementChild;
    this.#art = this.#button.firstElementChild;
    this.#button.addEventListener("click", () => this.toggle());
  }

  /** "light" or "dark". Setting it changes the page at once, without the effect. */
  get theme() {
    return this.#theme;
  }
  set theme(value) {
    const theme = value === "dark" ? "dark" : "light";
    const rival = this.#rival;
    const coming = rival?.#theme === theme;
    const changes = this.#theme !== theme || (rival ? !coming : this.#shownTheme() !== theme);
    if (!coming) rival?.#finishOn(theme);
    this.#choose(theme);
    // An effect already heading there changes the page itself.
    if (!coming) this.#apply(theme);
    if (changes) this.#announce();
  }

  connectedCallback() {
    switches.add(this);
    this.attributeChangedCallback();
    this.#resize.observe(this);
    this.#watchPage();
    deviceDark.addEventListener("change", this.#followDevice);
    addEventListener("storage", this.#followStorage);
    // Moved during its effect: the page is still on its way to what was chosen.
    if (this.#effect) return;
    const theme = this.#pageTheme() ?? this.#saved() ?? this.#deviceTheme();
    this.#show(theme);
    if (this.#pageTheme() !== theme) this.#apply(theme);
    this.#takeEarlyTheme();
  }

  disconnectedCallback() {
    switches.delete(this);
    this.#effect?.finish();
    this.#resize.disconnect();
    this.#pageChanges.disconnect();
    deviceDark.removeEventListener("change", this.#followDevice);
    removeEventListener("storage", this.#followStorage);
  }

  attributeChangedCallback(name, before, after) {
    if (name === "attribute" && before !== after && switches.has(this)) this.#changeAttribute();
    this.#button.setAttribute("aria-label", this.getAttribute("label") ?? "Dark mode");
    this.#art.dataset.liquid = this.getAttribute("liquid") ?? "ink";
    this.#art.dataset.cover = this.getAttribute("cover") ?? "manhole";
  }

  /** Changes the mode with the effect. During the effect, turns it round instead. */
  toggle() {
    if (performer && performer !== this) {
      this.theme = opposite((this.#rival ?? this).#theme);
      return;
    }
    const from = this.#theme;
    this.#choose(opposite(from));
    if (this.#effect) this.#effect.reverse();
    // Safari before 17.4 can't say whether it's visible.
    else if (reducedMotion.matches || document.hidden || this.checkVisibility?.() === false) this.#apply(this.#theme);
    else this.#perform(from);
    this.#announce();
  }

  async #perform(from) {
    performer = this;
    this.#pageShows = from;
    this.#effect = startEffect({ host: this, art: this.#art, from, rate: TOTAL_MS / this.#duration(), apply: (theme) => this.#apply(theme) });
    write("sessionStorage", SEEN_KEY, "1");
    addEventListener("click", this.#clickDuringEffect, true);
    await this.#effect.done;
    removeEventListener("click", this.#clickDuringEffect, true);
    this.#effect = null;
    performer = null;
    this.#show(this.#theme);
    // Turned round, the page may never have changed, which leaves nothing for the others to notice.
    for (const each of switches) each.#follow();
  }

  // The effect sets the page's mode once more as it ends, so it has to be heading for the right one.
  #finishOn(theme) {
    if (theme !== this.#theme) this.#effect.reverse();
    this.#effect.finish();
    this.#headFor(theme);
  }

  // The page's picture covers the page, so clicks land on the root. On the switch, one turns the
  // effect round; anywhere else it ends it, to give the page back.
  #clickDuringEffect = (event) => {
    if (event.target !== root) return;
    const box = this.getBoundingClientRect();
    const away = Math.hypot(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2);
    if (away <= Math.max(box.width / 2, 22)) this.toggle();
    else this.#effect.finish();
  };

  // The whole show once a visit, then a quicker one, unless the page asks for something else.
  #duration() {
    const asked = Number(this.getAttribute("duration"));
    const full = asked > 0 ? asked : TOTAL_MS;
    return read("sessionStorage", SEEN_KEY) && this.getAttribute("repeat") !== "full" ? full * (QUICK_MS / TOTAL_MS) : full;
  }

  // Set before this was defined, it's a plain property that hides the real one.
  #takeEarlyTheme() {
    if (!Object.hasOwn(this, "theme")) return;
    const { theme } = this;
    delete this.theme;
    if (theme === "dark" || theme === "light") this.theme = theme;
  }

  #watchPage() {
    this.#pageChanges.disconnect();
    this.#pageChanges.observe(root, { attributes: true, attributeFilter: [this.#attribute] });
  }

  #changeAttribute() {
    this.#watchPage();
    // It sets the new one as it ends.
    if (this.#effect) return this.#effect.finish();
    // Without the class, a page is only known to be light if another switch is looking after it.
    const shared = [...switches].some((each) => each !== this && each.#attribute === this.#attribute);
    this.#apply((shared ? this.#shownTheme() : this.#pageTheme()) ?? this.#theme);
  }

  #headFor(theme) {
    this.#theme = theme;
    this.#button.setAttribute("aria-checked", String(theme === "dark"));
  }

  #choose(theme) {
    this.#headFor(theme);
    if (this.#storageKey && write("localStorage", this.#storageKey, theme)) unsaved.delete(this.#attribute);
    else unsaved.set(this.#attribute, theme);
  }

  // Comes last, since a listener may choose again.
  #announce() {
    this.dispatchEvent(new CustomEvent("themechange", { bubbles: true, detail: { theme: this.#theme } }));
  }

  #show(theme) {
    this.#headFor(theme);
    this.#art.dataset.theme = theme;
  }

  #apply(theme) {
    if (this.#attribute === "class") root.classList.toggle("dark", theme === "dark");
    else root.setAttribute(this.#attribute, theme);
    this.#pageShows = theme;
    if (!this.#effect) this.#show(theme);
  }

  // Something else changed the page's mode.
  #follow() {
    const theme = this.#shownTheme();
    if (!theme) return;
    // The site has since moved on from it. During an effect, the page just hasn't got there yet.
    if (!this.#rival && theme !== unsaved.get(this.#attribute)) unsaved.delete(this.#attribute);
    if (!this.#effect) this.#show(theme);
    else if (theme !== this.#pageShows && theme !== this.#theme) this.#finishOn(theme);
    this.#pageShows = theme;
  }

  #followDevice = () => {
    if (!this.#saved()) this.#moveTo(this.#deviceTheme());
  };
  #followStorage = (event) => {
    // Without a key, everything was cleared.
    if (!this.#storageKey || event.storageArea === window.sessionStorage || (event.key ?? this.#storageKey) !== this.#storageKey) return;
    unsaved.delete(this.#attribute);
    this.#moveTo(this.#saved() ?? this.#deviceTheme());
  };
  #moveTo(theme) {
    const rival = this.#rival;
    if (rival?.#theme === theme) return;
    rival?.#finishOn(theme);
    this.#show(theme);
    this.#apply(theme);
  }

  // The switch whose effect is changing what this one controls, which may be itself.
  get #rival() {
    return performer?.#attribute === this.#attribute ? performer : null;
  }

  get #attribute() {
    return this.getAttribute("attribute") ?? "data-theme";
  }
  get #storageKey() {
    return this.getAttribute("storage-key") ?? "theme";
  }
  #deviceTheme() {
    return deviceDark.matches ? "dark" : "light";
  }
  #saved() {
    const saved = this.#storageKey && read("localStorage", this.#storageKey);
    return saved === "dark" || saved === "light" ? saved : (unsaved.get(this.#attribute) ?? null);
  }
  #shownTheme() {
    return this.#pageTheme() ?? (this.#attribute === "class" || !root.hasAttribute(this.#attribute) ? "light" : null);
  }
  #pageTheme() {
    // Without the class a page may be light, or not have decided yet.
    if (this.#attribute === "class") return root.classList.contains("dark") ? "dark" : null;
    const theme = root.getAttribute(this.#attribute);
    return theme === "dark" || theme === "light" ? theme : null;
  }

  #fit() {
    this.#art.style.transform = `scale(${this.offsetWidth / UNIT})`;
    this.#art.toggleAttribute("data-small", this.offsetWidth < SMALL_PX);
  }
}

if (globalThis.customElements && !customElements.get("manhole-toggle")) customElements.define("manhole-toggle", ManholeToggle);

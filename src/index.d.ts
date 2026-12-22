export type ManholeTheme = "light" | "dark";

/** `<manhole-toggle>`, defined when this module is imported. */
export declare class ManholeToggle extends HTMLElement {
  /** The page's mode. Setting it changes the page at once, without the effect. */
  theme: ManholeTheme;
  /** Changes the mode with the effect. During the effect, turns it round instead. */
  toggle(): void;
}

declare global {
  interface HTMLElementTagNameMap {
    "manhole-toggle": ManholeToggle;
  }
  interface HTMLElementEventMap {
    themechange: CustomEvent<{ theme: ManholeTheme }>;
  }
}

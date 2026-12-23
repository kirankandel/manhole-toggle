import type { DetailedHTMLProps, HTMLAttributes } from "react";
import type { ManholeToggle } from "./index.js";

export interface ManholeToggleAttributes extends HTMLAttributes<ManholeToggle> {
  liquid?: "ink" | "slime";
  cover?: "manhole" | "vinyl";
  /** What to set on `<html>`: an attribute's name, or `class` for a `dark` class. */
  attribute?: string;
  /** Where the choice is remembered in `localStorage`. Empty: not remembered. */
  "storage-key"?: string;
  /** How long the full effect takes, in milliseconds. */
  duration?: number | string;
  repeat?: "full";
  /** What screen readers call it. */
  label?: string;
}

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "manhole-toggle": DetailedHTMLProps<ManholeToggleAttributes, ManholeToggle>;
    }
  }
}

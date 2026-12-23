# Manhole toggle

A dark mode switch that opens like a manhole. The cover slides off, black liquid climbs out and floods the page, and the dark page surfaces through it. Going back to light, it's all dragged down the hole again.

[![The cover slides off, black liquid floods the page and leaves it dark, then drains back down the hole.](demo/demo.gif)](https://kirankandel.github.io/manhole-toggle/demo/)

[Try it live](https://kirankandel.github.io/manhole-toggle/demo/), or open `demo/index.html`. It's [on npm](https://www.npmjs.com/package/manhole-toggle).

## Use it

```sh
npm install manhole-toggle
```

```js
import "manhole-toggle";
```

Then put `<manhole-toggle></manhole-toggle>` where you want the switch. Without a build step, load it from a CDN instead, or copy `dist/manhole-toggle.js` to your site:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/manhole-toggle@0.1/dist/manhole-toggle.js"></script>

<manhole-toggle></manhole-toggle>
```

It sets `data-theme="dark"` or `"light"` on the `<html>` element. Your own CSS does the rest:

```css
:root { --page: white; --text: black; }
:root[data-theme="dark"] { --page: #1b1c1e; --text: white; }
```

It's one file with no dependencies, and a plain HTML element, so it can go in a React, Vue or Svelte page too.

For React with TypeScript, add the types too, so `<manhole-toggle>` is a known tag:

```ts
import "manhole-toggle";
import type {} from "manhole-toggle/react";
```

To stop a saved dark page flashing light while it loads, put this in the `<head>`, before your styles:

```html
<script>
  {
    let theme;
    try { theme = localStorage.getItem("theme"); } catch { /* Storage is blocked: use the device's setting. */ }
    theme ??= matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
  }
</script>
```

With `attribute="class"`, as for Tailwind, replace the `dataset.theme` line with this:

```js
document.documentElement.classList.toggle("dark", theme === "dark");
```

If you set `storage-key`, use the same key here.

## Options

| Attribute | Default | |
| --- | --- | --- |
| `liquid` | `ink` | `ink` or `slime` |
| `cover` | `manhole` | `manhole` or `vinyl` |
| `attribute` | `data-theme` | What to set on `<html>`. `class` adds and removes a `dark` class, as Tailwind can use. |
| `storage-key` | `theme` | Where the choice is remembered in `localStorage`. Empty: not remembered. |
| `duration` | `1100` | How long the full effect takes, in milliseconds |
| `repeat` | | After the first time in a visit it takes half as long. `full` turns that off. |
| `label` | `Dark mode` | What screen readers call it |

Set these in CSS to change its looks: `--manhole-size` (44px), `--manhole-liquid`, `--manhole-edge`, `--manhole-glint`, `--manhole-rim`, `--manhole-focus`, `--manhole-cover-light`, `--manhole-cover-dark`, `--manhole-mark-light`, `--manhole-mark-dark`, `--manhole-label-light`, `--manhole-label-dark`.

From JavaScript: `toggle()` plays the effect, setting `theme` changes the page at once, and a `themechange` event with `detail.theme` fires when a choice made with the switch, or by setting `theme`, changes it. The switch sets the page's mode itself, so a listener doesn't need to.

## Good to know

- Clicking it again midway turns the effect round. Clicking anywhere else ends it, though what you clicked needs a second click. The exception is browsers without view transitions, where the click goes to your page as usual and the effect carries on.
- With reduced motion, the page just changes.
- It uses view transitions. Browsers without them get a version where solid colour hides the change.
- While it runs, your page's own `view-transition-name`s and CSS transitions are paused.
- If something else on your site changes the mode, the switch follows. Removing the attribute counts as light.
- Until someone chooses, the page follows the device's setting.

## Work on it

Needs [Bun](https://bun.sh).

```sh
bun run build          # dist/ and demo/index.html
bun run test
bun run test:browsers  # Chrome and Firefox, where they're installed on a Mac
```

MIT licence.

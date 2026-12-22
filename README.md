# Manhole toggle

A dark mode switch that opens like a manhole. The cover slides off, black liquid climbs out and floods the page, and the dark page surfaces through it. Going back to light, it's all dragged down the hole again.

Open `demo/index.html` to try it.

## Use it

Copy `dist/manhole-toggle.js` to your site:

```html
<script type="module" src="manhole-toggle.js"></script>

<manhole-toggle></manhole-toggle>
```

It sets `data-theme="dark"` or `"light"` on the `<html>` element. Your own CSS does the rest:

```css
:root { --page: white; --text: black; }
:root[data-theme="dark"] { --page: #1b1c1e; --text: white; }
```

It's one file with no dependencies, and a plain HTML element, so it can go in a React, Vue or Svelte page too.

To stop a saved dark page flashing light while it loads, put this in the `<head>`, before your styles:

```html
<script>
  document.documentElement.dataset.theme =
    localStorage.getItem("theme") ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
</script>
```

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

From JavaScript: `toggle()` plays the effect, setting `theme` changes the page at once, and a `themechange` event with `detail.theme` fires on each choice.

## Good to know

- Clicking it again midway turns the effect round. Clicking anywhere else ends it.
- With reduced motion, the page just changes.
- It uses view transitions. Browsers without them get a version where solid colour hides the change.
- While it runs, your page's own `view-transition-name`s and CSS transitions are paused.
- If something else on your site changes the mode, the switch follows.

## Work on it

Needs [Bun](https://bun.sh).

```sh
bun run build          # dist/ and demo/index.html
bun run test
bun run test:browsers  # Chrome and Firefox, where they're installed on a Mac
```

MIT licence.

// Drives the demo page in Chrome and Firefox over WebDriver BiDi and the DevTools protocol, with a
// real pointer. Run with a folder as the argument to keep pictures of the effect in it.
// Firefox's pictures leave out page transitions, so judge the liquid there by eye.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PICTURES = process.argv[2];
const PAGE = await Bun.file(join(import.meta.dir, "../demo/index.html")).text();
// A site with its own colour fades and its own named part, which mustn't rise above the liquid.
const BUSY = PAGE.replace("</style>", "body, main, .kerb { transition: background-color .4s, color .4s; } .kerb { view-transition-name: their-header; } </style>");
const server = Bun.serve({ port: 0, fetch: (request) => new Response(new URL(request.url).pathname === "/busy" ? BUSY : PAGE, { headers: { "content-type": "text/html" } }) });

interface Page {
  ev: (code: string) => Promise<any>;
  go: (url: string) => Promise<void>;
  click: (x: number, y: number) => Promise<void>;
  move: (x: number, y: number) => Promise<void>;
  picture: () => Promise<string>;
  size: (width: number, height: number) => Promise<void>;
  enter: () => Promise<void>;
  reduceMotion?: (reduce: boolean) => Promise<void>;
  close: () => void;
}

const socket = async (url: string) => {
  const ws = new WebSocket(url);
  await new Promise((done, fail) => ((ws.onopen = done), (ws.onerror = fail)));
  let id = 0;
  const waiting = new Map<number, (message: any) => void>();
  ws.onmessage = (event) => { const message = JSON.parse(event.data as string); waiting.get(message.id)?.(message); };
  return (method: string, params = {}) => new Promise<any>((done, fail) => {
    waiting.set(++id, (message) => (message.error ? fail(new Error(`${method}: ${JSON.stringify(message)}`)) : done(message.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
};
const retry = async <T>(attempt: () => Promise<T>): Promise<T> => { for (let i = 0; ; i++) try { return await attempt(); } catch (error) { if (i > 60) throw error; await Bun.sleep(200); } };

async function chrome(withoutTransitions = false): Promise<Page> {
  const port = withoutTransitions ? 9772 : 9771;
  const proc = Bun.spawn(["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "--headless=new", "--no-first-run", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "mt-"))}`, "about:blank"], { stderr: "ignore", stdout: "ignore" });
  const target = await retry(async () => (await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json()) as any);
  const send = await socket(target.webSocketDebuggerUrl);
  await send("Page.enable");
  if (withoutTransitions) await send("Page.addScriptToEvaluateOnNewDocument", { source: "delete Document.prototype.startViewTransition" });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
  const mouse = (type: string, x: number, y: number) => send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 });
  return {
    ev: async (code) => { const { result, exceptionDetails } = await send("Runtime.evaluate", { expression: code, returnByValue: true, awaitPromise: true }); if (exceptionDetails) throw new Error(exceptionDetails.exception?.description); return result.value; },
    go: async (url) => { await send("Page.navigate", { url }); await Bun.sleep(700); },
    click: async (x, y) => { await mouse("mousePressed", x, y); await mouse("mouseReleased", x, y); },
    move: async (x, y) => { await mouse("mouseMoved", x, y); },
    picture: async () => (await send("Page.captureScreenshot", { format: "png" })).data,
    size: async (width, height) => { await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }); },
    enter: async () => { await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }); },
    reduceMotion: async (reduce) => { await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }, { name: "prefers-reduced-motion", value: reduce ? "reduce" : "no-preference" }] }); },
    close: () => proc.kill(),
  };
}

async function firefox(): Promise<Page> {
  const profile = mkdtempSync(join(tmpdir(), "mt-ff-"));
  await Bun.write(join(profile, "user.js"), `user_pref("layout.css.prefers-color-scheme.content-override", 1);user_pref("browser.shell.checkDefaultBrowser", false);user_pref("datareporting.policy.dataSubmissionEnabled", false);user_pref("app.update.enabled", false);`);
  const proc = Bun.spawn(["/Applications/Firefox.app/Contents/MacOS/firefox", "--headless", "--no-remote", "--profile", profile, "--remote-debugging-port", "9773"], { stderr: "ignore", stdout: "ignore" });
  const send = await retry(() => socket("ws://127.0.0.1:9773/session"));
  await send("session.new", { capabilities: {} });
  // The tab it opens with is one of its own pages, which can't be driven.
  const { context } = await send("browsingContext.create", { type: "tab" });
  const pointer = (actions: any[]) => send("input.performActions", { context, actions: [{ type: "pointer", id: "mouse", actions }] });
  return {
    ev: async (code) => { const { result, exceptionDetails } = await send("script.evaluate", { expression: `Promise.resolve(${code}).then(v => JSON.stringify(v ?? null))`, target: { context }, awaitPromise: true }); if (exceptionDetails) throw new Error(exceptionDetails.text); return JSON.parse(result.value); },
    go: async (url) => { await send("browsingContext.navigate", { context, url, wait: "complete" }); await Bun.sleep(400); },
    click: async (x, y) => { await pointer([{ type: "pointerMove", x, y }, { type: "pointerDown", button: 0 }, { type: "pointerUp", button: 0 }]); },
    move: async (x, y) => { await pointer([{ type: "pointerMove", x, y }]); },
    picture: async () => (await send("browsingContext.captureScreenshot", { context })).data,
    size: async (width, height) => { await send("browsingContext.setViewport", { context, viewport: { width, height } }); },
    enter: async () => { await send("input.performActions", { context, actions: [{ type: "key", id: "keys", actions: [{ type: "keyDown", value: "\uE007" }, { type: "keyUp", value: "\uE007" }] }] }); },
    close: () => proc.kill(),
  };
}

let failed = 0;
async function run(name: string, open: () => Promise<Page>, transitions: boolean) {
  const lines: string[] = [];
  const check = (what: string, ok: boolean, saw: unknown = "") => { if (!ok) failed++; lines.push(`  ${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : ` (${JSON.stringify(saw)})`}`); };
  const page = await open();
  try {
    await page.size(1280, 860);
    await page.go(`http://127.0.0.1:${server.port}/`);
    const state = () => page.ev(`(()=>{const t=document.getElementById("big");return [document.documentElement.dataset.theme,t.theme,t.shadowRoot.querySelector("button").getAttribute("aria-checked"),localStorage.getItem("theme"),document.querySelectorAll("manhole-stage,.manhole-solid").length,document.documentElement.hasAttribute("data-manhole-page")].join(" ")})()`);
    const DARK = "dark dark true dark 0 false", LIGHT = "light light false light 0 false";
    const spot = await page.ev(`(()=>{const r=document.getElementById("big").getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`) as [number, number];
    // Holds every part of the effect at one moment. Parts on the page and in the stage's shadow alike.
    const hold = (ms: number) => page.ev(`(()=>{const stage=document.querySelector("manhole-stage");const all=[...new Set([...document.getAnimations(),...(stage?.shadowRoot.getAnimations()??[])])].filter(a=>a.effect.getTiming().duration===1100);all.forEach(a=>{a.pause();a.currentTime=${ms}});window.held=all;return all.length})()`);
    const release = () => page.ev(`held.forEach(a=>a.play()) ?? 1`);
    const started = () => retry(async () => { if (!(await page.ev(`document.querySelector("manhole-stage")?.shadowRoot.getAnimations().length ?? 0`))) throw new Error("not started"); });

    // However busy the computer is, but an effect that never ends still fails.
    const settled = async () => { for (let i = 0; i < 100; i++) { await Bun.sleep(50); if (!(await page.ev(`!!document.querySelector("manhole-stage")`))) return; } };

    check("uses view transitions here", (await page.ev(`"startViewTransition" in document`)) === transitions);
    await page.click(...spot); await settled();
    check("a click goes dark, remembers it and tidies up", (await state()) === DARK, await state());
    await page.go(`http://127.0.0.1:${server.port}/`);
    check("it's remembered after a reload", (await state()) === DARK, await state());
    await page.click(...spot); await settled();
    check("and back to light", (await state()) === LIGHT, await state());

    await page.click(...spot); await started(); await hold(500); await release(); await page.click(...spot);
    const turned = await state(); await settled();
    check("a second click turns it round, and it ends where it began", turned.includes("light false light") && (await state()) === LIGHT, [turned, await state()]);
    await page.click(...spot); await started(); await hold(900); await release(); await page.click(...spot); await settled();
    check("turning round late works too", (await state()) === LIGHT, await state());
    await page.click(...spot); await started(); await page.click(...spot); await page.click(...spot); await settled();
    check("turning round twice carries on to dark", (await state()) === DARK, await state());
    await page.click(...spot); await started(); await hold(300);
    if (transitions) { await page.click(20, 200); await Bun.sleep(300); check("a click elsewhere ends it at once", (await state()) === LIGHT, await state()); }
    else { await release(); await settled(); }

    await page.ev(`document.getElementById("big").toggle() ?? 1`); await page.ev(`document.getElementById("big").toggle() ?? 1`); await settled();
    check("two calls in a row end where they began", (await state()) === LIGHT, await state());
    await page.ev(`(document.getElementById("big").theme="dark", 1)`);
    check("setting theme changes the page at once", (await state()) === DARK, await state());
    await page.ev(`(document.getElementById("big").theme="light", 1)`);
    await page.click(...spot); await started(); await page.ev(`(document.getElementById("big").theme="light", 1)`); await settled();
    check("setting theme back during the effect wins", (await state()) === LIGHT, await state());
    await page.click(...spot); await started(); await page.ev(`(localStorage.setItem("theme", "light"), dispatchEvent(new StorageEvent("storage", { key: "theme", newValue: "light" })))`); await settled();
    check("so does a choice made in another tab", (await state()) === LIGHT, await state());
    await page.click(...spot); await started(); await page.ev(`(document.getElementById("big").theme="dark", 1)`); await settled();
    check("setting the theme it's already heading for ends there", (await state()) === DARK, await state());
    await page.ev(`(document.documentElement.dataset.theme="light", 1)`); await Bun.sleep(50);
    check("every switch follows when the site changes the mode itself", (await page.ev(`[...document.querySelectorAll("manhole-toggle")].every(t=>t.theme==="light")`)) === true);

    await page.ev(`(()=>{const t=document.createElement("manhole-toggle");t.id="classy";t.setAttribute("attribute","class");t.setAttribute("storage-key","");document.body.append(t);t.theme="dark";return 1})()`);
    const classy = () => page.ev(`document.documentElement.classList.contains("dark") + " " + document.getElementById("classy").theme`);
    const on = await classy(); await page.ev(`(document.documentElement.classList.remove("dark"), 1)`); await Bun.sleep(50);
    check("it can switch a dark class instead, and follows when the site drops it", on === "true dark" && (await classy()) === "false light", [on, await classy()]);
    if (page.reduceMotion) {
      await page.reduceMotion(true);
      const calm = await page.ev(`(()=>{const t=document.getElementById("big");t.theme="light";t.toggle();return document.documentElement.dataset.theme+document.querySelectorAll("manhole-stage").length})()`);
      check("with reduced motion the page just changes", calm === "dark0", calm);
      await page.reduceMotion(false); await page.ev(`(document.getElementById("big").theme="light", 1)`);
    }
    await page.ev(`(document.getElementById("big").shadowRoot.querySelector("button").focus(), 1)`);
    await page.enter(); await settled();
    check("the Enter key works it", (await state()) === DARK, await state());
    await page.ev(`(document.getElementById("big").theme="light", 1)`);

    await page.go(`http://127.0.0.1:${server.port}/busy`);
    await page.click(...spot); await started(); await hold(800);
    check("a site's own transition names and fades are set aside", (await page.ev(`[getComputedStyle(document.querySelector(".kerb")).viewTransitionName ?? "none", getComputedStyle(document.body).transitionDuration].join()`)) === "none,0s", await page.ev(`getComputedStyle(document.querySelector(".kerb")).viewTransitionName`));
    await release(); await settled();
    check("and come back afterwards", (await page.ev(`getComputedStyle(document.body).transitionDuration`)).includes("0.4s"));

    if (PICTURES) {
      const shots: string[] = [];
      for (const [liquid, cover] of [["ink", "manhole"], ["slime", "vinyl"]]) for (const dark of [true, false]) {
        await page.ev(`(()=>{const t=document.getElementById("big");t.theme="${dark ? "light" : "dark"}";t.setAttribute("liquid","${liquid}");t.setAttribute("cover","${cover}");return 1})()`);
        await page.move(5, 5); await Bun.sleep(350); shots.push(await page.picture());
        await page.move(...spot); await Bun.sleep(750); shots.push(await page.picture());
        await page.click(...spot); await started();
        for (const ms of dark ? [120, 170, 300, 480, 780, 930] : [200, 400, 540, 680, 780, 930]) { await hold(ms); await Bun.sleep(120); shots.push(await page.picture()); }
        await page.ev(`held.forEach(a=>a.finish()) ?? 1`); await Bun.sleep(300);
      }
      await page.ev(`(()=>{for(const t of document.querySelectorAll("manhole-toggle")){t.setAttribute("liquid","ink");t.setAttribute("cover","manhole")}document.querySelector("main").scrollIntoView();return 1})()`);
      await Bun.sleep(300); shots.push(await page.picture());
      await page.size(390, 844); await page.ev(`(scrollTo(0,0),1)`); await Bun.sleep(300); shots.push(await page.picture());
      await Bun.write(join(PICTURES, `${name.replaceAll(" ", "-")}.html`), `<style>body{margin:8px;background:#777;display:grid;grid-template-columns:repeat(8,300px);gap:6px}img{width:300px}img:nth-last-child(2){width:900px;grid-column:span 3}img:last-child{width:390px}img:nth-child(2){width:900px;grid-column:span 3}</style>${shots.map((shot) => `<img src="data:image/png;base64,${shot}">`).join("")}`);
    }
  } catch (error) {
    failed++;
    lines.push(`  FAIL stopped: ${error}`);
  } finally {
    page.close();
  }
  console.log([name, ...lines].join("\n"));
}

const limit = setTimeout(() => { console.log("Took too long"); process.exit(1); }, 90_000);
await Promise.all([run("Chrome", () => chrome(), true), run("Chrome without view transitions", () => chrome(true), false), run("Firefox", firefox, true)]);
clearTimeout(limit);
console.log(failed ? `\n${failed} failed` : "\nAll passed");
process.exit(failed ? 1 : 0);

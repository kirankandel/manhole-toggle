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
// A site that sets the mode before the component has loaded.
const EARLY = PAGE.replace('<div class="kerb">', '<script>document.getElementById("big").theme = "dark"</script><div class="kerb">');
const UNREADY = EARLY.replace('.theme = "dark"</script>', ".theme = undefined</script>");
const PAGES: Record<string, string> = { "/busy": BUSY, "/early": EARLY, "/unready": UNREADY };
const server = Bun.serve({ port: 0, fetch: (request) => new Response(PAGES[new URL(request.url).pathname] ?? PAGE, { headers: { "content-type": "text/html" } }) });

interface Page {
  ev: (code: string) => Promise<any>;
  go: (url: string) => Promise<void>;
  click: (x: number, y: number) => Promise<void>;
  move: (x: number, y: number) => Promise<void>;
  picture: () => Promise<string>;
  size: (width: number, height: number) => Promise<void>;
  enter: () => Promise<void>;
  tab: () => Promise<void>;
  reduceMotion?: (reduce: boolean) => Promise<void>;
  deviceDark?: (dark: boolean) => Promise<void>;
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

// Without transitions it also lacks checkVisibility, like Safari before 17.4.
async function chrome(withoutTransitions = false): Promise<Page> {
  const port = withoutTransitions ? 9772 : 9771;
  const proc = Bun.spawn(["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "--headless=new", "--no-first-run", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "mt-"))}`, "about:blank"], { stderr: "ignore", stdout: "ignore" });
  const target = await retry(async () => (await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json()) as any);
  const send = await socket(target.webSocketDebuggerUrl);
  await send("Page.enable");
  if (withoutTransitions) await send("Page.addScriptToEvaluateOnNewDocument", { source: "delete Document.prototype.startViewTransition; delete Element.prototype.checkVisibility" });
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
    tab: async () => { for (const type of ["rawKeyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }); },
    reduceMotion: async (reduce) => { await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }, { name: "prefers-reduced-motion", value: reduce ? "reduce" : "no-preference" }] }); },
    deviceDark: async (dark) => { await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] }); },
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
    tab: async () => { await send("input.performActions", { context, actions: [{ type: "key", id: "keys", actions: [{ type: "keyDown", value: "\uE004" }, { type: "keyUp", value: "\uE004" }] }] }); },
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

    for (const width of [390, 320]) {
      await page.size(width, 844);
      const wide = await page.ev(`document.documentElement.scrollWidth`);
      check(`the demo fits a ${width}px screen`, wide <= width, wide);
    }
    await page.size(1280, 860);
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

    // Goes from light towards dark, runs some code on the way, and says how it ended.
    const midway = async (code: string, ms?: number) => {
      await page.ev(`(document.getElementById("big").theme="light", 1)`); await settled();
      await page.click(...spot); await started();
      if (ms) { await hold(ms); await retry(async () => { if ((await page.ev(`document.documentElement.dataset.theme`)) !== "dark") throw new Error("the page never went dark"); }); }
      await page.ev(`(()=>{const big=document.getElementById("big"),other=[...document.querySelectorAll("manhole-toggle")].find(t=>t!==big);${code};return 1})()`);
      await settled(); await Bun.sleep(50);
      return state();
    };
    const same = async () => page.ev(`new Set([...document.querySelectorAll("manhole-toggle")].map(t=>t.theme)).size === 1`);
    for (const [when, ms] of [["early", undefined], ["late", 850]] as const) {
      const set = await midway(`other.theme="light"`, ms);
      check(`another switch set ${when} in the effect wins`, set === LIGHT && (await same()), set);
      const toggled = await midway(`other.toggle()`, ms);
      check(`another switch toggled ${when} in the effect turns it back`, toggled === LIGHT && (await same()), toggled);
    }
    const outside = await midway(`document.documentElement.dataset.theme="light"`, 850);
    check("the site's own change during the effect wins", outside === "light light false dark 0 false", outside);
    const moved = await midway(`big.parentNode.append(big)`);
    check("moving the switch during the effect keeps it in step", moved === DARK, moved);

    await page.ev(`(()=>{const big=document.getElementById("big");big.theme="light";big.addEventListener("themechange",()=>{big.theme="light"},{once:true});big.toggle();return 1})()`); await settled(); await Bun.sleep(50);
    check("a listener can refuse the change", (await state()) === LIGHT, await state());
    const mirrored = await page.ev(`(async()=>{const big=document.getElementById("big");let events=0;const mirror=(event)=>{if(++events<20)big.theme=event.detail.theme};big.addEventListener("themechange",mirror);big.toggle();await new Promise(r=>setTimeout(r,150));const playing=!!document.querySelector("manhole-stage");big.removeEventListener("themechange",mirror);return [events,playing].join()})()`); await settled();
    check("a listener that sets the same theme neither loops nor cuts the effect short", mirrored === "1,true" && (await state()) === DARK, [mirrored, await state()]);

    const copied = await page.ev(`(async()=>{const big=document.getElementById("big");big.theme="light";const copy=(event)=>{document.documentElement.dataset.theme=event.detail.theme};big.addEventListener("themechange",copy);big.toggle();await new Promise(r=>setTimeout(r,150));const playing=!!document.querySelector("manhole-stage");big.removeEventListener("themechange",copy);return playing})()`); await settled();
    check("a listener that sets the page's attribute doesn't cut the effect short", copied && (await state()) === DARK, [copied, await state()]);
    await page.ev(`(document.getElementById("big").theme="light", 1)`); await Bun.sleep(50);
    const last = await page.ev(`(()=>{const [a,b]=document.querySelectorAll("manhole-toggle");let heard;const hear=(event)=>{heard=event.detail.theme};document.addEventListener("themechange",hear);a.theme="dark";b.theme="light";document.removeEventListener("themechange",hear);return heard})()`);
    check("the last event names the mode the page is in", last === "light" && (await state()) === LIGHT, [last, await state()]);
    // Switches of their own, that set something else on the page.
    const extra = (attribute: string, count: number) => `const [x,y]=Array.from({length:${count}},()=>{const t=document.createElement("manhole-toggle");t.className="extra";t.setAttribute("attribute","${attribute}");t.setAttribute("storage-key","");document.body.append(t);return t});`;
    const dropExtra = () => page.ev(`(document.querySelectorAll(".extra").forEach(t=>t.remove()), 1)`);
    await page.ev(`(()=>{const big=document.getElementById("big");big.theme="light";${extra("data-mode", 1)}big.toggle();x.theme="dark";return 1})()`); await settled();
    const mode = await page.ev(`document.documentElement.dataset.mode`); await dropExtra();
    check("a switch with its own attribute sets it during another's effect", mode === "dark", mode);
    for (const [what, code] of [["set", `x.theme="dark";x.theme="light"`], ["toggled", `x.theme="dark";x.toggle()`]] as const) {
      await page.ev(`(()=>{const big=document.getElementById("big");big.theme="light";document.documentElement.dataset.mode="light";${extra("data-mode", 1)}big.toggle();${code};return 1})()`); await settled();
      const apart = await page.ev(`document.documentElement.dataset.mode+" "+document.querySelector(".extra").theme`); await dropExtra();
      check(`a switch with its own attribute, ${what}, leaves another's effect alone`, apart === "light light" && (await state()) === DARK, [apart, await state()]);
    }
    await page.ev(`(document.documentElement.classList.remove("dark"), 1)`);
    await page.ev(`(()=>{${extra("class", 2)}x.theme="light";x.toggle();y.theme="dark";x.toggle();return 1})()`); await settled(); await Bun.sleep(50);
    const pair = await page.ev(`[...document.querySelectorAll(".extra")].map(t=>t.theme).join()+" "+document.documentElement.classList.contains("dark")`); await dropExtra();
    check("every switch is in step after another's effect is turned round", pair === "light,light false", pair);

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
    await page.ev(`(document.querySelector("header a:last-of-type").focus(), 1)`); await page.tab();
    const ring = await page.ev(`(()=>{const button=document.getElementById("big").shadowRoot.querySelector("button");const ring=getComputedStyle(button,"::after");return {style:ring.outlineStyle,clear:-parseFloat(ring.top)+parseFloat(ring.outlineOffset)-button.offsetWidth*2/44}})()`);
    check("the focus ring clears the rim on a large switch", ring.style === "solid" && ring.clear >= 2, ring);
    await page.ev(`(document.getElementById("big").theme="light", 1)`);

    await page.ev(`(document.getElementById("big").theme="dark", 1)`); await Bun.sleep(50);
    await page.ev(`(document.documentElement.removeAttribute("data-theme"), 1)`); await Bun.sleep(50);
    check("it follows when the site drops the attribute", (await page.ev(`document.getElementById("big").theme`)) === "light");
    await page.ev(`(()=>{document.getElementById("big").theme="dark";localStorage.clear();dispatchEvent(new StorageEvent("storage",{key:null,storageArea:localStorage}));return 1})()`); await Bun.sleep(50);
    check("with storage cleared in another tab, it goes back to the device's mode", (await state()) === "light light false  0 false", await state());
    await page.ev(`(document.adoptedStyleSheets=[], document.getElementById("big").toggle(), 1)`); await started();
    const placed = await page.ev(`getComputedStyle(document.querySelector("manhole-stage")).position`); await settled();
    check("the effect survives a site replacing its stylesheets", placed === "fixed", placed);
    await page.ev(`(()=>{document.documentElement.classList.remove("dark");document.getElementById("big").theme="light";${extra("data-mode", 1)}x.setAttribute("attribute","class");document.documentElement.classList.add("dark");return 1})()`); await Bun.sleep(50);
    const rewired = await page.ev(`document.querySelector(".extra").theme`); await dropExtra(); await page.ev(`(document.documentElement.classList.remove("dark"), 1)`);
    check("it follows the new attribute when that's changed later", rewired === "dark", rewired);
    await page.ev(`(()=>{${extra("class", 1)}x.theme="dark";return 1})()`); await Bun.sleep(50);
    await page.ev(`(document.documentElement.classList.remove("dark"), 1)`); await Bun.sleep(50);
    await page.ev(`(()=>{const x=document.querySelector(".extra");x.parentNode.append(x);return 1})()`); await Bun.sleep(50);
    const returned = await page.ev(`document.querySelector(".extra").theme+" "+document.documentElement.classList.contains("dark")`); await dropExtra();
    check("a choice that wasn't saved doesn't come back after the site changes the mode", returned === "light false", returned);
    await page.ev(`(()=>{const big=document.getElementById("big"),tell=()=>dispatchEvent(new StorageEvent("storage",{key:"theme",storageArea:localStorage}));localStorage.clear();const {setItem}=Storage.prototype;Storage.prototype.setItem=()=>{throw new Error("full")};big.theme="dark";Storage.prototype.setItem=setItem;localStorage.setItem("theme","light");tell();localStorage.clear();tell();return 1})()`); await Bun.sleep(50);
    check("nor after another tab's choice", (await state()) === "light light false  0 false", await state());
    await page.ev(`(document.getElementById("big").theme="light", 1)`);
    if (!transitions) {
      await page.click(...spot); await started(); await hold(300); await page.size(1400, 900); await Bun.sleep(200);
      check("resizing the window ends the effect", (await state()) === DARK, await state());
      await page.size(1280, 860);
    }
    if (page.deviceDark) {
      const fresh = async () => { await page.deviceDark!(false); await page.ev(`(localStorage.clear(), 1)`); await page.go(`http://127.0.0.1:${server.port}/`); };
      const shown = () => page.ev(`document.documentElement.dataset.theme`);
      await fresh(); await page.deviceDark(true); await Bun.sleep(100);
      check("it follows the device until someone chooses", (await shown()) === "dark", await shown());
      await fresh(); await page.ev(`(()=>{for(const t of document.querySelectorAll("manhole-toggle"))t.setAttribute("storage-key","");document.getElementById("big").theme="light";return 1})()`);
      await page.deviceDark(true); await Bun.sleep(100);
      check("but not after a choice, even one that isn't remembered", (await shown()) === "light", await shown());
      await fresh(); await page.ev(`(document.getElementById("big").theme="light", localStorage.clear(), 1)`); await page.deviceDark(true); await Bun.sleep(100);
      check("it follows the device again once the site forgets the choice", (await shown()) === "dark", await shown());
      await page.go(`http://127.0.0.1:${server.port}/`); await page.ev(`(document.getElementById("big").theme="dark", 1)`); await page.deviceDark(false);
      await page.ev(`(document.documentElement.removeAttribute("data-theme"), 1)`); await page.go(`http://127.0.0.1:${server.port}/`);
      await page.ev(`(()=>{${extra("data-theme", 1)}return 1})()`); await Bun.sleep(50);
      check("a switch that doesn't remember leaves another's saved choice alone", (await shown()) === "dark", await shown());
      await fresh(); await page.deviceDark(true); await Bun.sleep(100);
      await page.ev(`(document.querySelector("manhole-toggle").remove(), 1)`); await page.deviceDark(false); await Bun.sleep(100);
      check("the other switches still follow the device once the first is gone", (await shown()) === "light", await shown());
      await fresh(); await page.ev(`(()=>{document.documentElement.setAttribute("data-given","light");${extra("data-own", 1)}x.parentNode.append(x);const given=x.cloneNode();given.setAttribute("attribute","data-given");document.body.append(given);return 1})()`);
      await page.deviceDark(true); await Bun.sleep(100);
      const followed = await page.ev(`document.documentElement.dataset.own+" "+document.documentElement.dataset.given`);
      check("without remembering, it follows after being moved, or when the page began with the device's mode", followed === "dark dark", followed);
      await fresh(); await page.ev(`(()=>{${extra("class", 2)}x.theme="light";y.setAttribute("attribute","data-mode");y.theme="dark";y.setAttribute("attribute","class");return 1})()`); await Bun.sleep(50);
      const joined = await page.ev(`document.documentElement.classList.contains("dark")`); await page.deviceDark(true); await Bun.sleep(100);
      const kept = await page.ev(`document.documentElement.classList.contains("dark")`);
      check("a switch moved to another attribute respects what was chosen there", !joined && !kept, [joined, kept]);
      await fresh();
    }
    await page.ev(`(localStorage.clear(), 1)`); await page.go(`http://127.0.0.1:${server.port}/early`);
    const early = await state(); await page.ev(`(document.getElementById("big").theme="light", 1)`);
    check("a theme set before it loads counts, and can be set again", early === DARK && (await state()) === LIGHT, [early, await state()]);

    await page.ev(`(document.getElementById("big").theme="dark", 1)`); await page.go(`http://127.0.0.1:${server.port}/unready`);
    check("a theme that isn't ready before it loads leaves the saved one alone", (await state()) === DARK, await state());
    await page.ev(`(()=>{const all=[...document.querySelectorAll("manhole-toggle")].map(t=>[t,t.parentNode]);all.forEach(([t])=>t.remove());document.documentElement.removeAttribute("data-theme");all.forEach(([t,parent])=>parent.append(t));return 1})()`); await Bun.sleep(50);
    check("a saved choice survives the site rebuilding the page", (await state()) === DARK, await state());

    await page.go(`http://127.0.0.1:${server.port}/busy`);
    await page.click(...spot); await started(); await hold(800);
    check("a site's own transition names and fades are set aside", (await page.ev(`[getComputedStyle(document.querySelector(".kerb")).viewTransitionName ?? "none", getComputedStyle(document.body).transitionDuration].join()`)) === "none,0s", await page.ev(`getComputedStyle(document.querySelector(".kerb")).viewTransitionName`));
    await release(); await settled();
    check("and come back afterwards", (await page.ev(`getComputedStyle(document.body).transitionDuration`)).includes("0.4s"));

    await page.ev(`(document.getElementById("big").theme="light", 1)`); await Bun.sleep(500);
    await page.click(...spot); await started(); await hold(850); await Bun.sleep(100); await release(); await page.click(...spot);
    const fading = await page.ev(`(async()=>{const frame=()=>new Promise(requestAnimationFrame);while(document.querySelector("manhole-stage"))await frame();await frame();return document.getAnimations().filter(a=>a.transitionProperty).length})()`);
    check("turned round, it doesn't leave the site's colours fading", fading === 0, fading);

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

// Bundles the component into one file, and into the demo page so that opens on its own.
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const result = await Bun.build({ entrypoints: [join(ROOT, "src/index.js")], minify: true, format: "esm" });
if (!result.success) throw new AggregateError(result.logs, "The build failed");
const code = await result.outputs[0]!.text();
await Bun.write(join(ROOT, "dist/manhole-toggle.js"), code);

const page = await Bun.file(join(ROOT, "demo/source.html")).text();
const MARK = "/* COMPONENT */";
if (!page.includes(MARK)) throw new Error(`demo/source.html has lost its ${MARK} line`);
await Bun.write(join(ROOT, "demo/index.html"), page.replace(MARK, () => code.replaceAll("</script", "<\\/script")));
console.log(`dist/manhole-toggle.js: ${(code.length / 1024).toFixed(1)} KB, ${(Bun.gzipSync(code).length / 1024).toFixed(1)} KB compressed`);

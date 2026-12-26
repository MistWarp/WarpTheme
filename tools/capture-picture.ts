/* Measures the still editor for the pictures links show. Run it again after
   tools/capture-editor.mjs:

     bun add --no-save playwright && bun tools/capture-picture.ts

   Every pixel of the still is a fixed mix of the look's colours, so it's
   measured once here, one colour at a time, and src/pictures.osl works out the
   picture of any look from that without a browser. It writes:

     shared/picture.png    which mix each pixel has: red * 256 + green
     shared/picture.json   the mixes. Each is what never changes, in light and
                           then dark looks, then pairs of a colour and how much
                           of it, all out of 255
     web/public/link.png   the picture for pages that aren't about one theme:
                           the still in three themes, side by side */

import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";
import { editorVariables } from "../web/src/lib/editor-variables";
import { newLook, shades } from "../web/src/lib/look";

const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)("playwright");
const file = (path: string) => new URL(`../${path}`, import.meta.url);
const width = 1200;
const height = 630;
const zoom = width / 1280;

const light = editorVariables(newLook());
const dark = editorVariables({ ...newLook(), base: "dark" });
/* These follow only whether the look is dark. */
const fixed = ["shadow", "status-warning"];
const colours = Object.keys(light).filter((name) => /^#[0-9a-f]{6,8}$/.test(light[name]) && !fixed.includes(name));

const browser = await chromium.launch({ args: ["--disable-lcd-text", "--force-color-profile=srgb"] });
const page = await browser.newPage({ viewport: { width: 1280, height: Math.round(height / zoom) }, deviceScaleFactor: zoom });
await page.setContent(`<!doctype html><style>
  body { margin: 0; overflow: hidden; }
  ${readFileSync(file("web/src/editor/editor.css"), "utf8")}
  *, ::before, ::after { box-sizing: border-box; animation: none !important; transition: none !important; }
  .editor-body { width: 1280px; height: 800px; overflow: hidden; position: relative; color: var(--text-primary); background: var(--ui-primary); color-scheme: var(--scheme); }
  input { appearance: textfield; }
</style><div class="editor-body">${readFileSync(file("web/src/editor/editor.html"), "utf8")}</div>`);
await page.evaluate(() => document.fonts.ready);

const wear = (variables: Record<string, string>) =>
  page.evaluate((all: Record<string, string>) => {
    for (const [name, value] of Object.entries(all)) document.documentElement.style.setProperty(`--${name}`, value);
  }, variables);

/* The still with every colour black but one, which is white. */
async function shot(usual: Record<string, string>, white = ""): Promise<Uint8Array> {
  await wear(
    Object.fromEntries(Object.entries(usual).map(([name, value]) => [name, colours.includes(name) ? (name === white ? "#ffffff" : "#000000") + value.slice(7) : value])),
  );
  const png = (await page.screenshot()).toString("base64");
  const pixels: string = await page.evaluate(async (data: string) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    return new Promise<string>((done) => {
      const reader = new FileReader();
      reader.onload = () => done((reader.result as string).split(",")[1]);
      reader.readAsDataURL(new Blob([context.getImageData(0, 0, bitmap.width, bitmap.height).data]));
    });
  }, png);
  return Buffer.from(pixels, "base64");
}

const never = [await shot(light), await shot(dark)];
if (never[0].length !== width * height * 4) throw new Error(`the still came out ${never[0].length / 4} pixels large`);
const mixes: string[] = Array.from({ length: width * height }, (_, pixel) => never.map((image) => image.subarray(pixel * 4, pixel * 4 + 3).join()).join());
const used: string[] = [];
for (const name of colours) {
  const image = await shot(light, name);
  let seen = false;
  for (let pixel = 0; pixel < width * height; pixel++) {
    const share = Math.max(...[0, 1, 2].map((channel) => image[pixel * 4 + channel] - never[0][pixel * 4 + channel]));
    if (share <= 0) continue;
    mixes[pixel] += `,${used.length},${share}`;
    seen = true;
  }
  if (seen) used.push(name);
}

const known = new Map<string, number>();
const rows = Buffer.alloc((width * 3 + 1) * height);
mixes.forEach((mix, pixel) => {
  if (!known.has(mix)) known.set(mix, known.size);
  const index = known.get(mix)!;
  const at = Math.floor(pixel / width) * (width * 3 + 1) + 1 + (pixel % width) * 3;
  rows[at] = index >> 8;
  rows[at + 1] = index & 255;
});
if (known.size > 65536) throw new Error(`${known.size} mixes don't fit in two bytes`);

const chunk = (kind: string, body: Uint8Array) => {
  const named = Buffer.concat([Buffer.from(kind), body]);
  const ends = Buffer.alloc(8);
  ends.writeUInt32BE(body.length, 0);
  ends.writeUInt32BE(crc32(named), 4);
  return Buffer.concat([ends.subarray(0, 4), named, ends.subarray(4)]);
};
const header = Buffer.alloc(13);
header.writeUInt32BE(width, 0);
header.writeUInt32BE(height, 4);
header.set([8, 2], 8);
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", header),
  chunk("IDAT", deflateSync(rows, { level: 9 })),
  chunk("IEND", new Uint8Array()),
]);
const bar = await page.locator('[class*="menu-bar_menu-bar_"]').first().boundingBox();
writeFileSync(file("shared/picture.png"), png);
writeFileSync(
  file("shared/picture.json"),
  `{"menuBar":${JSON.stringify([bar!.width * zoom, bar!.height * zoom])},"colours":${JSON.stringify(used)},"mixes":[${[...known.keys()].map((mix) => `[${mix}]`).join(",")}]}\n`,
);

const gradient = (direction: number, from: string, to: string) => ({ direction, stops: [{ color: from, position: 0 }, { color: to, position: 100 }] });
const themes = [
  { ...newLook(), accent: shades("#b660be"), gradient: gradient(90, "#8f5bd8", "#d65fae") },
  { ...newLook(), accent: shades("#2f9e8f"), gradient: gradient(90, "#1f8a70", "#2fb5a0"), ui: { page: "#0c1f22", panel: "#12292d", text: "#e6f5f2", workspace: "#0e2226" } },
  { ...newLook(), base: "midnight" as const, accent: shades("#ff7a3d"), gradient: gradient(90, "#ff5b4a", "#ffab3d") },
];
const slices: string[] = [];
for (const look of themes) {
  await wear(editorVariables(look));
  slices.push((await page.screenshot()).toString("base64"));
}
const cover = await browser.newPage({ viewport: { width, height } });
/* Slanted cuts at about one and two thirds, with a thin white line in each. */
await cover.setContent(`<!doctype html><style>
  body { margin: 0; background: #fff; }
  img { position: absolute; inset: 0; width: ${width}px; height: ${height}px; }
  img:nth-child(1) { clip-path: polygon(0 0, 487px 0, 347px 100%, 0 100%); }
  img:nth-child(2) { clip-path: polygon(493px 0, 877px 0, 737px 100%, 353px 100%); }
  img:nth-child(3) { clip-path: polygon(883px 0, 100% 0, 100% 100%, 743px 100%); }
</style>${slices.map((data) => `<img src="data:image/png;base64,${data}">`).join("")}`);
await cover.screenshot({ path: file("web/public/link.png").pathname });
console.log(`${known.size} mixes of ${used.length} colours, ${Math.round(png.length / 1024)} KB`);
await browser.close();

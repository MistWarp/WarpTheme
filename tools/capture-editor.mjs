/* Takes the real MistWarp editor as still HTML and CSS, for theme previews.
   Run it again when the editor's look changes:

     bun add --no-save playwright && node tools/capture-editor.mjs [address]

   It writes the markup and the rules that markup uses to web/src/editor/.
   Every colour a theme changes is a variable there, and
   web/src/lib/editor-variables.ts works them out for a look. */

import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(process.env.PLAYWRIGHT ?? import.meta.url);
const { chromium } = require("playwright");
const address = process.argv[2] ?? "https://editor.mistwarp.org/";
const out = join(dirname(fileURLToPath(import.meta.url)), "../web/src/editor");
mkdirSync(out, { recursive: true });

/* A script that shows most kinds of block. */
const withScript = (sprite) => {
  const blocks = {};
  const chain = (parent, ids) => ids.forEach((id, i) => {
    blocks[id].parent = i ? ids[i - 1] : parent;
    blocks[id].next = ids[i + 1] ?? null;
  });
  const add = (id, opcode, inputs = {}, fields = {}, extra = {}) => {
    blocks[id] = { opcode, inputs, fields, shadow: false, topLevel: false, next: null, parent: null, ...extra };
  };
  add("hat", "event_whenflagclicked", {}, {}, { topLevel: true, x: 40, y: 40 });
  add("set", "data_setvariableto", { VALUE: [1, [10, "0"]] }, { VARIABLE: ["score", "v1"] });
  add("loop", "control_forever", { SUBSTACK: [2, "move"] });
  add("move", "motion_movesteps", { STEPS: [3, [12, "speed", "v2"], [4, "10"]] });
  add("if", "control_if", { CONDITION: [2, "touch"], SUBSTACK: [2, "say"] });
  add("touch", "sensing_mousedown");
  add("say", "looks_say", { MESSAGE: [3, "random", [10, "Hello!"]] });
  add("random", "operator_random", { FROM: [1, [4, "1"]], TO: [1, [4, "10"]] });
  add("play", "sound_changevolumeby", { VOLUME: [1, [4, "-10"]] });
  chain(null, ["hat", "set", "loop"]);
  chain("loop", ["move", "if"]);
  chain("if", ["say", "play"]);
  blocks.touch.parent = "if";
  blocks.random.parent = "say";
  return { ...sprite, x: 0, size: 100, blocks, comments: {} };
};

/* Scratch's own block colours, each as [fill, field, edge]. */
const SHADES = {};
for (const [name, colours] of Object.entries({
  motion: ["#4c97ff", "#4280d7", "#3373cc"],
  looks: ["#9966ff", "#855cd6", "#774dcb"],
  sounds: ["#cf63cf", "#c94fc9", "#bd42bd"],
  event: ["#ffbf00", "#e6ac00", "#cc9900"],
  control: ["#ffab19", "#ec9c13", "#cf8b17"],
  sensing: ["#5cb1d6", "#47a8d1", "#2e8eb8"],
  operators: ["#59c059", "#46b946", "#389438"],
  data: ["#ff8c1a", "#ff8000", "#db6e00"],
  more: ["#ff6680", "#ff4d6a", "#ff3355"],
})) ["", "-field", "-edge"].forEach((part, i) => (SHADES[colours[i]] = name + part));

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light" });
await context.addInitScript(() => localStorage.setItem("tw:theme", JSON.stringify({ gui: "light", accent: "red" })));
const page = await context.newPage();
await page.goto(address, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".blocklyFlyout .blocklyDraggable path", { timeout: 40000 });
await page.waitForTimeout(2500);

await page.evaluate(async (source) => {
  const vm = window.vm;
  const saved = JSON.parse(vm.toJSON());
  const stage = saved.targets.find((target) => target.isStage);
  const sprite = saved.targets.find((target) => !target.isStage);
  stage.variables = { v1: ["score", 0], v2: ["speed", 10] };
  await vm.loadProject({ ...saved, targets: [stage, new Function(`return ${source}`)()(sprite)] });
}, withScript.toString());
await page.waitForTimeout(3000);
if (process.env.LOOK) await page.screenshot({ path: process.env.LOOK });

let { html, css } = await page.evaluate(
  async ({ shades }) => {
    const width = innerWidth;
    const height = innerHeight;
    const stagePicture = await new Promise((done) => window.vm.runtime.renderer.requestSnapshot(done));
    const source = document.querySelector("#app") ?? document.body;
    const copy = source.cloneNode(true);

    /* What nobody would see goes: hidden, off the page, or scrolled away. */
    const originals = [source, ...source.querySelectorAll("*")];
    const copies = [copy, ...copy.querySelectorAll("*")];
    const gone = new Set();
    originals.forEach((element, i) => {
      if (i === 0 || element.closest("defs")) return;
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const clip = element.closest(".blocklyFlyout, .blocklyWorkspace")?.getBoundingClientRect();
      const out = box.width + box.height > 0 && (box.right <= 0 || box.bottom <= 0 || box.left >= width || box.top >= height || (clip && box.top > clip.bottom));
      const empty = box.width === 0 && box.height === 0 && !element.children.length && !["LINE", "PATH"].includes(element.tagName.toUpperCase());
      if (style.display === "none" || style.visibility === "hidden" || out || empty || /^(SCRIPT|STYLE|IFRAME|NOSCRIPT|AUDIO|VIDEO|LINK)$/i.test(element.tagName)) gone.add(copies[i]);
    });

    const images = new Map();
    for (const [i, element] of originals.entries()) {
      const twin = copies[i];
      if (gone.has(twin)) continue;
      if (element.tagName === "INPUT") twin.setAttribute("value", element.value);
      if (element.tagName === "CANVAS") {
        const box = element.getBoundingClientRect();
        const picture = document.createElement("img");
        picture.className = element.className;
        picture.setAttribute("style", `width:${box.width}px;height:${box.height}px`);
        picture.src = box.width > 200 ? stagePicture : element.toDataURL();
        twin.replaceWith(picture);
      }
      const address = element.tagName === "IMG" ? element.src : element.tagName === "image" ? element.href.baseVal : "";
      if (address && !address.startsWith("data:")) {
        if (!images.has(address)) {
          const blob = await fetch(address).then((response) => response.blob());
          images.set(address, await new Promise((done) => {
            const reader = new FileReader();
            reader.onload = () => done(reader.result);
            reader.readAsDataURL(blob);
          }));
        }
        if (element.tagName === "IMG") twin.setAttribute("src", images.get(address));
        else {
          twin.removeAttribute("xlink:href");
          twin.setAttribute("href", images.get(address));
        }
      }
    }
    gone.forEach((element) => element.remove());

    /* Icons drawn in the accent colour go in as markup, so they can follow it.
       Unpressed ones are grey, as in the editor. */
    for (const picture of copy.querySelectorAll('img[src^="data:image/svg"]')) {
      const [head, body] = picture.getAttribute("src").split(/,(.*)/s);
      const drawing = head.includes("base64") ? atob(body) : decodeURIComponent(body);
      if (!drawing.includes("#ff4c4c")) continue;
      const icon = new DOMParser().parseFromString(drawing.replaceAll("#ff4c4c", "var(--looks-secondary)"), "image/svg+xml").documentElement;
      icon.querySelectorAll("title, desc").forEach((element) => element.remove());
      icon.setAttribute("class", `${picture.className} drawn`);
      picture.replaceWith(document.importNode(icon, true));
    }

    /* Block colours become variables: --block-motion, its edge and its field. */
    const names = new Map(Object.entries(shades));
    const hex = (value) => {
      const parts = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(value);
      return (parts ? `#${parts.slice(1).map((part) => Number(part).toString(16).padStart(2, "0")).join("")}` : value).toLowerCase();
    };
    for (const element of copy.querySelectorAll("*")) {
      const inBlocks = element.closest("svg.blocklySvg, svg.blocklyFlyout, .blocklyToolboxDiv, .scratchCategoryMenu, .scratchCategoryItemBubble");
      for (const attribute of [...element.attributes]) {
        const { name, value } = attribute;
        if (/^(on|data-|aria-(?!checked|selected|pressed)|jsaction)/.test(name) || ["id", "title", "tabindex", "role", "for", "name", "draggable", "contenteditable", "href"].includes(name) && !(name === "href" && element.tagName === "image") && !(name === "id" && element.closest("defs"))) {
          element.removeAttribute(name);
        } else if (inBlocks && (name === "fill" || name === "stroke") && names.has(hex(value))) {
          element.setAttribute(name, `var(--block-${names.get(hex(value))})`);
        }
      }
      if (inBlocks && element.style) {
        for (const property of ["background-color", "border-color", "fill", "stroke"]) {
          const known = names.get(hex(element.style.getPropertyValue(property)));
          if (known) element.style.setProperty(property, `var(--block-${known})`);
        }
      }
      if (element.tagName === "INPUT" || element.tagName === "BUTTON" || element.tagName === "TEXTAREA") element.setAttribute("tabindex", "-1");
    }

    /* Only the rules this markup uses. */
    const holder = document.createElement("div");
    holder.append(copy);
    document.body.append(holder);
    const kept = [];
    const used = (selector) =>
      selector.split(/,(?![^(]*\))/).filter((part) => {
        const plain = part.replace(/::?(before|after|placeholder|-[a-z-]+|hover|focus-visible|focus-within|focus|active|disabled)(\([^)]*\))?/g, "").trim();
        if (/:(hover|focus|active|disabled)/.test(part)) return false;
        if (/^(:root|html|body|\*)$/.test(plain)) return plain === "*";
        try {
          return holder.querySelector(plain || "*") !== null;
        } catch {
          return false;
        }
      });
    const walk = (rules) => {
      for (const rule of rules) {
        if (rule instanceof CSSStyleRule) {
          const selectors = used(rule.selectorText);
          if (selectors.length > 0 && rule.style.length > 0) kept.push(`${selectors.join(",")}{${rule.style.cssText}}`);
        } else if (rule instanceof CSSMediaRule ? matchMedia(rule.conditionText).matches : rule.cssRules && !(rule instanceof CSSKeyframesRule)) walk(rule.cssRules);
      }
    };
    for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) {
      try {
        walk(sheet.cssRules);
      } catch {
        /* A sheet from another site can't be read, and none of ours is. */
      }
    }
    const body = getComputedStyle(document.body);
    return { html: copy.outerHTML, css: [`.editor-body{font-family:${body.fontFamily};font-size:${body.fontSize};line-height:${body.lineHeight}}`, ...new Set(kept)].join("\n") };
  },
  { shades: SHADES },
);

/* Colours the code area sets itself, named so a theme can change them. */
const named = (selector, property, value) => {
  const at = css.indexOf(`${selector}{`);
  const end = css.indexOf("}", at);
  const rule = css.slice(at, end);
  const changed = rule.replace(new RegExp(`([{ ])${property}: [^;]+;`), `$1${property}: ${value};`);
  if (at < 0 || changed === rule) throw new Error(`${selector} no longer sets ${property}`);
  css = css.slice(0, at) + changed + css.slice(end);
};
named(".blocklySvg", "background-color", "var(--workspace)");
named(".blocklyZoom > image", "filter", "var(--zoom-filter)");
named(".blocklyText", "fill", "var(--block-text)");
named(".blocklyEditableText > text", "fill", "var(--block-input-text)");
named(".blocklyDropdownText", "fill", "var(--block-text) !important");
named(".blocklyFlyoutLabelText", "fill", "var(--toolbox-text)");
named(".blocklyFlyoutBackground", "fill", "var(--flyout)");
named(".blocklyScrollbarHandle", "fill", "var(--scrollbar)");
named(".blocklyToolboxDiv", "background-color", "var(--toolbox)");
named(".blocklyToolboxDiv", "color", "var(--toolbox-text)");
named(".scratchCategoryMenu", "background", "var(--toolbox)");
named(".scratchCategoryMenu", "color", "var(--toolbox-text)");
named(".scratchCategoryMenuItem.categorySelected", "background", "var(--toolbox-chosen)");

/* The page showing this has its own rem, so sizes are fixed. */
const fixed = (text) => text.replace(/(-?[\d.]+)rem\b/g, (_, size) => `${Number((size * 16).toFixed(3))}px`);
/* Browsers lose a variable in "border-color" when a later rule changes one
   side, and every one of these is the usual line. */
css = fixed(css).replace(/(border-[a-z]+-color): ;/g, "$1: var(--ui-black-transparent);");
css += '\n.drawn{filter: var(--filter-icon-gray);}\n[aria-pressed="true"] > .drawn{filter: none;}';

const tidy = fixed(html)
  .replace(/(<pattern id="blocklyGridPattern.*?<\/pattern>)/s, (grid) => grid.replaceAll("#dddddd", "var(--grid)"))
  .replace(/fill="#FFFFFF"/g, 'fill="var(--block-input)"').replace(/<!--.*?-->/gs, "").replace(/ (class|style)=""/g, "").replace(/(\d+\.\d{2})\d+/g, "$1");
writeFileSync(join(out, "editor.html"), tidy);
writeFileSync(join(out, "editor.css"), css);
console.log(`markup ${(tidy.length / 1024).toFixed(0)} KB, styles ${(css.length / 1024).toFixed(0)} KB`);
await browser.close();

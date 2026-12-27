/* Takes a mod's real editor as still HTML and CSS, for theme previews. Run it
   again when that editor's look changes:

     bun add --no-save playwright && node tools/capture-editor.mjs [mod] [address]

   It writes the markup and the rules that markup uses to web/src/editor/ for
   MistWarp, and to a folder there for any other mod in SITES. Names, logos and
   characters that belong to the other projects are left out. Every colour a
   theme changes is a variable, and web/src/lib/editor-variables.ts works them
   out for a look. Update web/src/editor/SOURCES.md too. */

import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(process.env.PLAYWRIGHT ?? import.meta.url);
const { chromium } = require("playwright");

/* What to leave out of each editor: its own name, logo and seasonal extras.
   `icons` are the colours in its icons that follow a theme. In the others the
   icons are pictures no theme can reach, so they stay as they are. */
const SITES = {
  mistwarp: { address: "https://editor.mistwarp.org/", icons: { "#ff4c4c": "looks-secondary" } },
  turbowarp: { address: "https://turbowarp.org/editor", without: [] },
  scratch: { address: "https://scratch.mit.edu/projects/editor/", without: ['[class*="menu-bar_scratch-logo_"]'], fixedColours: true, icons: { "#855cd6": "looks-secondary", "#575e75": "text-primary" } },
  penguinmod: { address: "https://studio.penguinmod.com/editor.html", without: [] },
  nitrobolt: { address: "https://nitrobolt.org/editor", without: [], icons: { "#ff5726": "looks-secondary" } },
  bilup: { address: "https://com.bilup.org/editor.html", without: ['[class*="menu-bar_home-logo_"]'], icons: { "#75c1c4": "looks-secondary" } },
  omniblocks: { address: "https://omniblocks.org/editor.html", without: [] },
  // It draws scripts on a canvas, which can't wear a theme, so this one comes
  // from the still of the editor it's built on. Its stage floats over the code, so the script goes beside it.
  "02engine": { address: "https://editor.02engine.org/", without: [], scriptFrom: "turbowarp", scriptAt: 900 },
  ampmod: { address: "https://ampmod.codeberg.page/editor", without: ["img.no-sa-compact-hide"], icons: { "#4fa55c": "looks-secondary" } },
};
const mod = process.argv[2] ?? "mistwarp";
const site = SITES[mod];
if (!site) throw new Error(`No editor to take for ${mod}. Pick one of ${Object.keys(SITES).join(", ")}.`);
const ours = mod === "mistwarp";
const address = process.argv[3] ?? site.address;
const out = join(dirname(fileURLToPath(import.meta.url)), "../web/src/editor", ours ? "" : mod);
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
if (ours) await context.addInitScript(() => localStorage.setItem("tw:theme", JSON.stringify({ gui: "light", accent: "red" })));
const page = await context.newPage();
/* An ordinary day, as some editors dress up for holidays. */
if (!ours) await page.addInitScript(() => {
  const shift = Date.UTC(2027, 1, 10, 12) - Date.now();
  const Real = Date;
  window.Date = class extends Real {
    constructor(...given) {
      super(...(given.length > 0 ? given : [Real.now() + shift]));
    }
    static now() {
      return Real.now() + shift;
    }
  };
});
await page.goto(address, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForSelector(".blocklyFlyout .blocklyDraggable path", { state: "attached", timeout: 60000 });
await page.waitForTimeout(2500);

/* Scratch keeps its VM to itself, but React's own notes on the page have it. */
await page.evaluate(() => {
  if (window.vm) return;
  const notes = (element) => Object.keys(element).find((key) => key.startsWith("__react"));
  const root = [...document.querySelectorAll("div")].find(notes);
  const waiting = [root[notes(root)]];
  const seen = new Set();
  while (waiting.length > 0 && !window.vm) {
    const note = waiting.pop();
    if (!note || seen.has(note)) continue;
    seen.add(note);
    if (note.memoizedProps?.vm?.toJSON) window.vm = note.memoizedProps.vm;
    waiting.push(note.child, note.sibling, note.return, note.stateNode?.current);
  }
});

await page.evaluate(async ({ source, at }) => {
  const vm = window.vm;
  const saved = JSON.parse(vm.toJSON());
  const stage = saved.targets.find((target) => target.isStage);
  /* Some start with a stage and nothing else. */
  const sprite = saved.targets.find((target) => !target.isStage) ?? {
    isStage: false, name: "Sprite1", variables: {}, lists: {}, broadcasts: {}, currentCostume: 0, costumes: stage.costumes.slice(0, 1), sounds: [],
    volume: 100, visible: true, y: 0, direction: 90, draggable: false, rotationStyle: "all around", layerOrder: 1,
  };
  stage.variables = { v1: ["score", 0], v2: ["speed", 10] };
  const made = { ...new Function(`return ${source}`)()(sprite), name: "Sprite1" };
  made.blocks.hat.x = at;
  await vm.loadProject({ ...saved, targets: [stage, made] });
}, { source: withScript.toString(), at: site.scriptAt ?? 40 });
await page.waitForTimeout(3000);

/* A plain shape stands in for the other projects' characters, and an empty
   backdrop for theirs. */
const SHAPE = '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect x="3" y="3" width="90" height="90" rx="24" fill="#8fa3bf"/><circle cx="34" cy="42" r="7" fill="#fff"/><circle cx="62" cy="42" r="7" fill="#fff"/><path d="M32 62q16 14 32 0" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/></svg>';
if (!ours) {
  await page.evaluate(() => {
    const stage = window.vm.runtime.getTargetForStage();
    window.vm.setEditingTarget(stage.id);
    window.vm.updateSvg(stage.currentCostume, '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"></svg>', 240, 180);
  });
  await page.waitForTimeout(1500);
  await page.evaluate((without) => {
    window.vm.setEditingTarget(window.vm.runtime.targets.find((target) => !target.isStage).id);
    for (const element of document.querySelectorAll(without.join(",") || "nothing")) {
      const { width, height } = element.getBoundingClientRect();
      Object.assign(element.style, { width: `${width}px`, height: `${height}px` });
      if (element.tagName === "IMG") element.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E";
      else element.replaceChildren();
    }
  }, site.without);
  await page.waitForTimeout(1500);
  await page.evaluate((shape) => window.vm.updateSvg(window.vm.editingTarget.currentCostume, shape, 48, 48), SHAPE);
  await page.waitForTimeout(3000);
}
if (process.env.LOOK) await page.screenshot({ path: process.env.LOOK });

let { html, css } = await page.evaluate(
  async ({ shades, ours, icons, script, at }) => {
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
      /* 02Engine draws its blocks twice, and the drawing can't wear a theme. */
      if (element.matches(".blocklyCanvasRenderCanvas")) gone.add(twin);
      else if (element.tagName === "CANVAS") {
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
    if (script) {
      const blocks = new DOMParser().parseFromString(script, "text/html").querySelector(".blocklyWorkspace .blocklyBlockCanvas");
      blocks.firstElementChild.setAttribute("transform", `translate(${at},40)`);
      copy.querySelector(".blocklySvg > .blocklyWorkspace > .blocklyBlockCanvas")?.remove();
      copy.querySelector(".blocklySvg > .blocklyWorkspace").append(blocks);
    }

    /* Icons drawn in the accent colour go in as markup, so they can follow it.
       Unpressed ones are grey, as in the editor. */
    for (const picture of copy.querySelectorAll('img[src^="data:image/svg"]')) {
      const [head, body] = picture.getAttribute("src").split(/,(.*)/s);
      const drawing = head.includes("base64") ? atob(body) : decodeURIComponent(body);
      const themed = drawing.replace(/#[\da-f]{6}/gi, (colour) => (icons[colour.toLowerCase()] ? `var(--${icons[colour.toLowerCase()]})` : colour));
      if (themed === drawing) continue;
      const icon = new DOMParser().parseFromString(themed, "image/svg+xml").documentElement;
      icon.querySelectorAll("title, desc").forEach((element) => element.remove());
      icon.setAttribute("class", `${picture.className} drawn`.trim());
      /* A picture's "em" is the browser's own size, not the page's. */
      for (const side of ["width", "height"]) {
        const size = /^([\d.]+)em$/.exec(icon.style[side]);
        if (size) icon.setAttribute(side, size[1] * 16);
        if (size) icon.style.removeProperty(side);
      }
      if (!icon.hasAttribute("viewBox")) icon.setAttribute("viewBox", `0 0 ${parseFloat(icon.getAttribute("width"))} ${parseFloat(icon.getAttribute("height"))}`);
      picture.replaceWith(document.importNode(icon, true));
    }

    /* Block colours become variables: --block-motion, its edge and its field. */
    const names = new Map(Object.entries(shades));
    const hex = (value) => {
      const parts = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(value);
      return (parts ? `#${parts.slice(1).map((part) => Number(part).toString(16).padStart(2, "0")).join("")}` : value).toLowerCase();
    };
    for (const element of copy.querySelectorAll("*")) {
      const inBlocks = element.closest("svg.blocklySvg, svg.blocklyFlyout, .blocklyToolboxDiv, .blocklyToolbox, .scratchCategoryMenu, .scratchCategoryItemBubble");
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
    const html = copy.outerHTML;
    let css = [`.editor-body{font-family:${body.fontFamily};font-size:${body.fontSize};line-height:${body.lineHeight}}`, ...new Set(kept)].join("\n");
    if (ours) return { html, css };

    /* Pictures the rules point to come along, so nothing loads from elsewhere. */
    for (const [whole, address] of new Set([...css.matchAll(/url\("?(?!data:|"data:|#|"#)([^")]+)"?\)/g)].map(([whole, address]) => JSON.stringify([whole, address]))).values().map(JSON.parse)) {
      const blob = await fetch(new URL(address, document.baseURI)).then((response) => (response.ok ? response.blob() : null), () => null);
      const picture = blob && blob.type.startsWith("image/") && blob.size < 30000 && (await new Promise((done) => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result);
        reader.readAsDataURL(blob);
      }));
      css = css.replaceAll(whole, picture ? `url("${picture}")` : "none");
    }

    /* The variables the page itself sets, for what a theme leaves alone. */
    const root = getComputedStyle(document.documentElement);
    const own = new Set([...`${html}${css}`.matchAll(/var\((--[\w-]+)/g)].map(([, name]) => name).filter((name) => !name.startsWith("--block-")));
    let values = "";
    for (const name of own) {
      const value = root.getPropertyValue(name).trim();
      /* Addons work theirs out from the accent, which a theme changes. */
      if (name === "--editorDarkMode-primary") values += `${name}:var(--looks-secondary);`;
      else if (value) values += `${name}:${value};`;
      for (const [, more] of value.matchAll(/var\((--[\w-]+)/g)) own.add(more);
    }
    /* A still has no body of its own. */
    css = css.replace(/(^|,)\s*body (?=[.[#])/gm, "$1.editor-body ");
    return { html, css: `:host{${values}}\n${css}` };
  },
  { shades: SHADES, ours, icons: site.icons ?? {}, at: site.scriptAt, script: site.scriptFrom && readFileSync(join(out, "..", site.scriptFrom, "editor.html"), "utf8") },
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
if (ours) {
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
}

/* Scratch has its colours built in, so they become the variables the others
   have. White is only a panel where it's a background. */
if (site.fixedColours) {
  css = css.replace(/(background(?:-color)?: )(?:rgb\(255, 255, 255\)|white)(?=[;}])/g, "$1var(--ui-white)");
  for (const [colour, variable] of Object.entries({
    "rgb(230, 240, 255)": "ui-primary",
    "rgb(233, 241, 252)": "ui-secondary",
    "rgb(217, 227, 242)": "ui-tertiary",
    "rgba(0, 0, 0, 0.15)": "ui-black-transparent",
    "rgb(87, 94, 117)": "text-primary",
    "rgba(87, 94, 117, 0.75)": "text-primary-transparent",
    "rgb(133, 92, 214)": "looks-secondary",
    "rgb(113, 78, 183)": "looks-tertiary",
    "rgba(133, 92, 214, 0.35)": "looks-transparent",
    "rgba(133, 92, 214, 0.15)": "looks-light-transparent",
  })) css = css.replaceAll(colour, `var(--${variable})`);
}

/* The page showing this has its own rem, so sizes are fixed. */
const fixed = (text) => text.replace(/(-?[\d.]+)rem\b/g, (_, size) => `${Number((size * 16).toFixed(3))}px`);
/* Browsers lose a variable in "border-color" when a later rule changes one
   side, and every one of these is the usual line. */
css = fixed(css).replace(/(border-[a-z]+-color): ;/g, "$1: var(--ui-black-transparent);");
if (ours) css += '\n.drawn{filter: var(--filter-icon-gray);}\n[aria-pressed="true"] > .drawn{filter: none;}';

const tidy = fixed(html)
  .replace(/(<pattern id="blocklyGridPattern.*?<\/pattern>)/s, (grid) => grid.replaceAll("#dddddd", "var(--grid)"))
  .replace(/fill="#FFFFFF"/g, 'fill="var(--block-input)"').replace(/<!--.*?-->/gs, "").replace(/ (class|style)=""/g, "").replace(/(\d+\.\d{2})\d+/g, "$1");
writeFileSync(join(out, "editor.html"), tidy);
writeFileSync(join(out, "editor.css"), css);
console.log(`markup ${(tidy.length / 1024).toFixed(0)} KB, styles ${(css.length / 1024).toFixed(0)} KB`);
await browser.close();

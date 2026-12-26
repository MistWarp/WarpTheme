/* Which mods take themes, and how much of one comes across in each. */

import data from "../../../shared/mods.json";
import { palette } from "./look";
import type { Look } from "./look";

export type Part = "base" | "midnight" | "interface" | "accent" | "gradient" | "menuBarText" | "darkMenuBarText" | "blocks" | "blockStyle" | "wallpaper" | "fonts" | "layout";
export type FormatId = "theme" | "accent" | "addons" | "scratch-addons" | "style" | "desktop-style";
export interface Mod {
  id: string;
  name: string;
  home: string;
  editor: string;
  formats: FormatId[];
  /* What a format carries here, where it isn't the usual. */
  carries?: Partial<Record<FormatId, Part[]>>;
  /* The menu Addons is in, when it isn't on the menu bar itself. */
  addonsMenu?: string;
  tryUrl?: string;
}

export const mods = data.mods as Mod[];
const formats = data.formats as Record<FormatId, { name: string; carries: Part[] }>;

export const modNamed = (id: string) => mods.find((mod) => mod.id === id);

const carriesOf = (mod: Mod, format: FormatId) => mod.carries?.[format] ?? formats[format].carries;

export function carried(mod: Mod): Set<Part> {
  return new Set(mod.formats.flatMap((format) => carriesOf(mod, format)));
}

export interface NamedPart {
  part: Part;
  name: string;
}

/* The files that bring these parts into a mod, each with the parts it adds to
   the ones before it. A file that adds nothing isn't needed, and one that
   brings the parts before it too is enough by itself. */
export function waysFor(mod: Mod, parts: NamedPart[]): { format: FormatId; adds: NamedPart[]; enough: boolean }[] {
  const done = new Set<Part>();
  return mod.formats.flatMap((format) => {
    const enough = [...done].every((part) => carriesOf(mod, format).includes(part));
    const adds = parts.filter(({ part }) => carriesOf(mod, format).includes(part) && !done.has(part));
    adds.forEach(({ part }) => done.add(part));
    return adds.length > 0 ? [{ format, adds, enough }] : [];
  });
}

/* The look a mod ends up with once everything it takes is in. */
export function lookIn(look: Look, mod: Mod): Look {
  const parts = carried(mod);
  return {
    ...look,
    base: parts.has("base") ? look.base : "light",
    gradient: parts.has("gradient") ? look.gradient : null,
    menuBar: { text: look.menuBar.text, align: parts.has("layout") ? look.menuBar.align : "left" },
    ui: parts.has("interface") ? look.ui : {},
    blocks: { style: look.blocks.style, colors: parts.has("blocks") ? look.blocks.colors : {} },
    wallpaper: parts.has("wallpaper") ? look.wallpaper : { ...look.wallpaper, url: "" },
    fonts: parts.has("fonts") ? look.fonts : { system: [], google: [] },
  };
}

/* What a person would notice in this look, in words. */
export function partsOf(look: Look): NamedPart[] {
  const parts: NamedPart[] = [{ part: "accent", name: "Accent colour" }];
  if (look.gradient) parts.push({ part: "gradient", name: "Menu bar gradient" });
  /* Mods write in white on the menu bar, and some do it on a pale accent too. */
  if (palette(look).menuBarText.toLowerCase() !== "#ffffff") parts.push({ part: look.menuBar.text ? "menuBarText" : "darkMenuBarText", name: "Menu bar text" });
  if (look.base === "dark") parts.push({ part: "base", name: "Dark interface" });
  if (look.base === "midnight") parts.push({ part: "midnight", name: "Midnight interface" });
  if (Object.keys(look.ui).length > 0) parts.push({ part: "interface", name: "Interface colours" });
  if (Object.keys(look.blocks.colors).length > 0) parts.push({ part: "blocks", name: "Block colours" });
  else if (look.blocks.style !== "three") parts.push({ part: "blockStyle", name: "Block colours" });
  if (look.wallpaper.url) parts.push({ part: "wallpaper", name: "Wallpaper" });
  if (look.fonts.system.length + look.fonts.google.length > 0) parts.push({ part: "fonts", name: "Fonts" });
  return parts;
}

export const PART_NAMES: NamedPart[] = [
  { part: "accent", name: "Accent colour" },
  { part: "base", name: "Light or dark" },
  { part: "gradient", name: "Gradient" },
  { part: "menuBarText", name: "Menu bar text" },
  { part: "interface", name: "Interface colours" },
  { part: "blocks", name: "Block colours" },
  { part: "wallpaper", name: "Wallpaper" },
  { part: "fonts", name: "Fonts" },
];

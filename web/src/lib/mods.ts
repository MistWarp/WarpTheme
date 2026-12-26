/* Which mods take themes, and how much of one comes across in each. */

import data from "../../../shared/mods.json";
import type { Look } from "./look";

export type Part = "base" | "interface" | "accent" | "gradient" | "blocks" | "blockStyle" | "wallpaper" | "fonts" | "layout";
export type FormatId = "theme" | "accent" | "addons" | "scratch-addons" | "style" | "desktop-style";
export interface Mod {
  id: string;
  name: string;
  home: string;
  editor: string;
  formats: FormatId[];
  tryUrl?: string;
}

export const mods = data.mods as Mod[];
const formats = data.formats as Record<FormatId, { name: string; carries: Part[] }>;

export const modNamed = (id: string) => mods.find((mod) => mod.id === id);

export function carried(mod: Mod): Set<Part> {
  return new Set(mod.formats.flatMap((format) => formats[format].carries));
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
export function partsOf(look: Look): { part: Part; name: string }[] {
  const parts: { part: Part; name: string }[] = [{ part: "accent", name: "Accent colour" }];
  if (look.gradient) parts.push({ part: "gradient", name: "Menu bar gradient" });
  if (look.base !== "light") parts.push({ part: "base", name: look.base === "dark" ? "Dark interface" : "Midnight interface" });
  if (Object.keys(look.ui).length > 0) parts.push({ part: "interface", name: "Interface colours" });
  if (Object.keys(look.blocks.colors).length > 0 || look.blocks.style !== "three") parts.push({ part: "blocks", name: "Block colours" });
  if (look.wallpaper.url) parts.push({ part: "wallpaper", name: "Wallpaper" });
  if (look.fonts.system.length + look.fonts.google.length > 0) parts.push({ part: "fonts", name: "Fonts" });
  return parts;
}

export const PART_NAMES: { part: Part; name: string }[] = [
  { part: "gradient", name: "Gradient" },
  { part: "interface", name: "Interface colours" },
  { part: "blocks", name: "Block colours" },
  { part: "wallpaper", name: "Wallpaper" },
  { part: "fonts", name: "Fonts" },
];

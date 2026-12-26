/* A theme's look, as src/look.osl keeps it, and the colours it comes to. */

import editor from "../../../shared/editor.json";
import accents from "../../../shared/accents.json";
import { contrast, hsl, lighten, luminance, mix, readableOn } from "./colour";

export type Base = "light" | "dark" | "midnight";
export type BlockStyle = "three" | "dark" | "high-contrast";
export type UiKey = "page" | "panel" | "text" | "workspace" | "palette";
export interface Stop {
  color: string;
  position: number;
}
export interface Gradient {
  direction: number;
  stops: Stop[];
}
export interface Look {
  base: Base;
  accent: { primary: string; secondary: string; tertiary: string };
  gradient: Gradient | null;
  menuBar: { text: string; align: "left" | "center" | "right" };
  ui: Partial<Record<UiKey, string>>;
  blocks: { style: BlockStyle; colors: Record<string, string> };
  wallpaper: { url: string; opacity: number; darkness: number; gridVisible: boolean };
  fonts: { system: string[]; google: string[] };
  layout: Record<string, unknown>;
}

export interface Palette {
  dark: boolean;
  page: string;
  panel: string;
  raised: string;
  hover: string;
  input: string;
  text: string;
  workspace: string;
  toolbox: string;
  flyout: string;
  toolboxText: string;
  scrollbar: string;
  grid: string;
  accent: string;
  accentText: string;
  menuBar: string;
  menuBarText: string;
}

export const bases = editor.bases;
export const blockStyles = editor.blockStyles as unknown as Record<
  BlockStyle,
  { name: string; text: string; field: string; fieldText: string; colors: Record<string, string[]> }
>;
export const categories = editor.categories as { id: string; name: string }[];
export const namedAccents = Object.entries(accents as unknown as Record<string, { name: string; primary: string; gradient: Gradient | null }>).map(
  ([id, accent]) => ({ id, ...accent }),
);

export function shades(primary: string): Look["accent"] {
  return { primary, secondary: lighten(primary, -0.15), tertiary: lighten(primary, 0.15) };
}

export function newLook(): Look {
  return {
    base: "light",
    accent: shades("#b660be"),
    gradient: null,
    menuBar: { text: "", align: "left" },
    ui: {},
    blocks: { style: "three", colors: {} },
    wallpaper: { url: "", opacity: 0.3, darkness: 0, gridVisible: true },
    fonts: { system: [], google: [] },
    layout: {},
  };
}

/* The same sums as palette() in src/look.osl. */
export function palette(look: Look): Palette {
  const usual = bases[look.base].ui;
  const ui = look.ui;
  const panel = ui.panel ?? usual.panel;
  const text = ui.text ?? usual.text;
  const workspace = ui.workspace ?? usual.workspace;
  const ownPanel = Boolean(ui.panel || ui.text);
  const ownWorkspace = Boolean(ui.workspace || ui.text);
  const accent = readableOn(look.accent.primary, panel, 3);
  const raised = ownPanel ? mix(panel, text, 0.06) : usual.raised;
  return {
    dark: hsl(panel).l < 0.5,
    page: ui.page ?? usual.page,
    panel,
    raised,
    hover: ownPanel ? mix(panel, text, 0.12) : usual.hover,
    input: ownPanel ? mix(panel, text, 0.04) : usual.input,
    text,
    workspace,
    toolbox: ui.palette ?? ui.panel ?? usual.toolbox,
    flyout: ui.palette ?? ui.panel ?? usual.flyout,
    toolboxText: ui.text ?? usual.toolboxText,
    scrollbar: ownWorkspace ? mix(workspace, text, 0.3) : usual.scrollbar,
    grid: ownWorkspace ? mix(workspace, text, 0.15) : usual.grid,
    accent,
    accentText: readableOn(accent, contrast(accent, panel) < contrast(accent, raised) ? panel : raised, 4.5),
    menuBar: accent,
    menuBarText: look.menuBar.text || (luminance(accent) > 0.5 ? "#2e2e2e" : "#ffffff"),
  };
}

export interface BlockColour {
  fill: string;
  edge: string;
  text: string;
  field: string;
  fieldText: string;
}

/* How one category's blocks are drawn. A theme's own colour replaces the fill,
   or in the dark style the outline, which is what the block colours addon does. */
export function blockColour(look: Look, category: string): BlockColour {
  const style = blockStyles[look.blocks.style];
  const [fill, edge] = style.colors[category];
  const own = look.blocks.colors[category];
  const rest = { text: style.text, field: style.field, fieldText: style.fieldText };
  if (!own) return { fill, edge, ...rest };
  if (look.blocks.style === "dark") return { fill: mix(own, "#000000", 0.8), edge: own, ...rest };
  return { fill: own, edge: mix(own, "#000000", 0.2), ...rest };
}

export function categoryColour(look: Look, category: string): string {
  const style = blockStyles[look.blocks.style];
  return look.blocks.colors[category] ?? (look.blocks.style === "dark" ? style.colors[category][1] : style.colors[category][0]);
}

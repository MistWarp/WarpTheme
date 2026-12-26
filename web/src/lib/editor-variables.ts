/* The colours of the still editor in web/src/editor for one look: the
   variables MistWarp's own editor has, the code area and each block. */

import { mix } from "./colour";
import { blockColour, categories, palette } from "./look";
import type { Look } from "./look";

export function gradientCss(look: Look, alpha = ""): string {
  if (!look.gradient) return "none";
  return `linear-gradient(${look.gradient.direction}deg, ${look.gradient.stops.map((stop) => `${stop.color}${alpha} ${stop.position}%`).join(", ")})`;
}

const alphaHex = (amount: number) => Math.round(Math.min(1, Math.max(0, amount)) * 255).toString(16).padStart(2, "0");

function wallpaper({ wallpaper: { url, opacity, darkness } }: Look, workspace: string): string {
  if (!url) return "none";
  const layer = (colour: string) => `linear-gradient(${colour}, ${colour})`;
  return `${layer(`#000000${alphaHex(darkness)}`)}, ${layer(`${workspace}${alphaHex(1 - opacity)}`)}, url("${url.replace(/["\\\n]/g, encodeURIComponent)}")`;
}

export function editorVariables(look: Look): Record<string, string> {
  const ui = palette(look);
  const style = blockColour(look, "motion");
  const fonts = [...look.fonts.google, ...look.fonts.system].map((name) => `"${name.replace(/["\\]/g, "")}"`);
  const variables: Record<string, string> = {
    "looks-secondary": ui.accent,
    "looks-secondary-dark": look.accent.secondary,
    "looks-transparent": `${ui.accent}59`,
    "looks-light-transparent": `${ui.accent}26`,
    "accent-text": ui.accentText,
    "accent-foreground": ui.menuBarText,
    "ui-primary": ui.page,
    "ui-secondary": ui.raised,
    "ui-tertiary": ui.hover,
    "ui-white": ui.panel,
    "ui-transparent": `${ui.panel}00`,
    "ui-black-transparent": `${ui.text}26`,
    "text-primary": ui.text,
    "text-primary-default": ui.text,
    "text-primary-transparent": `${ui.text}bf`,
    "status-warning": ui.dark ? "#f0b653" : "#d98324",
    "menu-bar-background": ui.menuBar,
    "menu-bar-background-image": gradientCss(look, "cc"),
    "menu-bar-foreground": ui.menuBarText,
    "input-background": ui.input,
    "page-background": ui.panel,
    "link-color": ui.accentText,
    "filter-icon-gray": ui.dark ? "grayscale(100%) brightness(1.7)" : "grayscale(100%)",
    "zoom-filter": ui.dark ? "invert(100%)" : "none",
    "blocks-palette-width": "310px",
    "theme-font": [...fonts, "Helvetica Neue", "Helvetica", "Arial", "sans-serif"].join(", "),
    scheme: ui.dark ? "dark" : "light",
    shadow: "#00000026",
    workspace: ui.workspace,
    wallpaper: wallpaper(look, ui.workspace),
    toolbox: ui.toolbox,
    "toolbox-chosen": ui.hover,
    "toolbox-text": ui.toolboxText,
    flyout: ui.flyout,
    scrollbar: ui.scrollbar,
    grid: look.wallpaper.gridVisible ? ui.grid : "transparent",
    "block-text": style.text,
    "block-input": style.field,
    "block-input-text": style.fieldText,
  };
  for (const { id } of categories) {
    const { fill, edge, field } = blockColour(look, id);
    variables[`block-${id}`] = fill;
    variables[`block-${id}-edge`] = edge;
    variables[`block-${id}-field`] = look.blocks.style === "dark" ? field : mix(fill, edge, 0.5);
  }
  return variables;
}

/* The colours of the still editor in web/src/editor for one look: the
   variables MistWarp's own editor has, the code area and each block. */

import { luminance, mix } from "./colour";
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

/* The variables a style sets in the editors built on TurboWarp, by the same
   sums as styleVariables in src/exports.osl. */
export function styleVariables(look: Look): Record<string, string> {
  const ui = palette(look);
  const dark = ui.dark;
  const { secondary, tertiary } = look.accent;
  return {
    "ui-primary": ui.page,
    "ui-secondary": ui.raised,
    "ui-tertiary": ui.hover,
    "ui-white": ui.panel,
    "ui-white-dim": `${ui.panel}bf`,
    "ui-white-transparent": `${ui.panel}40`,
    "ui-transparent": `${ui.panel}00`,
    "ui-black-transparent": `${ui.text}26`,
    "ui-modal-overlay": `${ui.page}cc`,
    "ui-modal-background": ui.panel,
    "ui-modal-foreground": ui.text,
    "ui-modal-header-background": ui.menuBar,
    "ui-modal-header-foreground": ui.menuBarText,
    "text-primary": ui.text,
    "text-primary-transparent": `${ui.text}bf`,
    "motion-primary": ui.accent,
    "motion-primary-transparent": `${ui.accent}bf`,
    "motion-tertiary": secondary,
    "looks-secondary": ui.accent,
    "looks-tertiary": secondary,
    "looks-secondary-dark": secondary,
    "accent-text": ui.accentText,
    "accent-foreground": ui.menuBarText,
    "looks-transparent": `${ui.accent}59`,
    "looks-light-transparent": `${ui.accent}26`,
    "extensions-primary": tertiary,
    "extensions-tertiary": secondary,
    "extensions-transparent": `${ui.accent}59`,
    "extensions-light": mix(ui.accent, ui.panel, 0.75),
    "drop-highlight": tertiary,
    "menu-bar-background": ui.menuBar,
    "menu-bar-background-image": gradientCss(look, "cc"),
    "menu-bar-foreground": ui.menuBarText,
    "assets-background": ui.panel,
    "input-background": ui.input,
    "popover-background": ui.raised,
    "badge-background": ui.raised,
    "badge-border": ui.hover,
    "fullscreen-background": ui.page,
    "fullscreen-accent": ui.raised,
    "page-background": ui.panel,
    "page-foreground": ui.text,
    "project-title-inactive": `${ui.menuBarText}26`,
    "project-title-hover": `${ui.menuBarText}40`,
    "link-color": dark ? mix(ui.accent, "#ffffff", 0.4) : mix(ui.accent, "#000000", 0.2),
    "filter-icon-black": dark ? "invert(100%)" : "none",
    "filter-icon-gray": dark ? "grayscale(100%) brightness(1.7)" : "grayscale(100%)",
    "filter-icon-white": dark ? "brightness(0) invert(100%)" : "none",
  };
}

/* Everything another site's still wears. AmpMod writes its menu bar's icons in
   black only on its light base, which ampmodAddonsFile picks for dark words. */
export function siteVariables(look: Look): Record<string, string> {
  const ui = palette(look);
  return {
    ...editorVariables(look),
    ...styleVariables(look),
    "menu-bar-icon-filter": !ui.dark && luminance(ui.menuBarText) < 0.5 ? "invert(100%)" : "none",
  };
}

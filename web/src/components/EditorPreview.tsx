/* The MistWarp editor, zoomed out and wearing a look. It's a still of the real
   one (see tools/capture-editor.mjs), so a page can show many at once. */

import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import markup from "../editor/editor.html?raw";
import rules from "../editor/editor.css?raw";
import { editorVariables } from "../lib/editor-variables";
import { palette } from "../lib/look";
import type { Look, UiKey } from "../lib/look";

export type Pick = "accent" | UiKey | `block:${string}`;

let still: { template: HTMLTemplateElement; sheet: CSSStyleSheet } | null = null;

/* Read once, then copied for every preview. */
function editorStill() {
  if (still) return still;
  const template = document.createElement("template");
  template.innerHTML = `<div class="editor-body">${markup}</div>`;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`${rules}
    *, ::before, ::after { box-sizing: border-box; animation: none !important; transition: none !important; }
    :host { display: block; position: absolute; inset: 0; overflow: hidden; container-type: inline-size; }
    .editor-body { width: 1280px; height: 800px; overflow: hidden; position: relative; transform-origin: 0 0;
      transform: scale(tan(atan2(100cqw, 1280px))); pointer-events: none; user-select: none; color: var(--text-primary); background: var(--ui-primary); }
    .editor-body { color-scheme: var(--scheme); }
    input { appearance: textfield; }
    .blocklySvg { background-image: var(--wallpaper); background-size: cover; background-position: center; }
    :host(.pick) .editor-body { pointer-events: auto; }
    :host(.pick) * { cursor: pointer !important; }`);
  return (still = { template, sheet });
}

const plain = (colour: string) => colour.replace(/\s/g, "");

/* Which setting changes the part of the editor that was pressed. */
function partAt(target: Element, look: Look): Pick {
  const block = target.closest(".blocklyDraggable, .scratchCategoryMenuItem");
  const category = /var\(--block-([a-z_]+)/.exec(block?.innerHTML ?? "")?.[1];
  if (category) return `block:${category}`;
  if (target.closest(".blocklyFlyout, .blocklyToolboxDiv")) return "palette";
  if (target.closest(".blocklySvg")) return "workspace";
  if (target.closest('[class*="menu-bar_menu-bar_"]')) return "accent";
  const ui = palette(look);
  const probe = document.createElement("i");
  const parts: [string, Pick][] = [[ui.accent, "accent"], [ui.panel, "panel"], [ui.page, "page"]];
  const colours = parts.map(([colour, part]) => [plain(((probe.style.color = colour), probe.style.color)), part] as const);
  for (let element: Element | null = target; element; element = element.parentElement) {
    const behind = plain(getComputedStyle(element).backgroundColor);
    const found = colours.find(([colour]) => colour === behind);
    if (found) return found[1];
  }
  return "page";
}

export function EditorPreview({ look, label, onPick }: { look: Look; label?: string; onPick?: (part: Pick) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(Boolean(label));

  /* Cards further down the page wait until they're nearly in view. */
  useEffect(() => {
    if (near) return;
    const watcher = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setNear(true), { rootMargin: "400px" });
    watcher.observe(host.current!);
    return () => watcher.disconnect();
  }, [near]);

  useLayoutEffect(() => {
    if (!near) return;
    const root = host.current!.shadowRoot ?? host.current!.attachShadow({ mode: "open" });
    if (root.childNodes.length > 0) return;
    const { template, sheet } = editorStill();
    root.adoptedStyleSheets = [sheet];
    root.append(template.content.cloneNode(true));
  }, [near]);

  return (
    <div
      ref={host}
      class={onPick ? "pick" : undefined}
      role={label ? "img" : undefined}
      aria-label={label}
      style={Object.fromEntries(Object.entries(editorVariables(look)).map(([name, value]) => [`--${name}`, value]))}
      onClick={onPick && ((event) => {
        const target = event.composedPath()[0];
        if (target instanceof Element) onPick(partAt(target, look));
      })}
    />
  );
}

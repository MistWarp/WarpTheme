/* An editor, zoomed out and wearing a look. It's a still of the real one (see
   tools/capture-editor.mjs), so a page can show many at once. MistWarp's is part
   of the app, and the others load when they're first shown. */

import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import ourMarkup from "../editor/editor.html?raw";
import ourRules from "../editor/editor.css?raw";
import themed from "../editor/themed.css?raw";
import { editorVariables, siteVariables } from "../lib/editor-variables";
import { palette } from "../lib/look";
import type { Look, UiKey } from "../lib/look";

export type Pick = "accent" | UiKey | `block:${string}`;

interface Still {
  template: HTMLTemplateElement;
  sheet: CSSStyleSheet;
}

const OURS = "mistwarp";
const files = import.meta.glob<string>("../editor/*/*.{html,css}", { query: "?raw", import: "default" });

/* Read once, then copied for every preview. */
const ready = new Map<string, Still>();

async function loadStill(id: string): Promise<void> {
  if (ready.has(id)) return;
  const read = (name: string) => files[`../editor/${id}/${name}`]?.() ?? Promise.resolve("");
  const [markup, rules, more] = await Promise.all([read("editor.html"), read("editor.css"), read("themed.css")]);
  if (!markup) throw new Error(`There is no still for ${id}`);
  ready.set(id, makeStill(markup, `${rules}\n${themed}\n${more}`));
}

function stillOf(id: string): Still | undefined {
  if (id === OURS && !ready.has(OURS)) ready.set(OURS, makeStill(ourMarkup, ourRules));
  return ready.get(id);
}

function makeStill(markup: string, rules: string): Still {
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
  return { template, sheet };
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

export interface Showing {
  /* The still that was asked for, and the one on show in its place. */
  asked: string;
  shown: string;
}

export function EditorPreview({ look: wanted, still = OURS, label, onPick, onShow }: { look: Look; still?: string; label?: string; onPick?: (part: Pick) => void; onShow?: (showing: Showing) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [, redraw] = useState({});
  const [failed, setFailed] = useState("");
  /* What's on show stays, colours and all, until the next editor is here.
     MistWarp's is better than nothing when one can't be fetched. */
  const last = useRef<Showing & { look: Look }>();
  const shown = stillOf(still) ? still : failed === still && stillOf(OURS) ? OURS : "";
  if (shown) last.current = { asked: still, shown, look: wanted };
  const showing = last.current;
  const look = showing?.look ?? wanted;

  useEffect(() => {
    if (stillOf(still)) return;
    let current = true;
    loadStill(still).then(
      () => current && redraw({}),
      () => current && setFailed(still),
    );
    return () => {
      current = false;
    };
  }, [still]);

  useLayoutEffect(() => {
    if (showing) onShow?.({ asked: showing.asked, shown: showing.shown });
  }, [showing?.asked, showing?.shown]);
  const [near, setNear] = useState(Boolean(label));

  /* Cards further down the page wait until they're nearly in view. */
  useEffect(() => {
    if (near) return;
    const watcher = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setNear(true), { rootMargin: "400px" });
    watcher.observe(host.current!);
    return () => watcher.disconnect();
  }, [near]);

  useLayoutEffect(() => {
    const wearing = near && showing && stillOf(showing.shown);
    if (!wearing) return;
    const root = host.current!.shadowRoot ?? host.current!.attachShadow({ mode: "open" });
    root.adoptedStyleSheets = [wearing.sheet];
    root.replaceChildren(wearing.template.content.cloneNode(true));
  }, [near, showing?.shown]);

  return (
    <div
      ref={host}
      class={onPick ? "pick" : undefined}
      role={label ? "img" : undefined}
      aria-label={label}
      style={Object.fromEntries(Object.entries(showing && showing.shown !== OURS ? siteVariables(look) : editorVariables(look)).map(([name, value]) => [`--${name}`, value]))}
      onClick={onPick && ((event) => {
        const target = event.composedPath()[0];
        if (target instanceof Element) onPick(partAt(target, look));
      })}
    />
  );
}

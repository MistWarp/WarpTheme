/* The theme maker: the editor beside the colours in it. Pressing a part of the
   editor opens the setting for it. */

import { useEffect, useRef, useState } from "preact/hooks";
import { Dices, FolderOpen, Plus, Send, Trash2, Undo2 } from "lucide-preact";
import { EditorPreview } from "../components/EditorPreview";
import type { Pick } from "../components/EditorPreview";
import { Choices, ColourField, NumberField } from "../components/fields";
import { Dialog, Problem, useAction, useTitle } from "../components/ui";
import { ensureSignedIn, useMe } from "../lib/account";
import { call, get } from "../lib/api";
import type { Theme } from "../lib/api";
import { contrast } from "../lib/colour";
import { bases, categories, categoryColour, namedAccents, newLook, palette, shades } from "../lib/look";
import type { Base, BlockStyle, Look, UiKey } from "../lib/look";
import { guardLeaving, navigate } from "../lib/router";
import { surprise } from "../lib/surprise";

type Tab = "accent" | "interface" | "blocks" | "extras";
interface Draft {
  look: Look;
  name: string;
  description: string;
}

const TABS: { id: Tab; name: string }[] = [
  { id: "accent", name: "Accent" },
  { id: "interface", name: "Interface" },
  { id: "blocks", name: "Blocks" },
  { id: "extras", name: "Extras" },
];
const SURFACES: { id: UiKey; name: string }[] = [
  { id: "page", name: "Background" },
  { id: "panel", name: "Panels" },
  { id: "text", name: "Text" },
  { id: "workspace", name: "Code area" },
  { id: "palette", name: "Block list" },
];
const DRAFT_KEY = "scratch-theme:draft";
const emptyDraft = (): Draft => ({ look: newLook(), name: "", description: "" });

function savedDraft(): Draft {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null");
    if (saved?.look?.accent) return saved;
  } catch {
    /* A draft that can't be read is no draft. */
  }
  return emptyDraft();
}

function keepDraft(draft: Draft | null) {
  try {
    if (draft) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* Storage can be off or full. The page still works. */
  }
}

/* What would be hard to read in this look. */
function hardToRead(look: Look): string[] {
  const ui = palette(look);
  const found: string[] = [];
  if (contrast(ui.text, ui.panel) < 4.5) found.push("Text is hard to read on the panels.");
  if (contrast(ui.toolboxText, ui.flyout) < 4.5) found.push("Text is hard to read in the block list.");
  const bars = look.gradient ? look.gradient.stops.map((stop) => stop.color) : [ui.menuBar];
  if (bars.some((colour) => contrast(ui.menuBarText, colour) < 2)) found.push("Menu bar text is hard to read on part of the bar.");
  return found;
}

const names = (typed: string) => typed.split(",").map((name) => name.trim()).filter(Boolean);

export function Make({ from, edit }: { from: string; edit: string }) {
  const me = useMe();
  const source = edit || from;
  const [draft, setDraft] = useState<Draft>(() => (source ? emptyDraft() : savedDraft()));
  const [past, setPast] = useState<Look[]>([]);
  const [tab, setTab] = useState<Tab>("accent");
  const [ready, setReady] = useState(!source);
  const [touched, setTouched] = useState(false);
  const [published, setPublished] = useState(false);
  const [naming, setNaming] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const lastChange = useRef(0);
  const load = useAction();
  const save = useAction();
  const { look } = draft;
  useTitle(edit ? "Edit theme" : "Make a theme");

  const fetchSource = () =>
    load.run(async () => {
      const { theme } = await get<{ theme: Theme }>(`/theme?uuid=${encodeURIComponent(source)}`);
      setDraft({ look: theme.look, name: edit ? theme.name : `${theme.name} remix`, description: edit ? theme.description : `Remix of ${theme.name} by ${theme.authorName}` });
      setReady(true);
    });
  useEffect(() => {
    if (source) void fetchSource();
  }, [source]);
  useEffect(() => {
    if (!source && touched) keepDraft(draft);
  }, [draft]);
  useEffect(() => {
    // Only an edit or a remix can be lost: a new theme is kept as a draft.
    const unsaved = Boolean(source) && touched && !published;
    guardLeaving(unsaved ? () => confirm("Leave without saving your changes?") : null);
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    if (unsaved) window.addEventListener("beforeunload", ask);
    return () => {
      guardLeaving(null);
      window.removeEventListener("beforeunload", ask);
    };
  }, [touched, published]);

  /* Dragging in a colour picker sends many changes; undo takes them as one. */
  const change = (next: Look) => {
    if (Date.now() - lastChange.current > 600) setPast((all) => [...all.slice(-60), look]);
    lastChange.current = Date.now();
    setTouched(true);
    setDraft((now) => ({ ...now, look: next }));
  };
  const replace = (next: Look) => {
    lastChange.current = 0;
    change(next);
    lastChange.current = 0;
  };
  const undo = () => {
    const last = past.at(-1);
    if (!last) return;
    setPast(past.slice(0, -1));
    lastChange.current = 0;
    setDraft({ ...draft, look: last });
  };

  const pick = (part: Pick) => {
    const [kind, category] = part.split(":");
    setTab(kind === "block" ? "blocks" : kind === "accent" ? "accent" : "interface");
    const target = `colour-${category ?? kind}`;
    requestAnimationFrame(() => {
      const field = document.getElementById(target);
      field?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      field?.querySelector<HTMLInputElement>("input[type=color]")?.focus({ preventScroll: true });
      field?.classList.add("picked");
      setTimeout(() => field?.classList.remove("picked"), 900);
    });
  };

  const importFile = (given: File) =>
    load.run(async () => {
      if (given.size > 200000) throw new Error("That file is too big to be a theme.");
      const data = await given.text().then(JSON.parse).catch(() => {
        throw new Error("That file isn't a theme. Export one from your editor first.");
      });
      const read = await call<{ look: Look; name: string; description: string; lostWallpaper: boolean }>("POST", "/theme/detect-platform", data);
      replace(read.look);
      setDraft((now) => ({ look: read.look, name: now.name || read.name, description: now.description || read.description }));
      if (read.lostWallpaper) throw new Error("The wallpaper in that file was left out. Only a picture with a web address can be shared.");
    });

  const publish = () =>
    save.run(async () => {
      if (!draft.name.trim()) throw new Error("Give your theme a name first.");
      if (!(await ensureSignedIn())) return;
      let id = edit;
      if (edit) {
        await call("PUT", "/theme", { uuid: edit, name: draft.name, description: draft.description, look });
      } else {
        const made = await call<{ uuids: string[] }>("POST", "/theme", { themes: [draft] });
        id = made.uuids[0];
        if (!source) keepDraft(null);
      }
      setPublished(true);
      guardLeaving(null);
      navigate(`/theme/${id}`);
    });

  const ui = palette(look);
  const gradient = look.gradient;
  const setAccent = (primary: string) =>
    change({ ...look, accent: shades(primary), gradient: gradient && { ...gradient, stops: gradient.stops.map((stop, i) => (i === 0 ? { ...stop, color: primary } : stop)) } });
  const problems = hardToRead(look);

  if (!ready)
    return (
      <main class="wide">
        <Problem message={load.problem} retry={fetchSource} />
      </main>
    );

  return (
    <main class="wide">
      <div class="head">
        <h1>{edit ? `Edit ${draft.name || "theme"}` : "Make a theme"}</h1>
        <div class="row">
          <button class="icon" aria-label="Undo" title="Undo" disabled={past.length === 0} onClick={undo}><Undo2 size={18} aria-hidden /></button>
          <button class="button" onClick={() => replace(surprise())}><Dices size={17} aria-hidden /><span class="desk">Surprise me</span><span class="phone">Surprise</span></button>
          <button class="button" onClick={() => file.current?.click()}><FolderOpen size={17} aria-hidden />Import</button>
          <button class="button main" onClick={() => setNaming(true)}><Send size={17} aria-hidden />{edit ? "Save" : "Publish"}</button>
        </div>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const given = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (given) void importFile(given);
          }}
        />
      </div>
      <Problem message={load.problem} />

      <div class="split maker">
        <div>
          <div class="picture"><EditorPreview look={look} onPick={pick} label="Your theme in the editor" /></div>
          <p class="hint">Press any part of the editor to change its colour.</p>
          {problems.map((problem) => <p class="hint" key={problem}>{problem}</p>)}
        </div>

        <div class="controls">
          <div class="tabs" role="tablist" aria-label="Parts of the theme">
            {TABS.map(({ id, name }) => (
              <button
                key={id}
                id={`tab-${id}`}
                role="tab"
                aria-selected={tab === id}
                aria-controls="maker-panel"
                tabIndex={tab === id ? 0 : -1}
                onClick={() => setTab(id)}
                onKeyDown={(event) => {
                  const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
                  if (!step) return;
                  const at = TABS.findIndex((each) => each.id === id);
                  const next = TABS[(at + step + TABS.length) % TABS.length].id;
                  setTab(next);
                  document.getElementById(`tab-${next}`)?.focus();
                }}
              >
                {name}
              </button>
            ))}
          </div>

          <div class="panel" id="maker-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
            {tab === "accent" && (
              <>
                <ColourField id="colour-accent" label="Accent" value={look.accent.primary} onChange={setAccent} />
                <div class="swatches" role="group" aria-label="Accents from MistWarp">
                  {namedAccents.map((accent) => (
                    <button
                      key={accent.id}
                      title={accent.name}
                      aria-label={accent.name}
                      style={{ background: accent.gradient ? `linear-gradient(90deg, ${accent.gradient.stops.map((stop) => `${stop.color} ${stop.position}%`).join(", ")})` : accent.primary }}
                      onClick={() => replace({ ...look, accent: shades(accent.primary), gradient: accent.gradient })}
                    />
                  ))}
                </div>
                <label class="check">
                  <input
                    type="checkbox"
                    checked={Boolean(gradient)}
                    onChange={(event) =>
                      replace({ ...look, gradient: event.currentTarget.checked ? { direction: 90, stops: [{ color: look.accent.primary, position: 0 }, { color: look.accent.tertiary, position: 100 }] } : null })
                    }
                  />
                  Gradient across the menu bar
                </label>
                {gradient && (
                  <div class="stops">
                    {gradient.stops.map((stop, i) => {
                      const set = (next: Partial<typeof stop>) => change({ ...look, gradient: { ...gradient, stops: gradient.stops.map((each, n) => (n === i ? { ...each, ...next } : each)) } });
                      return (
                        <div class="stop" key={i}>
                          <ColourField label={`Colour ${i + 1}`} value={stop.color} onChange={(color) => set({ color })} />
                          <NumberField label="At" unit="percent" value={Math.round(stop.position)} low={0} high={100} step={5} onChange={(position) => set({ position })} />
                          <button class="icon" aria-label={`Remove colour ${i + 1}`} disabled={gradient.stops.length < 3} onClick={() => replace({ ...look, gradient: { ...gradient, stops: gradient.stops.filter((_, n) => n !== i) } })}>
                            <Trash2 size={16} aria-hidden />
                          </button>
                        </div>
                      );
                    })}
                    <div class="row">
                      <button class="button" disabled={gradient.stops.length >= 12} onClick={() => replace({ ...look, gradient: { ...gradient, stops: [...gradient.stops, { color: look.accent.tertiary, position: 100 }] } })}>
                        <Plus size={16} aria-hidden />Add a colour
                      </button>
                      <NumberField label="Angle" unit="degrees" value={Math.round(gradient.direction)} low={0} high={360} step={15} wrap onChange={(direction) => change({ ...look, gradient: { ...gradient, direction } })} />
                    </div>
                  </div>
                )}
                <ColourField
                  id="colour-menuText"
                  label="Menu bar text"
                  value={ui.menuBarText}
                  own={Boolean(look.menuBar.text)}
                  onChange={(text) => change({ ...look, menuBar: { ...look.menuBar, text } })}
                  onReset={() => replace({ ...look, menuBar: { ...look.menuBar, text: "" } })}
                />
              </>
            )}

            {tab === "interface" && (
              <>
                <Choices<Base> label="Start from" value={look.base} options={(Object.keys(bases) as Base[]).map((id) => ({ id, name: bases[id].name }))} onChange={(base) => replace({ ...look, base })} />
                {SURFACES.map(({ id, name }) => (
                  <ColourField
                    key={id}
                    id={`colour-${id}`}
                    label={name}
                    value={id === "text" ? ui.text : id === "palette" ? ui.flyout : ui[id]}
                    own={Boolean(look.ui[id])}
                    onChange={(colour) => change({ ...look, ui: { ...look.ui, [id]: colour } })}
                    onReset={() => {
                      const { [id]: _, ...rest } = look.ui;
                      replace({ ...look, ui: rest });
                    }}
                  />
                ))}
              </>
            )}

            {tab === "blocks" && (
              <>
                <Choices<BlockStyle>
                  label="Style"
                  value={look.blocks.style}
                  options={[{ id: "three", name: "Standard" }, { id: "dark", name: "Dark" }, { id: "high-contrast", name: "High contrast" }]}
                  onChange={(style) => replace({ ...look, blocks: { ...look.blocks, style } })}
                />
                {categories.map(({ id, name }) => (
                  <ColourField
                    key={id}
                    id={`colour-${id}`}
                    label={name}
                    value={categoryColour(look, id)}
                    own={Boolean(look.blocks.colors[id])}
                    onChange={(colour) => change({ ...look, blocks: { ...look.blocks, colors: { ...look.blocks.colors, [id]: colour } } })}
                    onReset={() => {
                      const { [id]: _, ...colors } = look.blocks.colors;
                      replace({ ...look, blocks: { ...look.blocks, colors } });
                    }}
                  />
                ))}
              </>
            )}

            {tab === "extras" && (
              <>
                <label class="field">
                  Wallpaper address
                  <input
                    type="url"
                    placeholder="https://"
                    value={look.wallpaper.url}
                    onChange={(event) => {
                      const url = event.currentTarget.value.trim();
                      load.clear();
                      if (url && !url.startsWith("https://")) void load.run(async () => { throw new Error("Wallpaper addresses start with https://"); });
                      else replace({ ...look, wallpaper: { ...look.wallpaper, url } });
                    }}
                  />
                </label>
                {look.wallpaper.url && (
                  <>
                    <NumberField label="Strength" unit="percent" value={Math.round(look.wallpaper.opacity * 100)} low={0} high={100} step={10} onChange={(value) => change({ ...look, wallpaper: { ...look.wallpaper, opacity: value / 100 } })} />
                    <NumberField label="Darken" unit="percent" value={Math.round(look.wallpaper.darkness * 100)} low={0} high={100} step={10} onChange={(value) => change({ ...look, wallpaper: { ...look.wallpaper, darkness: value / 100 } })} />
                  </>
                )}
                <label class="check">
                  <input type="checkbox" checked={look.wallpaper.gridVisible} onChange={(event) => replace({ ...look, wallpaper: { ...look.wallpaper, gridVisible: event.currentTarget.checked } })} />
                  Show the dots in the code area
                </label>
                <label class="field">
                  Google Fonts
                  <input placeholder="Nunito, Fredoka" value={look.fonts.google.join(", ")} onChange={(event) => replace({ ...look, fonts: { ...look.fonts, google: names(event.currentTarget.value) } })} />
                </label>
                <label class="field">
                  Fonts on the person's computer
                  <input placeholder="Verdana" value={look.fonts.system.join(", ")} onChange={(event) => replace({ ...look, fonts: { ...look.fonts, system: names(event.currentTarget.value) } })} />
                </label>
                <Choices<Look["menuBar"]["align"]> label="Menu bar items" value={look.menuBar.align} options={[{ id: "left", name: "Left" }, { id: "center", name: "Middle" }, { id: "right", name: "Right" }]} onChange={(align) => replace({ ...look, menuBar: { ...look.menuBar, align } })} />
              </>
            )}
          </div>
        </div>

      </div>
      {naming && (
        <Dialog title={edit ? "Save changes" : "Publish your theme"} onClose={() => setNaming(false)}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void publish();
            }}
          >
            <label class="field">
              Name
              <input required maxLength={100} value={draft.name} onInput={(event) => { setTouched(true); setDraft({ ...draft, name: event.currentTarget.value }); }} />
            </label>
            <label class="field">
              Description
              <textarea rows={3} maxLength={500} placeholder="Optional" value={draft.description} onInput={(event) => { setTouched(true); setDraft({ ...draft, description: event.currentTarget.value }); }} />
            </label>
            <Problem message={save.problem} />
            <div class="row">
              <button class="button main" disabled={save.busy}><Send size={17} aria-hidden />{edit ? "Save" : me ? "Publish" : "Sign in and publish"}</button>
              <button class="button" type="button" onClick={() => setNaming(false)}>Cancel</button>
            </div>
          </form>
        </Dialog>
      )}
    </main>
  );
}

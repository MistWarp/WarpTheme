import { useEffect, useRef, useState } from "preact/hooks";
import { Plus, Search } from "lucide-preact";
import { Select } from "../components/ModSelect";
import { GridWaiting, ThemeGrid } from "../components/ThemeCard";
import { Problem, useAction, useLoad, useTitle } from "../components/ui";
import { get } from "../lib/api";
import type { Theme } from "../lib/api";
import { navigate, usePlace } from "../lib/router";

const PAGE = 24;
const SORTS = [["likes", "Most liked"], ["newest", "Newest"], ["downloads", "Most used"], ["name", "A to Z"]];
const COLOURS = [["", "Any colour"], ["red", "Red"], ["orange", "Orange"], ["yellow", "Yellow"], ["green", "Green"], ["blue", "Blue"], ["purple", "Purple"], ["pink", "Pink"], ["grey", "Grey"]];
const BASES = [["", "Light and dark"], ["light", "Light"], ["dark", "Dark"], ["midnight", "Midnight"]];

interface Page {
  themes: Theme[];
  total: number;
}

export function Browse() {
  useTitle("");
  const { query } = usePlace();
  const sort = query.get("sort") ?? "likes";
  const color = query.get("color") ?? "";
  const base = query.get("base") ?? "";
  const words = query.get("q") ?? "";
  const [typed, setTyped] = useState(words);
  const more = useAction();
  const timer = useRef(0);

  const change = (name: string, value: string) => {
    const next = new URLSearchParams(location.search);
    if (value && !(name === "sort" && value === "likes")) next.set(name, value);
    else next.delete(name);
    navigate(next.size ? `/?${next}` : "/", true);
  };
  useEffect(() => setTyped(words), [words]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const search = new URLSearchParams({ sort, limit: String(PAGE) });
  for (const [name, value] of [["color", color], ["base", base], ["q", words]]) if (value) search.set(name, value);
  const list = useLoad<Page>(search.toString(), () => get<Page>(`/themes?${search}`));
  const filtered = Boolean(color || base || words);

  return (
    <main class="wide">
      <div class="head">
        <div>
          <h1>Themes</h1>
          <p class="dim">New looks for Scratch, MistWarp, TurboWarp and other mods.</p>
        </div>
        <a class="button main" href="/make"><Plus size={17} aria-hidden />Make a theme</a>
      </div>
      <form class="tools" role="search" onSubmit={(event) => event.preventDefault()}>
        <label class="search">
          <Search size={16} aria-hidden />
          <span class="unseen">Search by theme or creator</span>
          <input
            type="search"
            placeholder="Search by theme or creator"
            value={typed}
            onInput={(event) => {
              const value = event.currentTarget.value;
              setTyped(value);
              clearTimeout(timer.current);
              timer.current = window.setTimeout(() => change("q", value.trim()), 250);
            }}
          />
        </label>
        <Select label="Colour" value={color} options={COLOURS} onChange={(value) => change("color", value)} />
        <Select label="Interface" value={base} options={BASES} onChange={(value) => change("base", value)} />
        <Select label="Order" value={sort} options={SORTS} onChange={(value) => change("sort", value)} />
      </form>

      <Problem message={list.problem} retry={list.reload} />
      {!list.data && !list.problem && <GridWaiting />}
      {list.data && list.data.themes.length > 0 && <ThemeGrid themes={list.data.themes} />}
      {list.data && list.data.themes.length === 0 && (
        <div class="empty">
          <p>{filtered ? "No themes match that." : "There are no themes yet."}</p>
          {filtered ? <a class="button" href="/">Show every theme</a> : <a class="button main" href="/make">Make the first one</a>}
        </div>
      )}
      {list.data && list.data.themes.length < list.data.total && (
        <div class="more">
          <button
            class="button"
            disabled={more.busy}
            onClick={() =>
              more.run(async () => {
                const shown = list.data!.themes;
                const next = await get<Page>(`/themes?${search}&offset=${shown.length}`);
                const known = new Set(shown.map((theme) => theme.uuid));
                list.set({ total: next.total, themes: [...shown, ...next.themes.filter((theme) => !known.has(theme.uuid))] });
              })
            }
          >
            Show more
          </button>
          <span class="dim">{list.data.themes.length} of {list.data.total}</span>
          <Problem message={more.problem} />
        </div>
      )}
    </main>
  );
}

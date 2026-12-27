import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import shared from "../shared/mods.json";
import { editorVariables, styleVariables } from "../web/src/lib/editor-variables";
import { newLook } from "../web/src/lib/look";

const still = ["html", "css"].map((kind) => readFileSync(new URL(`../web/src/editor/editor.${kind}`, import.meta.url), "utf8")).join("");

test("a look sets every colour the still editor uses", () => {
  const set = editorVariables(newLook());
  const used = new Set([...still.matchAll(/var\(\s*--([\w-]+)/g)].map((found) => found[1]));
  expect([...used].filter((name) => !(name in set))).toEqual([]);
});

test("a wallpaper address can't leave the preview's style", () => {
  const look = newLook();
  look.wallpaper.url = 'https://example.com/a.png"), url("https://example.org/b.png';
  expect(editorVariables(look).wallpaper.match(/url\("/g)).toHaveLength(1);
});

const folder = new URL("../web/src/editor/", import.meta.url);
const others = readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
const partsOf = (id: string) => ["editor.html", "editor.css", "themed.css"].map((name) => new URL(`${id}/${name}`, folder)).filter((file) => existsSync(file)).map((file) => readFileSync(file, "utf8")).join("\n");

test("every editor a mod names is here, credited, and used", () => {
  const named = new Set(shared.mods.flatMap((mod) => ("still" in mod ? [mod.still] : [])));
  expect([...named].sort()).toEqual([...others].sort());
  const credits = readFileSync(new URL("SOURCES.md", folder), "utf8");
  for (const id of others) {
    expect(existsSync(new URL(`${id}/editor.css`, folder))).toBe(true);
    expect(credits).toMatch(new RegExp(`\\| \`${id}\` \\| https://.* https://.*GPL-3\\.0`));
  }
});

test("no still runs anything or loads anything from elsewhere", () => {
  for (const id of others) {
    const parts = partsOf(id);
    expect(parts).not.toMatch(/<(script|iframe|object|embed|link|style|video|audio|foreignObject)\b/i);
    expect(parts).not.toMatch(/<[^>]*\son\w+=/i);
    expect(parts).not.toMatch(/javascript:/i);
    expect(parts).not.toMatch(/(?:src|href)="(?!data:image\/|#)/);
    expect(parts).not.toMatch(/url\((?!(?:"|&quot;)?(?:data:|#|%23))/);
    expect(parts).not.toMatch(/@import/);
  }
});

/* The editors don't set these either. */
const unsetThere = /^(editorDarkMode-.*-filter|ui-text-primary-transparent)$/;

test("every colour a still uses is set by the theme or the still itself", () => {
  const look = newLook();
  const set = { ...editorVariables(look), ...styleVariables(look) };
  for (const id of others) {
    const parts = partsOf(id);
    const own = new Set([...parts.matchAll(/(?:^|[;{"\s])--([\w-]+)\s*:/g)].map((found) => found[1]));
    const used = new Set([...parts.matchAll(/var\(\s*--([\w-]+)\s*\)/g)].map((found) => found[1]));
    expect({ id, unset: [...used].filter((name) => !(name in set) && !own.has(name) && !unsetThere.test(name)) }).toEqual({ id, unset: [] });
  }
});

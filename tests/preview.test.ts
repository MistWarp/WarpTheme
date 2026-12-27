import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import shared from "../shared/mods.json";
import { editorVariables, siteVariables } from "../web/src/lib/editor-variables";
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

const tags = /^(a|article|aside|br|button|canvas|circle|clippath|defs|desc|div|ellipse|fecomponenttransfer|fecomposite|feflood|fefunca|fegaussianblur|fepointlight|fespecularlighting|femerge|femergenode|femorphology|filter|footer|form|g|header|h1|h2|h3|image|img|input|label|li|line|main|mask|nav|p|path|pattern|polygon|polyline|option|rect|section|select|span|svg|text|textarea|title|tspan|ul|use)$/;
/* What could run something or load something. */
const risky = /^(on.*|srcset|action|formaction|srcdoc|ping|background|poster|data)$/;

/* What's wrong with a still, if anything. */
function dangers(html: string, css: string) {
  const found: string[] = [];
  new HTMLRewriter()
    .on("*", {
      element(element) {
        if (!tags.test(element.tagName.toLowerCase())) found.push(`<${element.tagName}>`);
        for (const [name, value] of element.attributes) {
          if (risky.test(name.toLowerCase())) found.push(name);
          if (/^(src|href|xlink:href)$/i.test(name) && !/^(data:image\/|#|$)/.test(value)) found.push(`${name}=${value.slice(0, 60)}`);
        }
      },
    })
    .transform(html);
  const outside = `${html}\n${css}`.replaceAll("&quot;", '"').replace(/"data:image\/[^"]*"/g, '"#"').replace(/data:image\/[^\s"')]*/g, "#").replace(/xmlns(:\w+)?="[^"]*"/g, "");
  for (const [match] of outside.matchAll(/\w*:?\/\/[^\s*]{0,40}|@import|javascript:|url\("?(?!"?\)|#|"|%23)[^)]{0,40}/gi)) found.push(match);
  return found;
}

test("no still runs anything or loads anything from elsewhere", () => {
  for (const id of others) {
    const [html, ...css] = ["editor.html", "editor.css", "themed.css"].map((name) => new URL(`${id}/${name}`, folder)).map((file) => (existsSync(file) ? readFileSync(file, "utf8") : ""));
    expect({ id, found: dangers(html!, css.join("\n")) }).toEqual({ id, found: [] });
  }
  for (const bad of ['<img srcset="https://x/a.png 2x">', '<form action="/x"></form>', '<img alt="a>b" onerror="x()">', "<script></script>", '<a href="/x">x</a>', '<p style="background:url(&quot;a.png&quot;)">']) {
    expect({ bad, caught: dangers(bad, "").length > 0 }).toEqual({ bad, caught: true });
  }
  for (const bad of ['a{background:image-set("https://x/a.png" 1x)}', "a{background:url(a.png)}", 'a{background:url("//x/a.png")}', '@import "a.css";']) {
    expect({ bad, caught: dangers("", bad).length > 0 }).toEqual({ bad, caught: true });
  }
});

test("AmpMod's menu icons are black only where its own would be", () => {
  const icons = (base: "light" | "dark", text: string) => {
    const look = newLook();
    look.base = base;
    look.menuBar.text = text;
    return siteVariables(look)["menu-bar-icon-filter"];
  };
  expect([icons("light", "#111111"), icons("light", "#ffffff"), icons("dark", "#111111")]).toEqual(["invert(100%)", "none", "none"]);
});

/* The editors don't set these either. */
const unsetThere = /^(editorDarkMode-.*-filter|ui-text-primary-transparent)$/;

test("every colour a still uses is set by the theme or the still itself", () => {
  const look = newLook();
  const set = siteVariables(look);
  for (const id of others) {
    const parts = partsOf(id);
    const own = new Set([...parts.matchAll(/(?:^|[;{"\s])--([\w-]+)\s*:/g)].map((found) => found[1]));
    const used = new Set([...parts.matchAll(/var\(\s*--([\w-]+)\s*\)/g)].map((found) => found[1]));
    expect({ id, unset: [...used].filter((name) => !(name in set) && !own.has(name) && !unsetThere.test(name)) }).toEqual({ id, unset: [] });
  }
});

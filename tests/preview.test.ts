import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { editorVariables } from "../web/src/lib/editor-variables";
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

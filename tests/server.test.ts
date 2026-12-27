/* Runs the built server on a throwaway folder, with a stand-in for Rotur.
   bun test tests/server.test.ts, after the server and the web app are built. */

import { Database } from "bun:sqlite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { inflateSync } from "node:zlib";
import modData from "../shared/mods.json";
import plan from "../shared/picture.json";
import { editorVariables, styleVariables } from "../web/src/lib/editor-variables";
import { palette } from "../web/src/lib/look";
import { lookIn, mods, partsOf, waysFor } from "../web/src/lib/mods";
import type { Look } from "../web/src/lib/look";

const root = resolve(import.meta.dir, "..");
const binary = resolve(root, process.env.SERVER ?? "warp-theme");
const folder = mkdtempSync(join(tmpdir(), "scratch-theme-"));
const people: Record<string, { id: string; username: string }> = {
  ann: { id: "id-ann", username: "ann" },
  bob: { id: "id-bob", username: "Bob" },
  mist: { id: "id-mist", username: "mist" },
  // Someone can only send so many reports a day, so later tests have another.
  gil: { id: "id-gil", username: "gil" },
};
const SECRET = "a-stand-in-secret";
/* The stand-in's reports, and how it behaves: fine, down, failing after it has
   already taken a report, or refusing the person who sent it. */
const filed: any[] = [];
let mood: "fine" | "down" | "lost" | "stranger" | "refuse" | "limited" | "elsewhere" | "garbled" | "redirect" = "fine";
let unreadable = false;
let listReads = 0;
let posts = 0;
const elsewhere: string[] = [];
const wrongSecrets: string[] = [];

async function roturReports(request: Request, path: string) {
  if (request.headers.get("X-Rotur-Service-Secret") !== SECRET || request.headers.get("X-Rotur-App") !== "mistwarp") {
    wrongSecrets.push(path);
    return Response.json({ code: "service_secret_invalid" }, { status: 403 });
  }
  if (mood === "down") return Response.json({}, { status: 503 });
  if (mood === "limited") return Response.json({}, { status: 429 });
  if (mood === "elsewhere") return Response.json({ error: "no such page" }, { status: 404 });
  if (mood === "redirect") return Response.redirect(`http://localhost:${other.port}/`, 307);
  if (request.method === "GET") {
    listReads++;
    return unreadable ? new Response("{", { status: 200 }) : Response.json({ reports: filed.map((each) => ({ ...each, reporter: each.reporter && !each.direct ? { id: each.reporter } : null })) });
  }
  const body: any = await request.json();
  const [, id, action] = path.split("/").slice(-3);
  if (action === "resolve") {
    const report = filed.find((each) => each.id === id);
    if (!report) return Response.json({ error: "report not found" }, { status: 404 });
    if (report.status === "escalated") return Response.json({}, { status: 409 });
    Object.assign(report, { status: body.outcome, resolvedTimes: (report.resolvedTimes ?? 0) + 1 });
    return Response.json(report);
  }
  if (action === "escalate") {
    const report = filed.find((each) => each.id === id);
    if (report.escalated) return Response.json({}, { status: 409 });
    Object.assign(report, { status: "escalated", escalated: true, note: body.note });
    return Response.json(report);
  }
  posts++;
  if (mood === "refuse") return Response.json({ error: "target_user not found" }, { status: 404 });
  if (mood === "stranger" && body.reporter) return Response.json({ error: "reporter must be one of the app's users" }, { status: 400 });
  if (body.reporter && filed.some((each) => each.reporter === body.reporter && each.target_id === body.target_id && ["open", "escalated"].includes(each.status))) {
    return Response.json({}, { status: 409 });
  }
  const escalated = ["csea", "threat_to_life", "self_harm", "terrorism"].includes(body.category);
  const report = { ...body, id: `rotur-${filed.length + 1}`, status: escalated ? "escalated" : "open", escalated, outcome: "", resolved_by: null };
  filed.push(report);
  if (mood === "lost") return Response.json({}, { status: 502 });
  if (mood === "garbled") return new Response('{"report_', { status: 201 });
  return Response.json({ report_id: report.id, status: report.status, escalated }, { status: 201 });
}

/* Somewhere the secret must never go. */
const other = Bun.serve({
  port: 0,
  fetch(request) {
    elsewhere.push(request.headers.get("X-Rotur-Service-Secret") ?? "");
    return Response.json({});
  },
});
const rotur = Bun.serve({
  port: 0,
  fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/v2/apps/mistwarp/reports")) return roturReports(request, url.pathname);
    if (url.pathname !== "/validate") return Response.json({}, { status: 404 });
    const [app, name] = (url.searchParams.get("v") ?? "").split(":");
    const person = people[name];
    return Response.json(person && app === url.searchParams.get("key") ? { valid: true, ...person } : { valid: false });
  },
});

let next = 20000 + Math.floor(Math.random() * 20000);
const running: Bun.Subprocess[] = [];

async function start(data: string, wait = true, settings: Record<string, string> = {}) {
  const port = next++;
  const server = Bun.spawn([binary], {
    cwd: root,
    env: { ...process.env, PORT: String(port), DATA_DIR: data, APP_URL: "https://theme.example", ROTUR_API_URL: `http://127.0.0.1:${rotur.port}`, ROTUR_LOCAL_API_URL: `http://127.0.0.1:${rotur.port}`, ROTUR_SERVICE_SECRET: SECRET, REPORT_RETRY_MS: "200", ...settings, OLD_HOSTS: "old.example" },
    stdout: "ignore",
    stderr: "ignore",
  });
  running.push(server);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; wait && i < 100; i++) {
    if (await fetch(`${base}/api/health`).then((response) => response.ok, () => false)) break;
    await Bun.sleep(50);
  }
  return { base, server };
}

let base = "";
const tokens: Record<string, string> = {};
async function api(method: string, path: string, who = "", body?: unknown) {
  const form = body instanceof URLSearchParams;
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: { ...(who && { Authorization: `Bearer ${tokens[who]}` }), ...(body && !form ? { "Content-Type": "application/json" } : {}) },
    body: form ? body : body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, ...((await response.json()) as Record<string, any>) } as Record<string, any>;
}
const publish = async (who: string, themes: unknown[]) => (await api("POST", "/theme", who, { themes })) as { uuids: string[]; errors: string[]; status: number };
const read = async (id: string, who = "") => (await api("GET", `/theme?uuid=${id}`, who)).theme;

const full = {
  base: "dark",
  accent: { primary: "#ff3d9a" },
  gradient: { direction: 45, stops: [{ color: "#ff3d9a", position: 0 }, { color: "#ffb52e", position: 100 }] },
  menuBar: { text: "#101010", align: "center" },
  ui: { page: "#0b1b33", panel: "#203a6b", text: "#f4f7ff", workspace: "#10263f", palette: "#1a2f58" },
  blocks: { style: "three", colors: { motion: "#e63946" } },
  wallpaper: { url: "https://example.com/a.png", opacity: 0.5, darkness: 0.2, gridVisible: false },
  fonts: { system: ["Verdana"], google: ["Nunito"] },
};

beforeAll(async () => {
  base = (await start(join(folder, "main"))).base;
  for (const name of Object.keys(people)) tokens[name] = (await api("POST", `/auth?key=scratch-theme&v=scratch-theme:${name}`)).token;
});
afterAll(() => {
  running.forEach((server) => server.kill());
  rotur.stop(true);
  other.stop(true);
  rmSync(folder, { recursive: true, force: true });
});

test("sign-in takes a validator for this app only, under either of its names", async () => {
  expect(tokens.ann).toBeString();
  expect((await api("POST", "/auth?v=warptheme:ann")).username).toBe("ann");
  expect((await api("POST", "/auth?v=someone-else:ann")).status).toBe(401);
  expect((await api("POST", "/auth?key=someone-else&v=someone-else:ann")).status).toBe(400);
  expect((await api("GET", "/user")).user).toBeNull();
  expect((await api("GET", "/user", "ann")).user.username).toBe("ann");
  const token = (await api("POST", "/auth?v=warptheme:ann")).token;
  tokens.gone = token;
  await api("POST", "/logout", "gone");
  expect((await api("GET", "/user", "gone")).user).toBeNull();
});

test("a published look comes back whole", async () => {
  const { uuids } = await publish("ann", [{ name: "Full", description: "All of it", look: full }]);
  const theme = await read(uuids[0], "ann");
  expect(theme.mine).toBe(true);
  expect(theme.look).toMatchObject(full);
  expect((await read(uuids[0], "bob")).mine).toBe(false);
});

test("nothing in a look can end up as anything but colours, https addresses and font names", async () => {
  const { uuids } = await publish("ann", [
    {
      name: "</style><script>alert(1)</script>",
      look: {
        base: "neon",
        accent: { primary: "red;} body{display:none" },
        ui: { page: "url(https://x)", panel: "RebeccaPurple" },
        blocks: { style: "x", colors: { motion: "expression(1)", nope: "#ffffff" } },
        wallpaper: { url: 'https://x.example/a")} body{}' },
        fonts: { google: ['Nunito"; }', "Fredoka"] },
      },
    },
    { name: "Plain address", look: { ...full, wallpaper: { url: "javascript:alert(1)//x.png" } } },
  ]);
  const { look } = await read(uuids[0]);
  expect(look.base).toBe("light");
  expect(look.accent.primary).toMatch(/^#[0-9a-f]{6}$/);
  expect(look.ui).toEqual({ panel: "#663399" });
  expect(look.blocks).toEqual({ style: "three", colors: {} });
  expect(look.wallpaper.url).not.toMatch(/["')(\\]/);
  expect(look.fonts.google).toEqual(["Fredoka"]);
  expect((await read(uuids[1])).look.wallpaper.url).toBe("");
  const page = await fetch(`${base}/theme/${uuids[0]}`).then((response) => response.text());
  expect(page).not.toContain("<script>alert");
  const style = await fetch(`${base}/styles/${uuids[0]}/turbowarp.user.css`).then((response) => response.text());
  expect(style).not.toContain("body{");
});

test("the web app works out the same colours as the server", async () => {
  const looks: any[] = [full, { ...full, ui: {} }, { ...full, base: "light", ui: { panel: "#fff1d6" } }, { ...full, base: "midnight", ui: { text: "#ffcc00" } }, { ...full, base: "light", ui: { workspace: "#123456" }, menuBar: {} }];
  for (const primary of ["#ffee00", "#000000", "#808080", "#ffffff"]) for (const base of ["light", "dark"]) looks.push({ base, accent: { primary } });
  const { uuids } = await publish("ann", looks.map((look, i) => ({ name: `Colours ${i}`, look })));
  for (const id of uuids) {
    const theme = await read(id);
    expect(palette(theme.look as Look)).toEqual(theme.palette);
  }
});

// Previews never show the costume editor, so they leave its colours out.
test("previews of other editors set what their styles set", async () => {
  const looks = [full, { base: "light", accent: { primary: "#0fa3b1" } }, { base: "dark", accent: { primary: "#ffcc00" } }];
  const { uuids } = await publish("ann", looks.map((look, i) => ({ name: `Same ${i}`, look })));
  for (const uuid of uuids) {
    const style = await fetch(`${base}/styles/${uuid}/turbowarp.user.css`).then((response) => response.text());
    const root = style.slice(style.indexOf(":root {"), style.indexOf("}", style.indexOf(":root {")));
    const theirs = Object.fromEntries([...root.matchAll(/--([\w-]+): (.*?)(?: !important)?;/g)].filter(([, name]) => !name.startsWith("paint-")).map(([, name, value]) => [name, value]));
    expect(styleVariables((await read(uuid)).look)).toEqual(theirs);
  }
});

test("the files mods take read back as the same look", async () => {
  const { uuids } = await publish("ann", [{ name: "Round trip", look: full }]);
  const back = async (mod: string, format: string) => {
    const file = await fetch(`${base}/api/theme/download?uuid=${uuids[0]}&platform=${mod}&format=${format}`).then((response) => response.json());
    return (await api("POST", "/theme/detect-platform", "", file)) as { look: Look; platform: string; name: string };
  };
  const mistwarp = await back("mistwarp", "theme");
  expect(mistwarp.platform).toBe("mistwarp");
  expect(mistwarp.name).toBe("Round trip");
  expect(mistwarp.look).toMatchObject(full);
  const nitrobolt = await back("nitrobolt", "accent");
  expect(nitrobolt.look.accent.primary).toBe("#ff3d9a");
  expect(nitrobolt.look.gradient).toEqual(full.gradient);
  const scratch = await back("scratch", "scratch-addons");
  expect(scratch.look.ui).toMatchObject({ page: "#0b1b33", panel: "#203a6b", workspace: "#10263f" });
  expect(scratch.look.blocks.colors.motion).toBe("#e63946");
  expect((await api("POST", "/theme/detect-platform", "", { hello: 1 })).status).toBe(400);
});

test("Bilup's theme always has the colour stops it needs, and other files keep a plain accent", async () => {
  const { uuids } = await publish("ann", [{ name: "Plain", look: { accent: { primary: "#19c37d" } } }]);
  const accent = async (mod: string) =>
    (await fetch(`${base}/api/theme/download?uuid=${uuids[0]}&platform=${mod}&format=theme`).then((response) => response.json())).themes[0].accent;
  expect(await accent("bilup")).toEqual({
    colors: [{ color: "#19c37d", position: 0 }, { color: "#19c37d", position: 100 }],
    direction: 90,
    primaryColor: "#19c37d",
  });
  expect(await accent("mistwarp")).toEqual({ primaryColor: "#19c37d" });
});

test("AmpMod's file also sets its own colours addon, on a base whose menu bar words can be read", async () => {
  const looks = [full, { accent: { primary: "#4c1d95" } }, { accent: { primary: "#4c1d95" }, menuBar: { text: "#101010" } }];
  const { uuids } = await publish("ann", looks.map((look, i) => ({ name: `Amp ${i}`, look })));
  const addons = (id: string, mod: string) =>
    fetch(`${base}/api/theme/download?uuid=${id}&platform=${mod}&format=addons`).then((response) => response.json()).then((file) => file.addons);
  const amp = await addons(uuids[0], "ampmod");
  expect(amp["amp-customizable-colours"]).toEqual({
    enabled: true,
    settings: { base: "dark", accent: "#ff3d9a", menubar: "#ff3d9a", ui: "#0b1b33", workspace: "#10263f" },
  });
  expect(amp["editor-theme3"].settings["motion-color"]).toBe("#e63946");
  expect((await addons(uuids[1], "ampmod"))["amp-customizable-colours"].settings.base).toBe("light-classic");
  expect((await addons(uuids[2], "ampmod"))["amp-customizable-colours"].settings.base).toBe("light");
  expect(Object.keys(await addons(uuids[0], "turbowarp"))).toEqual(["editor-theme3"]);
});

test("every way the site offers has a file, and older links still have theirs", async () => {
  const { uuids } = await publish("ann", [{ name: "Every way", look: full }]);
  const before: Record<string, string[]> = {
    mistwarp: ["theme"], turbowarp: ["style", "addons"], "turbowarp-desktop": ["desktop-style", "addons"], scratch: ["scratch-addons"],
    penguinmod: ["style", "addons"], nitrobolt: ["accent", "style"], bilup: ["style", "addons"], astraeditor: ["style", "addons"],
    omniblocks: ["style", "addons"], "02engine": ["style", "addons"], ampmod: ["style", "addons"],
  };
  for (const [id, formats] of Object.entries(before))
    for (const format of new Set([...formats, ...mods.find((mod) => mod.id === id)!.formats])) {
      const path = format === "style" ? `/styles/${uuids[0]}/${id}.user.css` : `/api/theme/download?uuid=${uuids[0]}&platform=${id}&format=${format}`;
      expect([id, format, (await fetch(base + path)).status]).toEqual([id, format, 200]);
    }
  const usual = (id: string) => fetch(`${base}/api/theme/download?uuid=${uuids[0]}&platform=${id}`).then((response) => response.text());
  expect(await usual("turbowarp-desktop")).toStartWith(":root {");
  expect(await fetch(`${base}/api/theme/download?uuid=${uuids[0]}&platform=turbowarp-desktop&format=`).then((response) => response.text())).toStartWith(":root {");
  expect(JSON.parse(await usual("turbowarp")).addons).toBeDefined();
  expect(JSON.parse(await usual("bilup")).themes[0].name).toBe("Every way");
  expect(await fetch(`${base}/styles/${uuids[0]}/bilup.user.css`).then((response) => response.text())).toContain('domain("com.bilup.org"), domain("editor.bilup.org")');
});

test("an extension is only asked for when a theme has parts nothing built in takes", () => {
  const look = { ...full, layout: {} } as unknown as Look;
  const plain = { ...look, gradient: null, menuBar: { text: "", align: "left" }, ui: {}, blocks: { style: "three", colors: {} }, wallpaper: { ...look.wallpaper, url: "" }, fonts: { system: [], google: [] } } as Look;
  const ways = (id: string, of: Look) => waysFor(mods.find((mod) => mod.id === id)!, partsOf(of)).map(({ format, adds }) => [format, ...adds.map((entry) => entry.part)]);
  expect(ways("bilup", plain)).toEqual([["theme", "accent", "base"]]);
  expect(ways("ampmod", plain)).toEqual([["addons", "accent", "base"]]);
  expect(ways("nitrobolt", plain)).toEqual([["accent", "accent", "base"]]);
  expect(ways("turbowarp", plain)).toEqual([["style", "accent", "base"]]);
  expect(ways("nitrobolt", { ...plain, base: "midnight" })).toEqual([["accent", "accent"], ["style", "midnight"]]);
  const enough = (id: string) => waysFor(mods.find((mod) => mod.id === id)!, partsOf({ ...plain, gradient: look.gradient, wallpaper: look.wallpaper })).map((way) => way.enough);
  expect(enough("ampmod")).toEqual([true, true]);
  expect(waysFor(mods.find((mod) => mod.id === "turbowarp")!, partsOf(look)).map((way) => way.enough)).toEqual([true, false]);
  const words = { ...plain, menuBar: { text: "#ffcc00", align: "left" } } as Look;
  expect(ways("nitrobolt", words)).toEqual([["accent", "accent", "base"], ["style", "menuBarText"]]);
  const pale = { ...plain, accent: { primary: "#ffe066" } } as Look;
  expect(ways("ampmod", pale)).toEqual([["addons", "accent", "base"], ["style", "darkMenuBarText"]]);
  expect(ways("scratch", pale)).toEqual([["scratch-addons", "accent", "darkMenuBarText", "base"]]);
  const white = { ...pale, base: "dark", menuBar: { text: "#ffffff", align: "left" } } as Look;
  expect(partsOf(white).map((entry) => entry.part)).toContain("whiteMenuBarText");
  expect(ways("scratch", white)).toEqual([["scratch-addons", "accent", "base"]]);
  expect(ways("nitrobolt", white)).toEqual([["accent", "accent", "whiteMenuBarText", "base"]]);
  expect(lookIn(words, mods.find((mod) => mod.id === "scratch")!).menuBar.text).toBe("");
  const middle = { ...plain, ui: look.ui, menuBar: { text: "", align: "center" } } as Look;
  expect(waysFor(mods.find((mod) => mod.id === "bilup")!, partsOf(middle)).map((way) => way.enough)).toEqual([true, false]);
  expect(ways("bilup", look)).toEqual([["theme", "accent", "gradient", "menuBarText", "base", "wallpaper", "fonts", "layout"], ["addons", "blocks"], ["style", "interface"]]);
});

test("every mod says when it was last checked", () => {
  const note = readFileSync(join(root, "docs/mods.md"), "utf8");
  for (const mod of modData.mods) expect(note).toMatch(new RegExp(`^\\| ${mod.name} \\| \\d{4}-\\d\\d-\\d\\d \\|`, "m"));
});

test("each style is for its own mod, and only mods that take one have one", async () => {
  const { uuids } = await publish("ann", [{ name: "Style */ x", look: full }]);
  const style = await fetch(`${base}/styles/${uuids[0]}/penguinmod.user.css`).then((response) => response.text());
  expect(style).toContain('@-moz-document domain("studio.penguinmod.com")');
  expect(style.split("{").length).toBe(style.split("}").length);
  expect(style.slice(0, style.indexOf("==/UserStyle==")).split("*/").length).toBe(1);
  expect((await fetch(`${base}/styles/${uuids[0]}/scratch.user.css`)).status).toBe(400);
  expect((await fetch(`${base}/styles/${uuids[0]}/nothing.user.css`)).status).toBe(404);
});

test("a name can't add its own line to a style", async () => {
  const { uuids } = await publish("ann", [{ name: "Nice\u2028@updateURL https://evil.example/x.user.css\u2029\u0085\n.", look: full }]);
  const style = await fetch(`${base}/styles/${uuids[0]}/turbowarp.user.css`).then((response) => response.text());
  const names = style.split(/[\r\n\u0085\u2028\u2029]/).filter((line) => line.includes("evil.example"));
  expect(names.length).toBe(2);
  for (const line of names) expect(line).toMatch(/^@(name|description) /);
});

test("the cookie only makes changes from our own pages", async () => {
  const signIn = (origin: string) => fetch(`${base}/api/auth?key=scratch-theme&v=scratch-theme:ann`, { method: "POST", headers: { Origin: origin } });
  expect((await signIn("https://other.example")).headers.get("set-cookie")).toBeNull();
  const cookie = (await signIn("https://theme.example")).headers.get("set-cookie")!.split(";")[0];
  const change = (origin?: string) =>
    fetch(`${base}/api/theme`, { method: "POST", headers: { Cookie: cookie, "Content-Type": "text/plain", ...(origin && { Origin: origin }) }, body: JSON.stringify({ themes: [{ name: "Forged", look: full }] }) });
  expect((await change("https://sub.theme.example")).status).toBe(401);
  expect((await change()).status).toBe(401);
  expect((await change("https://theme.example")).status).toBe(200);
  expect(((await fetch(`${base}/api/user`, { headers: { Cookie: cookie } }).then((response) => response.json())) as any).user.username).toBe("ann");
});

test("one account can't pass 100 themes, even all at once", async () => {
  people.max = { id: "id-max", username: "max" };
  tokens.max = (await api("POST", "/auth?key=scratch-theme&v=scratch-theme:max")).token;
  const twenty = Array.from({ length: 20 }, (_, i) => ({ name: `Many ${i}`, look: full }));
  const statuses = await Promise.all(Array.from({ length: 8 }, () => publish("max", twenty).then((result) => result.status)));
  expect(statuses.filter((status) => status === 200).length).toBe(5);
  expect((await api("GET", "/user/themes?username=max")).themes.length).toBe(100);
  await api("DELETE", "/settings/user-data", "max");
});

test("wallpapers move to https, and one that can't be shared is said", async () => {
  const wall = (url: string) => ({ name: "Wall", platform: "mistwarp", themeJson: { accent: "blue", gui: "dark", blocks: "three", wallpaper: { url } } });
  const { uuids, warnings } = (await publish("ann", [wall("http://x.example/a.png"), wall("data:image/png;base64,AAAA")])) as any;
  expect((await read(uuids[0])).look.wallpaper.url).toBe("https://x.example/a.png");
  expect((await read(uuids[1])).look.wallpaper.url).toBe("");
  expect(warnings.length).toBe(1);
  expect((await api("POST", "/theme/detect-platform", "", wall("data:image/png;base64,AAAA").themeJson)).lostWallpaper).toBe(true);
  expect((await api("POST", "/theme/detect-platform", "", wall("https://x.example/a.png").themeJson)).lostWallpaper).toBe(false);
});

test("the old address gives plain accents with colour stops", async () => {
  const { uuids } = await publish("ann", [{ name: "Plain", look: { ...full, gradient: null } }]);
  const accent = (host?: string) =>
    fetch(`${base}/api/theme/download?uuid=${uuids[0]}&platform=mistwarp`, { headers: host ? { Host: host } : {} }).then(async (response) => ((await response.json()) as any).themes[0].accent);
  expect(await accent()).toEqual({ primaryColor: "#ff3d9a" });
  expect((await accent("old.example")).colors.map((stop: { color: string }) => stop.color)).toEqual(["#ff3d9a", "#ff3d9a"]);
});

test("only the author changes a theme, and only the author or an admin deletes it", async () => {
  const { uuids } = await publish("ann", [{ name: "Mine", look: full }, { name: "Also mine", look: full }]);
  const [first, second] = uuids;
  expect((await api("PUT", "/theme", "bob", { uuid: first, name: "Stolen" })).status).toBe(403);
  expect((await api("PUT", "/theme", "", { uuid: first, name: "Stolen" })).status).toBe(401);
  expect((await api("DELETE", `/theme?uuid=${first}`, "bob")).status).toBe(403);
  expect((await api("PUT", "/theme/name", "ann", { uuid: first, name: "Renamed", description: "" })).ok).toBe(true);
  const renamed = await read(first);
  expect(renamed.name).toBe("Renamed");
  expect(renamed.look).toMatchObject(full);
  expect((await api("DELETE", `/theme?uuid=${first}`, "ann")).ok).toBe(true);
  expect((await api("GET", `/theme?uuid=${first}`)).status).toBe(404);
  expect((await api("DELETE", `/theme?uuid=${second}`, "mist")).ok).toBe(true);
});

test("likes count once each and can be taken back", async () => {
  const { uuids } = await publish("ann", [{ name: "Liked", look: full }]);
  const rate = (who: string, rating: string) => api("POST", "/rate", who, new URLSearchParams({ uuid: uuids[0], rating }));
  expect((await rate("", "like")).status).toBe(401);
  expect(await rate("bob", "like")).toMatchObject({ likes: 1, myRating: "like" });
  expect(await rate("ann", "like")).toMatchObject({ likes: 2 });
  expect(await rate("bob", "like")).toMatchObject({ likes: 1, myRating: "" });
  expect((await api("GET", "/user/likes", "ann")).themes.map((theme: any) => theme.uuid)).toContain(uuids[0]);
  await Promise.all(Array.from({ length: 21 }, () => rate("bob", "like")));
  expect((await read(uuids[0])).likes).toBe(2);
});

test("a write that fails leaves the next one working", async () => {
  people.race = { id: "id-race", username: "race" };
  const signIn = async () => (tokens.race = (await api("POST", "/auth?key=scratch-theme&v=scratch-theme:race")).token);
  // An account deleted while it publishes: the theme has nobody to belong to.
  let failed = 0;
  for (let round = 0; round < 40; round++) {
    expect(await signIn()).toBeString();
    const results = await Promise.all([...Array(4)].map(() => publish("race", [{ name: "Brief", look: full }])).concat(api("DELETE", "/settings/user-data", "race") as any));
    failed += results.filter((result) => result.status === 500).length;
  }
  expect(failed).toBeGreaterThan(0);
  await signIn();
  const { uuids } = await publish("race", [{ name: "Still here", look: full }]);
  const rate = () => api("POST", "/rate", "race", new URLSearchParams({ uuid: uuids[0], rating: "like" }));
  expect((await rate()).likes).toBe(1);
  await api("DELETE", "/settings/user-data", "race");
});

test("sites may send a token, and looking at a theme from the old address isn't a download", async () => {
  const allowed = await fetch(`${base}/api/rate`, { method: "OPTIONS", headers: { Origin: "https://mistwarp.org", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization" } });
  expect(allowed.headers.get("access-control-allow-headers")?.toLowerCase()).toContain("authorization");
  expect(allowed.headers.get("access-control-allow-credentials")).toBeNull();
  const { uuids } = await publish("ann", [{ name: "Looked at", look: full }]);
  const get = (headers: Record<string, string>) => fetch(`${base}/api/theme/download?uuid=${uuids[0]}&platform=mistwarp`, { headers }).then((response) => response.text());
  await get({ Host: "old.example" });
  expect((await read(uuids[0])).downloads).toBe(0);
  await get({ Host: "old.example", Authorization: `Bearer ${tokens.bob}` });
  expect((await read(uuids[0])).downloads).toBe(1);
  await get({});
  expect((await read(uuids[0])).downloads).toBe(2);
});

test("themes are found by words, colour, interface and in pages", async () => {
  await publish("bob", [{ name: "Lime % soda", look: { ...full, base: "light", gradient: null, accent: { primary: "#55dd22" } } }]);
  const list = async (query: string) => (await api("GET", `/themes?${query}`)) as { themes: any[]; total: number };
  expect((await list("q=lime")).themes.map((theme) => theme.name)).toEqual(["Lime % soda"]);
  expect((await list("q=%25%20soda")).total).toBe(1);
  expect((await list("q=bob")).total).toBe(1);
  expect((await list("color=green&base=light")).themes.some((theme) => theme.name === "Lime % soda")).toBe(true);
  expect((await list("color=green&base=midnight")).themes.some((theme) => theme.name === "Lime % soda")).toBe(false);
  const all = await list("sort=name");
  const pages = [...(await list("sort=name&limit=3")).themes, ...(await list("sort=name&limit=200&offset=3")).themes];
  expect(pages.map((theme) => theme.uuid)).toEqual(all.themes.map((theme) => theme.uuid));
  // What MistWarp asks for: every theme works there.
  expect((await list("platform=mistwarp&sort=likes")).total).toBe(all.total);
});

async function until(what: string, check: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await Bun.sleep(50);
  }
  throw new Error(`waited too long: ${what}`);
}
const reportsOf = async (theme: string) => (await api("GET", "/admin/reports?status=all", "mist")).reports.filter((each: any) => each.themeUuid === theme);
const filedFor = (theme: string) => filed.filter((each) => each.target_id === `theme:${theme}`);
const report = (who: string, uuid: string, category = "sexual", reason = "The wallpaper") => api("POST", "/report", who, { uuid, category, reason });
const settle = (id: string, action: string) => api("POST", "/admin/report/resolve", "mist", { id, action });

test("admins see and settle reports, nobody else does", async () => {
  const { uuids } = await publish("bob", [{ name: "Bad", look: full }]);
  expect((await api("POST", "/report", "ann", { uuid: uuids[0], reason: "Rude name" })).ok).toBe(true);
  expect((await api("POST", "/report", "ann", { uuid: uuids[0], reason: "Again" })).status).toBe(400);
  expect((await api("GET", "/admin/reports", "ann")).status).toBe(403);
  const [found] = (await api("GET", "/admin/reports", "mist")).reports;
  expect(found.themeName).toBe("Bad");
  expect((await api("POST", "/admin/report/resolve", "bob", { id: found.id, action: "dismiss" })).status).toBe(403);
  expect((await settle(found.id, "delete-theme")).ok).toBe(true);
  expect((await api("GET", `/theme?uuid=${uuids[0]}`)).status).toBe(404);
});

test("a report reaches Rotur with what's needed to judge it later", async () => {
  const { uuids } = await publish("bob", [{ name: "Loud", description: "Two\nlines", look: full }]);
  expect((await report("ann", uuids[0], "nonsense")).status).toBe(400);
  expect((await report("ann", uuids[0], "other", "")).status).toBe(400);
  expect((await report("bob", uuids[0])).code).toBe("own_theme");
  await report("ann", uuids[0], "copyright", "I drew that");
  await until("the report to be filed", () => filedFor(uuids[0]).length === 1);
  const [sent] = filedFor(uuids[0]);
  expect(sent).toMatchObject({ target_type: "content", target_user: "id-bob", category: "other", reason: "Copyright or credit problem: I drew that", reporter: "id-ann" });
  await api("PUT", "/theme", "bob", { uuid: uuids[0], name: "Innocent", description: "", look: { base: "dark" } });
  for (const part of ["Loud", "Two lines", "https://example.com/a.png", `https://theme.example/theme/${uuids[0]}`, "Bob"]) expect(sent.snapshot).toContain(part);
  const { uuids: more } = await publish("bob", [{ name: "Quiet", look: full }]);
  await report("ann", more[0], "scam", "");
  await until("the second to be filed", () => filedFor(more[0]).length === 1);
  expect(filedFor(more[0])[0]).toMatchObject({ category: "scam", reason: "A scam" });
});

test("settling a report here settles it in Rotur, once", async () => {
  const { uuids } = await publish("bob", ["One", "Two", "Three", "Four"].map((name) => ({ name, look: full })));
  for (const id of uuids) await report("ann", id);
  await report("mist", uuids[1]);
  await until("all to be filed", () => uuids.every((id) => filedFor(id).length > 0) && filedFor(uuids[1]).length === 2);
  await until("that to be known here", async () => (await reportsOf(uuids[3]))[0].rotur === "filed");
  await settle((await reportsOf(uuids[0]))[0].id, "dismiss");
  await settle((await reportsOf(uuids[1]))[0].id, "delete-theme");
  await api("DELETE", `/theme?uuid=${uuids[2]}`, "mist");
  await api("DELETE", `/theme?uuid=${uuids[3]}`, "bob");
  await until("Rotur to hear", () => filedFor(uuids[2])[0].status === "resolved");
  expect(filedFor(uuids[0])[0].status).toBe("dismissed");
  expect(filedFor(uuids[1]).map((each) => each.status)).toEqual(["resolved", "resolved"]);
  // An author deleting the theme doesn't make the report go away.
  await Bun.sleep(500);
  expect(filedFor(uuids[3])[0].status).toBe("open");
  expect((await reportsOf(uuids[3]))[0]).toMatchObject({ status: "open", themeUp: false });
  expect([0, 1, 2].flatMap((i) => filedFor(uuids[i])).every((each) => each.resolvedTimes === 1)).toBe(true);
});

test("what's decided in Rotur shows here", async () => {
  const { uuids } = await publish("bob", ["Fine", "Not fine", "Urgent"].map((name) => ({ name, look: full })));
  await report("ann", uuids[0]);
  await report("ann", uuids[1]);
  await report("ann", uuids[2], "self_harm", "");
  await until("all to be filed", () => uuids.every((id) => filedFor(id).length === 1));
  await until("Rotur's staff to have the urgent one", async () => (await reportsOf(uuids[2]))[0].escalated);
  Object.assign(filedFor(uuids[0])[0], { status: "dismissed", resolved_by: { id: "id-mist" } });
  Object.assign(filedFor(uuids[1])[0], { status: "resolved" });
  await until("the first to be settled", async () => (await reportsOf(uuids[0]))[0].status === "resolved");
  expect((await reportsOf(uuids[0]))[0]).toMatchObject({ action: "dismiss", resolvedBy: "id-mist" });
  await until("the second to be noted", async () => (await reportsOf(uuids[1]))[0].rotur === "settled");
  // The theme is still up, so an admin still has to look.
  expect((await reportsOf(uuids[1]))[0].status).toBe("open");
  await settle((await reportsOf(uuids[1]))[0].id, "delete-theme");
  // Rotur's staff decide on theirs, whatever happens here.
  await settle((await reportsOf(uuids[2]))[0].id, "delete-theme");
  await Bun.sleep(500);
  expect(filedFor(uuids[1])[0].resolvedTimes).toBeUndefined();
  expect(filedFor(uuids[2])[0].status).toBe("escalated");
  expect((await reportsOf(uuids[2]))[0].status).toBe("resolved");
});

test("a report waits for Rotur, and is never filed twice", async () => {
  const { uuids } = await publish("bob", ["Down", "Lost", "Stranger", "Refused", "Limited"].map((name) => ({ name, look: full })));
  mood = "down";
  expect((await report("ann", uuids[0])).ok).toBe(true);
  await Bun.sleep(600);
  expect((await reportsOf(uuids[0]))[0].status).toBe("open");
  await settle((await reportsOf(uuids[0]))[0].id, "dismiss");
  mood = "limited";
  await report("ann", uuids[4]);
  await Bun.sleep(300);
  mood = "fine";
  await until("both to be filed", () => filedFor(uuids[0]).length + filedFor(uuids[4]).length === 2);
  await until("the first to be settled", () => filedFor(uuids[0])[0].status === "dismissed");

  // Rotur took it, but the answer never came.
  mood = "lost";
  await report("ann", uuids[1]);
  await until("it to arrive", () => filedFor(uuids[1]).length === 1);
  mood = "fine";
  await until("it to be found again", async () => (await reportsOf(uuids[1]))[0].rotur === "filed");
  await Bun.sleep(500);
  expect(filedFor(uuids[1]).length).toBe(1);

  mood = "stranger";
  await report("ann", uuids[2]);
  await until("it to be filed", () => filedFor(uuids[2]).length === 1);
  expect(filedFor(uuids[2])[0].reporter).toBeUndefined();

  mood = "refuse";
  await report("ann", uuids[3]);
  await until("it to be refused", async () => (await reportsOf(uuids[3]))[0].rotur === "refused");
  mood = "fine";
  expect((await reportsOf(uuids[3]))[0].status).toBe("open");
  expect(wrongSecrets).toEqual([]);
}, 30000);

test("one report Rotur can't be asked about doesn't hold up the rest", async () => {
  const { uuids } = await publish("bob", ["Unclear", "After it", "Garbled", "Elsewhere"].map((name) => ({ name, look: full })));
  mood = "lost";
  unreadable = true;
  await report("gil", uuids[0]);
  await until("it to arrive", () => filedFor(uuids[0]).length === 1);
  mood = "garbled";
  await report("gil", uuids[2]);
  await until("the garbled one to arrive", () => filedFor(uuids[2]).length === 1);
  // A 404 that isn't about the author says nothing about the report.
  mood = "elsewhere";
  await report("gil", uuids[3]);
  await Bun.sleep(400);
  mood = "fine";
  await report("gil", uuids[1]);
  await until("the later ones to be filed", () => filedFor(uuids[1]).length + filedFor(uuids[3]).length === 2);
  unreadable = false;
  await until("the unclear ones to be found", async () => (await Promise.all([uuids[0], uuids[2]].map(reportsOf))).every(([each]) => each.rotur === "filed"));
  expect([0, 1, 2, 3].map((i) => filedFor(uuids[i]).length)).toEqual([1, 1, 1, 1]);
}, 30000);

test("someone can't send more reports by removing their data, or without their name", async () => {
  people.eve = { id: "id-eve", username: "eve" };
  const { uuids } = await publish("bob", [{ name: "Target", look: full }]);
  let taken = 0;
  for (let i = 0; i < 25; i++) {
    tokens.eve = (await api("POST", "/auth?key=scratch-theme&v=scratch-theme:eve")).token;
    if ((await report("eve", uuids[0], "csea", "")).ok) taken++;
    await until("it to be filed", () => filedFor(uuids[0]).length > 0);
    await api("DELETE", "/settings/user-data", "eve");
  }
  await Bun.sleep(600);
  expect(taken).toBe(20);
  expect(filedFor(uuids[0]).map((each) => each.reporter)).toEqual(["id-eve"]);

  // One Rotur's staff still have, settled here and reported again.
  const { uuids: again } = await publish("bob", [{ name: "Again", look: full }]);
  await report("gil", again[0], "self_harm", "");
  await until("staff to have it", async () => (await reportsOf(again[0]))[0].escalated);
  await settle((await reportsOf(again[0]))[0].id, "dismiss");
  await report("gil", again[0], "self_harm", "");
  await until("both to share one", async () => (await reportsOf(again[0])).every((each: any) => each.rotur === "filed"));
  expect(filedFor(again[0]).length).toBe(1);
}, 60000);

test("a new report isn't settled along with the last one", async () => {
  const { uuids } = await publish("bob", [{ name: "Twice", look: full }]);
  mood = "down";
  await report("gil", uuids[0], "spam", "First");
  await settle((await reportsOf(uuids[0]))[0].id, "dismiss");
  await report("gil", uuids[0], "sexual", "Second");
  await Bun.sleep(400);
  mood = "fine";
  await until("both to be filed", () => filedFor(uuids[0]).length === 2);
  await Bun.sleep(600);
  expect(filedFor(uuids[0]).map((each) => [each.reason, each.status])).toEqual([["First", "dismissed"], ["Second", "open"]]);
  expect((await reportsOf(uuids[0])).map((each: any) => [each.reason, each.status]).sort()).toEqual([["First", "resolved"], ["Second", "open"]]);
  // An answer from something that isn't Rotur doesn't count as told.
  mood = "elsewhere";
  await settle((await reportsOf(uuids[0])).find((each: any) => each.reason === "Second").id, "dismiss");
  await Bun.sleep(500);
  mood = "fine";
  await until("Rotur to hear in the end", () => filedFor(uuids[0])[1].status === "dismissed");
});

test("an urgent report reaches Rotur's staff even when a milder one is open there", async () => {
  people.hal = { id: "id-hal", username: "hal" };
  const signIn = async () => (tokens.hal = (await api("POST", "/auth?key=scratch-theme&v=scratch-theme:hal")).token);
  await signIn();
  const { uuids } = await publish("bob", ["Mild then urgent", "Sent on Rotur"].map((name) => ({ name, look: full })));
  await report("hal", uuids[0], "spam", "");
  await until("the first to be filed", () => filedFor(uuids[0]).length === 1);
  await api("DELETE", "/settings/user-data", "hal");
  await signIn();
  await report("hal", uuids[0], "csea", "Look at the wallpaper");
  await until("staff to have it", () => filedFor(uuids[0])[0].escalated);
  expect(filedFor(uuids[0])).toHaveLength(1);
  expect(filedFor(uuids[0])[0].note).toBe("Reported again as csea: Look at the wallpaper");
  await until("that to show here", async () => (await reportsOf(uuids[0])).some((each: any) => each.category === "csea" && each.escalated));

  // Rotur doesn't say who sent this one, so there's nothing to share.
  filed.push({ id: "direct", target_id: `theme:${uuids[1]}`, reporter: "id-hal", direct: true, status: "open", snapshot: "" });
  const before = posts;
  await report("hal", uuids[1], "spam", "");
  await Bun.sleep(1200);
  expect(posts - before).toBe(1);
  expect(filedFor(uuids[1])).toHaveLength(1);
  expect((await reportsOf(uuids[1]))[0]).toMatchObject({ status: "open", rotur: "waiting" });
});

test("only admins removing a theme make Rotur be asked again", async () => {
  const { uuids } = await publish("bob", Array.from({ length: 10 }, (_, i) => ({ name: `Short lived ${i}`, look: { base: "dark" } })));
  await Bun.sleep(500);
  const before = listReads;
  await Promise.all(uuids.map((id) => api("DELETE", `/theme?uuid=${id}`, "bob")));
  await Bun.sleep(100);
  expect(listReads - before).toBeLessThan(5);
});

test("one press is one report, and nobody can send them without end", async () => {
  people.dan = { id: "id-dan", username: "dan" };
  tokens.dan = (await api("POST", "/auth?key=scratch-theme&v=scratch-theme:dan")).token;
  const uuids: string[] = [];
  for (let i = 0; i < 21; i++) uuids.push((await publish("dan", [{ name: `Many ${i}`, look: { base: "dark" } }])).uuids[0]);
  const twice = await Promise.all([report("bob", uuids[0]), report("bob", uuids[0]), report("bob", uuids[0])]);
  expect(twice.filter((each) => each.ok).length).toBe(1);
  await until("it to be filed", () => filedFor(uuids[0]).length === 1);
  for (const id of uuids.slice(1, 20)) expect((await report("bob", id)).ok).toBe(true);
  expect((await report("bob", uuids[20])).status).toBe(429);
  expect(filedFor(uuids[0]).length).toBe(1);
  await api("DELETE", "/settings/user-data", "dan");
}, 30000);

test("someone removing their data can't take a waiting report with them", async () => {
  people.cat = { id: "id-cat", username: "cat" };
  tokens.cat = (await api("POST", "/auth?key=scratch-theme&v=scratch-theme:cat")).token;
  const { uuids } = await publish("cat", [{ name: "Gone soon", look: full }]);
  mood = "down";
  await report("gil", uuids[0]);
  await api("DELETE", "/settings/user-data", "cat");
  expect((await reportsOf(uuids[0])).length).toBe(1);
  mood = "fine";
  await until("it to be filed", () => filedFor(uuids[0]).length === 1);
  await until("it to go from here", async () => (await reportsOf(uuids[0])).length === 0);
  expect(filedFor(uuids[0])[0].status).toBe("open");
});

test("reports from before they went to Rotur stay readable and are never sent", async () => {
  const data = mkdtempSync(join(folder, "older-"));
  const store = readFileSync(join(root, "src/store.osl"), "utf8");
  const old = new Database(join(data, "themes.db"));
  old.exec(store.slice(store.indexOf("`") + 1, store.indexOf("`", store.indexOf("`") + 1)));
  old.exec(`PRAGMA user_version = 1;
    INSERT INTO facts VALUES ('imported', '{}');
    INSERT INTO reports (id, theme_id, theme_name, theme_author, reporter_id, reporter_name, reason, created_at) VALUES ('report-old', 'gone', 'Old one', 'id-nobody', 'id-ann', 'ann', 'Rude', 1);`);
  old.close();
  const before = filed.length;
  const { base: address } = await start(data);
  const token = ((await fetch(`${address}/api/auth?key=scratch-theme&v=scratch-theme:mist`, { method: "POST" }).then((response) => response.json())) as any).token;
  const ask = (path: string, body?: unknown) =>
    fetch(`${address}/api${path}`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body) } as RequestInit).then((response) => response.json()) as Promise<any>;
  await Bun.sleep(500);
  expect((await ask("/admin/reports")).reports).toMatchObject([{ id: "report-old", reason: "Rude", rotur: "", snapshot: "", status: "open" }]);
  expect((await ask("/admin/report/resolve", { id: "report-old", action: "dismiss" })).ok).toBe(true);
  await Bun.sleep(500);
  expect((await ask("/admin/reports?status=all")).reports).toMatchObject([{ id: "report-old", status: "resolved", action: "dismiss" }]);
  expect(filed.length).toBe(before);
}, 30000);

test("someone removing their data keeps their waiting report, without their name", async () => {
  people.fay = { id: "id-fay", username: "fay" };
  tokens.fay = (await api("POST", "/auth?key=scratch-theme&v=scratch-theme:fay")).token;
  const { uuids } = await publish("bob", [{ name: "Still wrong", look: full }]);
  mood = "down";
  await report("fay", uuids[0]);
  await api("DELETE", "/settings/user-data", "fay");
  expect((await reportsOf(uuids[0]))[0]).toMatchObject({ reporter: "", reporterName: "" });
  mood = "fine";
  await until("it to be filed", () => filedFor(uuids[0]).length === 1);
  expect(JSON.stringify(filedFor(uuids[0]))).not.toContain("fay");
  await until("it to go from here", async () => (await reportsOf(uuids[0])).length === 0);
});

test("the service secret never leaves this machine", async () => {
  const { uuids: moved } = await publish("bob", [{ name: "Moved", look: full }]);
  mood = "redirect";
  await report("gil", moved[0]);
  await Bun.sleep(500);
  mood = "fine";
  expect(elsewhere).toEqual([]);
  await until("it to be filed after all", () => filedFor(moved[0]).length === 1);
  const before = filed.length + wrongSecrets.length;
  const main = base;
  for (const address of [`http://localhost.example:${rotur.port}`, `http://127.0.0.1:${rotur.port}/x`, `http://127.0.0.1:1@127.0.0.1:${rotur.port}`]) {
    base = (await start(mkdtempSync(join(folder, "secret-")), true, { ROTUR_LOCAL_API_URL: address })).base;
    for (const name of ["gil", "bob", "mist"]) tokens[`${name}-main`] = tokens[name];
    for (const name of ["gil", "bob", "mist"]) tokens[name] = (await api("POST", `/auth?key=scratch-theme&v=scratch-theme:${name}`)).token;
    const { uuids } = await publish("bob", [{ name: "Kept", look: full }]);
    await report("gil", uuids[0]);
    await Bun.sleep(400);
    expect((await reportsOf(uuids[0]))[0].rotur).toBe("waiting");
    for (const name of ["gil", "bob", "mist"]) tokens[name] = tokens[`${name}-main`];
    base = main;
  }
  expect(filed.length + wrongSecrets.length).toBe(before);
}, 30000);

test("the old address keeps its API and sends pages here", async () => {
  const old = (path: string) => fetch(`${base}${path}`, { headers: { Host: "old.example" }, redirect: "manual" });
  expect((await old("/api/themes")).status).toBe(200);
  const page = await old("/theme?uuid=abc");
  expect(page.status).toBe(301);
  expect(page.headers.get("location")).toBe("https://theme.example/theme?uuid=abc");
});

test("deleting your data takes your themes and likes and signs you out", async () => {
  tokens.bob2 = (await api("POST", "/auth?v=warptheme:bob")).token;
  const { uuids } = await publish("bob", [{ name: "Leaving", look: full }]);
  expect((await api("DELETE", "/settings/user-data", "bob")).ok).toBe(true);
  expect((await api("GET", `/theme?uuid=${uuids[0]}`)).status).toBe(404);
  expect((await api("GET", "/user", "bob2")).user).toBeNull();
});

/* What a link to a page shows, the way a chat app reads it: no scripts, and
   the tags' text with the escaping undone. */
async function linkTo(path: string) {
  const response = await fetch(base + path);
  const html = await response.text();
  const tags: Record<string, string> = {};
  const words = (value: string) => value.replace(/&#34;|&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  for (const [, name, value] of html.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]*)"/g)) tags[name] = words(value);
  tags.pageTitle = words(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "");
  tags.canonical = words(/<link rel="canonical" href="([^"]*)"/.exec(html)?.[1] ?? "");
  return { status: response.status, html, tags };
}
const picturePath = (tags: Record<string, string>) => tags["og:image"].replace("https://theme.example", "");

function pixelsOf(png: Buffer) {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const size = png[25] === 6 ? 4 : 3;
  const parts: Buffer[] = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) {
    if (png.toString("latin1", at + 4, at + 8) === "IDAT") parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  }
  const data = inflateSync(Buffer.concat(parts));
  const line = width * size;
  const out = Buffer.alloc(line * height);
  for (let y = 0; y < height; y++) {
    const filter = data[y * (line + 1)];
    for (let x = 0; x < line; x++) {
      const at = y * line + x;
      const left = x < size ? 0 : out[at - size];
      const up = y ? out[at - line] : 0;
      const corner = y && x >= size ? out[at - line - size] : 0;
      const near = [left, up, corner].map((value) => Math.abs(left + up - corner - value));
      const paeth = near[0] <= near[1] && near[0] <= near[2] ? left : near[1] <= near[2] ? up : corner;
      out[at] = data[y * (line + 1) + 1 + x] + [0, left, up, (left + up) >> 1, paeth][filter];
    }
  }
  return { width, height, at: (pixel: number) => out.subarray(pixel * size, pixel * size + 3) };
}

test("every page has its own title, description, address and picture before any script runs", async () => {
  const name = `<b>"Ann's" & co</b> 🌸`;
  const { uuids } = await publish("ann", [
    { name, description: `A "quoted" <script>alert(1)</script> theme\nwith two lines 🎨`, look: full },
    { name: "Plain", description: "", look: full },
    { name: "Long ".repeat(20).trim(), description: "Many different words in here, ".repeat(16), look: full },
  ]);
  const paths = ["/", "/make", "/supported-mods", "/me", "/reports", `/theme/${uuids[0]}`, `/theme/${uuids[1]}`, `/theme/${uuids[2]}`, "/by/ann", "/by/mist", "/theme/none", "/by/nobody", "/nothing/here"];
  const seen = new Set<string>();
  for (const path of paths) {
    const { status, html, tags } = await linkTo(path);
    const missing = ["/theme/none", "/by/nobody", "/nothing/here"].includes(path);
    expect(status, path).toBe(missing ? 404 : 200);
    expect(html, path).not.toMatch(/content=""|href=""|<title>\s*<|\{\{/);
    for (const tag of ["pageTitle", "description", "theme-color", "og:title", "og:description", "og:url", "og:image", "og:image:alt", "og:site_name", "og:type"]) expect(tags[tag], `${tag} of ${path}`).toBeTruthy();
    expect(tags).toMatchObject({ "twitter:card": "summary_large_image", "og:image:width": "1200", "og:image:height": "630", "og:image:type": "image/png" });
    expect(tags["og:url"]).toStartWith("https://theme.example/");
    expect(tags["og:image"]).toStartWith("https://theme.example/");
    expect(tags["og:description"]).toBe(tags.description);
    expect(tags["og:description"].length).toBeLessThanOrEqual(200);
    if (missing) {
      expect(tags.robots).toBe("noindex");
      continue;
    }
    expect(tags.canonical, path).toBe(tags["og:url"]);
    expect(seen.has(tags["og:title"]), `${path} shares a title`).toBe(false);
    seen.add(tags["og:title"]);
    const picture = await fetch(base + picturePath(tags));
    expect(picture.headers.get("content-type"), path).toBe("image/png");
    const bytes = Buffer.from(await picture.arrayBuffer());
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1200, 630]);
  }

  const { html, tags } = await linkTo(`/theme/${uuids[0]}`);
  expect(html).not.toContain("<b>");
  expect(html).not.toContain("<script>alert");
  expect(tags["og:title"]).toBe(`${name} by ann`);
  expect(tags["og:description"]).toBe('A "quoted" <script>alert(1)</script> theme with two lines 🎨');
  expect(tags["theme-color"]).toBe("#ff3d9a");
  expect(tags["og:url"]).toBe(`https://theme.example/theme/${uuids[0]}`);
  expect((await linkTo(`/theme/${uuids[1]}`)).tags["og:description"]).toBe("A theme by ann for MistWarp, TurboWarp, PenguinMod, Scratch and more.");
  const long = (await linkTo(`/theme/${uuids[2]}`)).tags;
  expect(long["og:title"]).toMatch(/^(Long )+Long… by ann$/);
  expect(long["og:description"]).toMatch(/[a-z]…$/);
  const have = (await api("GET", "/user/themes?username=ann")).themes.length;
  expect((await linkTo("/by/ANN")).tags).toMatchObject({ "og:title": "Themes by ann", "og:url": "https://theme.example/by/ann", description: `ann has shared ${have} themes for MistWarp, TurboWarp, PenguinMod, Scratch and more.` });
  expect((await linkTo("/by/mist")).tags.description).toBe("mist hasn't shared a theme yet.");
}, 60000);

test("a theme's picture has the colours its preview has", async () => {
  const looks = [
    full,
    { ...full, gradient: null, base: "light", ui: {}, wallpaper: { gridVisible: true }, blocks: { style: "high-contrast", colors: {} } },
    { ...full, gradient: null, base: "midnight", ui: { text: "#ffeedd" }, blocks: { style: "dark", colors: { motion: "#e63946", sensing: "#123456" } } },
  ];
  const index = pixelsOf(readFileSync(join(root, "shared/picture.png")));
  const { uuids } = await publish("ann", looks.map((look, i) => ({ name: `Look ${i}`, description: "", look })));
  for (const id of uuids) {
    const look = (await read(id)).look as Look;
    const wanted = editorVariables(look);
    const picture = pixelsOf(Buffer.from(await (await fetch(base + picturePath((await linkTo(`/theme/${id}`)).tags))).arrayBuffer()));
    const checked = new Set<string>();
    for (let pixel = 0; pixel < 1200 * 630; pixel += 1) {
      const place = index.at(pixel);
      const mix = plan.mixes[place[0] * 256 + place[1]];
      const name = plan.colours[mix[6]];
      if (mix.length !== 8 || mix[7] !== 255 || checked.has(name)) continue;
      if (name === "menu-bar-background" && look.gradient) continue;
      checked.add(name);
      const colour = name === "grid" && wanted.grid === "transparent" ? wanted.workspace : wanted[name];
      expect(`#${picture.at(pixel).toString("hex")}`, name).toBe(colour.slice(0, 7));
    }
    expect(checked.size).toBeGreaterThan(20);
    if (look.gradient) {
      const bar = plan.colours.indexOf("menu-bar-background");
      const row = Array.from({ length: 1200 }, (_, x) => 1200 * 3 + x).filter((pixel) => {
        const place = index.at(pixel);
        const mix = plan.mixes[place[0] * 256 + place[1]];
        return mix.length === 8 && mix[6] === bar && mix[7] === 255;
      });
      expect(picture.at(row[0]).toString("hex")).not.toBe(picture.at(row[row.length - 1]).toString("hex"));
    }
  }
}, 60000);

test("a theme's picture is drawn once, changes with the theme and goes with it", async () => {
  const pictures = () => readdirSync(join(folder, "main/pictures")).filter((name) => name.endsWith(".png"));
  const { uuids: [id] } = await publish("mist", [{ name: "Moving", description: "", look: full }]);
  const first = picturePath((await linkTo(`/theme/${id}`)).tags);
  const picture = await fetch(base + first);
  expect(picture.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  await api("PUT", "/theme", "mist", { uuid: id, name: "Renamed" });
  expect(picturePath((await linkTo(`/theme/${id}`)).tags)).toBe(first);

  await api("PUT", "/theme", "mist", { uuid: id, look: { ...full, accent: { primary: "#00aa55" }, gradient: null } });
  const second = picturePath((await linkTo(`/theme/${id}`)).tags);
  expect(second).not.toBe(first);
  const old = await fetch(base + first, { redirect: "manual" });
  expect(old.status).toBe(302);
  expect(old.headers.get("location")).toBe(`https://theme.example${second}`);
  expect((await fetch(base + second)).status).toBe(200);

  const file = (path: string) => path.split("/").pop()!;
  const settled = async (check: () => boolean) => {
    for (let i = 0; i < 100 && !check(); i++) await Bun.sleep(50);
    return check();
  };
  expect(await settled(() => pictures().includes(file(second)) && !pictures().includes(file(first)))).toBe(true);
  await api("DELETE", `/theme?uuid=${id}`, "mist");
  expect(await settled(() => !pictures().includes(file(second)))).toBe(true);
  expect((await fetch(base + second)).status).toBe(404);
}, 60000);

test("a picture that can't be kept fails without the failure being cached", async () => {
  const data = oldData("full");
  writeFileSync(join(data, "pictures"), "not a folder");
  const { base: at, server } = await start(data);
  const page = await (await fetch(`${at}/theme/t1`)).text();
  const picture = await fetch(at + /og:image" content="https:\/\/theme\.example([^"]+)/.exec(page)![1]);
  expect(picture.status).toBe(500);
  expect(picture.headers.get("cache-control") ?? "").not.toContain("max-age");
  server.kill();
});

test("themes from before pictures get theirs when the server starts", async () => {
  const data = oldData("pictures");
  const { base: at, server } = await start(data);
  for (let i = 0; i < 300 && !(existsSync(join(data, "pictures")) && readdirSync(join(data, "pictures")).filter((name) => name.endsWith(".png")).length === 2); i++) await Bun.sleep(50);
  expect(readdirSync(join(data, "pictures")).filter((name) => name.endsWith(".png"))).toHaveLength(2);
  expect((await fetch(`${at}/theme/t1`)).status).toBe(200);
  server.kill();
}, 20000);

function oldData(name: string) {
  const data = join(folder, name);
  for (const kind of ["themes", "users", "ratings", "downloads", "reports", "sessions"]) mkdirSync(join(data, kind), { recursive: true });
  const write = (path: string, value: unknown) => writeFileSync(join(data, path), JSON.stringify(value));
  write("users/u1.json", { id: "u1", username: "zed", createdAt: "2025-01-02T03:04:05Z" });
  write("themes/t1.json", { name: "Old", description: "From before", author: "u1", platform: "mistwarp", timestamp: 1735787045000, theme: { colors: { primary: "#123456", gradient: [{ color: "#123456", position: 0 }, { color: "#abcdef", position: 100 }], gradientDirection: 90 }, platformData: { mistwarp: { gui: "dark", blocks: "three" } } } });
  write("themes/t2.json", { name: "Oldest", author: "u1", platform: "mistwarp", timestamp: 1735787045000, theme: { accent: { colors: [{ color: "#112233", position: 0 }, { color: "#445566", position: 100 }], direction: 45 }, gui: "dark", blocks: "high-contrast", menuBarAlign: "center" } });
  write("ratings/t1.json", { userRatings: { u2: "like", u3: "dislike" } });
  write("downloads/t1.json", { downloads: ["u2", "", ""] });
  return data;
}

test("the first version's files come across once and stay where they are", async () => {
  const data = oldData("old");
  const before = readFileSync(join(data, "themes/t1.json"), "utf8");
  for (let round = 0; round < 2; round++) {
    const { base: at, server } = await start(data);
    const { theme } = (await fetch(`${at}/api/theme?uuid=t1`).then((response) => response.json())) as any;
    expect(theme).toMatchObject({ name: "Old", authorName: "zed", likes: 1, dislikes: 1, downloads: 3 });
    expect(theme.look).toMatchObject({ base: "dark", accent: { primary: "#123456" }, gradient: { direction: 90 } });
    const oldest = ((await fetch(`${at}/api/theme?uuid=t2`).then((response) => response.json())) as any).theme.look;
    expect(oldest).toMatchObject({ base: "dark", accent: { primary: "#112233" }, gradient: { direction: 45 }, blocks: { style: "high-contrast" }, menuBar: { align: "center" } });
    server.kill();
    await server.exited;
  }
  expect(readFileSync(join(data, "themes/t1.json"), "utf8")).toBe(before);
});

test("an old file that can't be read stops the start instead of losing the theme", async () => {
  const data = oldData("locked");
  chmodSync(join(data, "themes/t1.json"), 0);
  const { server } = await start(data, false);
  expect(await Promise.race([server.exited, Bun.sleep(8000).then(() => "still running")])).not.toBe("still running");
  chmodSync(join(data, "themes/t1.json"), 0o600);
  const { base: at } = await start(data);
  expect((await fetch(`${at}/api/theme?uuid=t1`)).status).toBe(200);
  expect(existsSync(join(data, "themes.db"))).toBe(true);
}, 20000);

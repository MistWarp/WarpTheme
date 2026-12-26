/* Runs the built server on a throwaway folder, with a stand-in for Rotur.
   bun test tests/server.test.ts, after the server and the web app are built. */

import { afterAll, beforeAll, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { palette } from "../web/src/lib/look";
import type { Look } from "../web/src/lib/look";

const root = resolve(import.meta.dir, "..");
const binary = resolve(root, process.env.SERVER ?? "warp-theme");
const folder = mkdtempSync(join(tmpdir(), "scratch-theme-"));
const people: Record<string, { id: string; username: string }> = {
  ann: { id: "id-ann", username: "ann" },
  bob: { id: "id-bob", username: "Bob" },
  mist: { id: "id-mist", username: "mist" },
};
const rotur = Bun.serve({
  port: 0,
  fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== "/validate") return Response.json({}, { status: 404 });
    const [app, name] = (url.searchParams.get("v") ?? "").split(":");
    const person = people[name];
    return Response.json(person && app === url.searchParams.get("key") ? { valid: true, ...person } : { valid: false });
  },
});

let next = 20000 + Math.floor(Math.random() * 20000);
const running: Bun.Subprocess[] = [];

async function start(data: string, wait = true) {
  const port = next++;
  const server = Bun.spawn([binary], {
    cwd: root,
    env: { ...process.env, PORT: String(port), DATA_DIR: data, APP_URL: "https://theme.example", ROTUR_API_URL: `http://127.0.0.1:${rotur.port}`, OLD_HOSTS: "old.example" },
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

test("admins see and settle reports, nobody else does", async () => {
  const { uuids } = await publish("bob", [{ name: "Bad", look: full }]);
  expect((await api("POST", "/report", "ann", { uuid: uuids[0], reason: "Rude name" })).ok).toBe(true);
  expect((await api("POST", "/report", "ann", { uuid: uuids[0], reason: "Again" })).status).toBe(400);
  expect((await api("GET", "/admin/reports", "ann")).status).toBe(403);
  const [report] = (await api("GET", "/admin/reports", "mist")).reports;
  expect(report.themeName).toBe("Bad");
  expect((await api("POST", "/admin/report/resolve", "bob", { id: report.id, action: "dismiss" })).status).toBe(403);
  expect((await api("POST", "/admin/report/resolve", "mist", { id: report.id, action: "delete-theme" })).ok).toBe(true);
  expect((await api("GET", `/theme?uuid=${uuids[0]}`)).status).toBe(404);
});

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

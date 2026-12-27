# Scratch Theme

Make, share and use themes for the Scratch editor and its mods. A theme is
kept once and turned into whatever each mod takes: a MistWarp theme, a Stylus
style, block colours for the addons, Scratch Addons settings and more.

`shared/mods.json` lists the mods and how each one takes a theme.
[docs/mods.md](docs/mods.md) says when each was last checked, and against what.

## Run it

You need [OSL](https://osl-lang.org) and [Bun](https://bun.sh).

```sh
cd web && bun install && bun run build && cd ..
osl run main.osl
```

The build goes to `public/`, which the server serves on port 5609. While
working on the web app, run `bun run dev` in `web/` beside the server.

| Setting | Default | |
| --- | --- | --- |
| `PORT` | `5609` | |
| `APP_URL` | `http://localhost:5609` | Its public address |
| `OLD_HOSTS` | `warptheme.mistium.com` | Hosts whose pages move to `APP_URL`; their API keeps answering |
| `DATA_DIR` | `data` | Holds `themes.db` and the themes' link pictures. Data files from WarpTheme are brought in the first time |
| `PUBLIC_DIR`, `SHARED_DIR` | `public`, `shared` | |
| `ROTUR_API_URL` | `https://api.rotur.dev` | |
| `ROTUR_LOCAL_API_URL` | `http://127.0.0.1:5602` | Rotur's API on this machine, for filing reports. Only a loopback address works |
| `ROTUR_SERVICE_SECRET` | | The secret Rotur's API shares with the services beside it. Reports wait here without it |
| `REPORT_RETRY_MS` | `60000` | How long until a report Rotur didn't take is tried again |
| `ADMIN_USERS` | `mist` | Rotur names, split by commas, who can remove any theme and settle reports |

## Tests

```sh
osl compile main.osl -o warp-theme
SERVER=$PWD/warp-theme bun test tests
```

## Editor previews

Previews are real editors, saved as still HTML and CSS in `web/src/editor`.
Cards and the maker show MistWarp's. A theme's page shows the editor of the
site picked there, named by `still` in `shared/mods.json`. When an editor's look
changes, take it again with `tools/capture-editor.mjs <mod>`. MistWarp keeps a
copy of its own in `src/components/theme-still`.

`web/src/editor/themed.css` and `styleVariables` in
`web/src/lib/editor-variables.ts` repeat what `src/exports.osl` puts in a style,
so change them together. A test compares the variables.

The stills belong to the projects they come from and keep their GPL-3.0 and
AGPL-3.0 licences. [SOURCES.md](web/src/editor/SOURCES.md) lists them. The rest
of this repository is MIT.

## Link pictures

A link to a theme shows the editor wearing it. The server works each picture
out from `shared/picture.png` and `shared/picture.json`, keeps it in
`DATA_DIR/pictures`, and draws the missing ones when it starts. After taking the
editor again, run `tools/capture-picture.ts` too.

## Reports

A report is saved here, then filed with Rotur under the official `mistwarp`
app, with the theme as it was at the time. If Rotur is down it's tried again
until it gets there. Settling a report at `/reports`, or removing the theme as
an admin, settles it in Rotur. What's decided in Rotur comes back within a
minute. `shared/reports.json` has the reasons people can pick and Rotur's
category for each. Reports from before 3.3.0 stay here and are never sent.

## API

Routes are under `/api` and answer any site. Reading needs no account.
Publishing, liking and reporting need a session: send a Rotur validator made
for `scratch-theme` to `POST /api/auth?key=scratch-theme&v=...`, then the token
it returns as `Authorization: Bearer <token>`.

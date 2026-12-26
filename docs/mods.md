# How each mod takes a theme

What `shared/mods.json` and the steps on a theme's page are based on. Each mod
was opened in a clean browser profile, given a file from this server by
following our own steps, and looked at again after a reload.

When you check a mod again, change its date here in the same commit.

| Mod | Last checked | Live version | Source read |
| --- | --- | --- | --- |
| MistWarp | 2026-12-26 | 3.53.0 | MistWarp/scratch-gui 90c0ba70b |
| TurboWarp | 2026-12-26 | page of 2026-12-26 | TurboWarp/scratch-gui 0c3d0c2 |
| TurboWarp Desktop | 2026-12-26 | 1.17.1 | TurboWarp/desktop e13c06d |
| Scratch | 2026-12-26 | Scratch Addons 1.45.2 | the released extension |
| PenguinMod | 2026-12-26 | page of 2026-12-25 | PenguinMod/penguinmod.github.io 66aaddb |
| NitroBolt | 2026-12-26 | not shown | Nitro-Bolt/scratch-gui ecdc672 |
| Bilup | 2026-12-26 | not shown | Bilup/scratch-gui 1eeeee8 |
| AstraEditor | 2026-12-26 | 1.2.9 | AstraEditor/AstraEditor 0731c1c |
| OmniBlocks | 2026-12-26 | page of 2026-12-26 | OmniBlocks/monorepo a3a300a |
| 02Engine | 2026-12-26 | not shown | 02engine/scratch-gui 5fca4b8 |
| AmpMod | 2026-12-26 | 0.4.7 | codeberg.org/ampmod/ampmod 6be8f34 |

## What each one does

**MistWarp.** A `?theme=` link opens an import screen. The file also goes in
through Settings, Custom themes, Import.

**TurboWarp, PenguinMod, OmniBlocks, 02Engine.** None takes a theme file.
Addons, Import settings takes the block colours. Everything else needs Stylus.

**TurboWarp Desktop.** Addons takes the block colours. `userstyle.css` in the
folder that Settings, Desktop Settings, Open User Data opens takes the rest,
after a restart.

**Scratch.** Has no themes to import. Scratch Addons takes the settings file,
but only once Confirm is pressed. It then restarts. It picks the menu bar's
text colour itself.

**NitroBolt.** The Accent Manager takes the accent file and adds it to the
Accent menu, where it has to be chosen. Dark mode is a switch in Settings.
There is no midnight, the menu bar's text is always white, and there is no
file for block colours.

**Bilup.** The editor is at com.bilup.org. editor.bilup.org is an older build
without custom themes. Settings, Custom themes, Import takes the MistWarp
theme file: light or dark, accent, gradient, wallpaper and fonts. It has no
place for a theme's own interface or block colours. The block colours go in
through Edit, Addons. An accent without colour stops turns `#ff6b6b`, so
Bilup's file always has them (`accentStops`). It reads no link to a theme.
Importing block colours, before or after the theme, makes it forget the
theme's menu bar text colour and pick black or white itself.

**AstraEditor.** Addons takes the block colours. Settings, Accent, Costom
(its spelling) sets one accent by hand. Everything else needs Stylus.

**AmpMod.** Addons is in the Settings menu. Its own addon,
`amp-customizable-colours`, takes light or dark, the accent, and the page,
code area and menu bar colours, so they go in the same file as the block
colours (`coloursAddon`). Panels and text keep AmpMod's colours, the menu
bar's text is only ever black or white, and there is no midnight, gradient or
wallpaper, so those need Stylus.

**Stylus.** Version 2.4.20 was used, on every mod with a `style`. Styles don't
carry fonts.

## Not listed

Unsandboxed, Snail IDE, DinosaurMod and LibreKitten have pages that answer,
but no theme has been tried in them. ElectraMod's source is archived.

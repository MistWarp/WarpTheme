/* How to get one theme into the mod a person uses. */

import type { ComponentChildren } from "preact";
import { Download, ExternalLink, Plug } from "lucide-preact";
import type { Theme } from "../lib/api";
import { useMod } from "../lib/choice";
import { carried, partsOf } from "../lib/mods";
import type { FormatId, Mod } from "../lib/mods";
import { ModSelect } from "./ModSelect";

function Away({ href, children }: { href: string; children: ComponentChildren }) {
  return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
}

interface Way {
  button: string;
  steps: ComponentChildren[];
}

/* The steps for one file in one mod, in the words of the mod's own menus. */
function wayOf(mod: Mod, format: FormatId): Way {
  const editor = <Away href={mod.editor}>{mod.name}</Away>;
  if (format === "accent")
    return {
      button: "Download the accent",
      steps: [<>In {editor}, go to Settings, Accent, Accent Manager.</>, "Open the Manage tab, press the dashed box and pick the file."],
    };
  if (format === "scratch-addons")
    return {
      button: "Download for Scratch Addons",
      steps: [
        <>Get <Away href="https://scratchaddons.com">Scratch Addons</Away> if you don't have it.</>,
        "In its settings, go to More Settings, Export and import settings, Import settings, and pick the file. Your other addons stay as they are.",
      ],
    };
  if (format === "addons")
    return {
      button: "Download the block colours",
      steps: [mod.editor === mod.home ? "Choose Addons in the menu bar." : <>In {editor}, choose Addons in the menu bar.</>, "Choose Import settings and pick the file. Your other addons stay as they are."],
    };
  if (format === "desktop-style")
    return {
      button: "Download the style",
      steps: [
        "In TurboWarp Desktop, press the ? at the top right, then Desktop Settings, then Open User Data.",
        <>Put <code>userstyle.css</code> in the folder it opens.</>,
        "Close every TurboWarp Desktop window and open it again.",
      ],
    };
  if (format === "style")
    return {
      button: "Install the style",
      steps: [<>Get <Away href="https://add0n.com/stylus.html">Stylus</Away>, a free browser extension, if you don't have it.</>, <>Install the style, then open {editor}. It's already themed.</>],
    };
  return { button: "Download the theme", steps: [<>In {editor}, go to Settings, Custom themes, Import, and pick the file.</>] };
}

const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words.at(-1)}`);

export function UseIt({ theme }: { theme: Theme }) {
  const mod = useMod();
  const has = carried(mod);
  const parts = partsOf(theme.look);
  const lost = parts.filter((entry) => !has.has(entry.part)).map((entry) => entry.name.toLowerCase());
  // Block colours are a second file in most mods, so only when there are any.
  const formats = mod.formats.filter((format) => format !== "addons" || parts.some((entry) => entry.part === "blocks"));
  const address = (format: FormatId) =>
    format === "style" ? `/styles/${theme.uuid}/${mod.id}.user.css` : `/api/theme/download?uuid=${theme.uuid}&platform=${mod.id}&format=${format}`;
  return (
    <section class="use">
      <h2><Plug size={19} aria-hidden />Use it in</h2>
      <ModSelect />
      {lost.length > 0 && <p class="dim">{mod.name} can't show this theme's {list(lost)}.</p>}
      {mod.tryUrl ? (
        <>
          <a class="button main" href={mod.tryUrl.replace("{DOWNLOAD_URL}", encodeURIComponent(new URL(address("theme"), location.origin).href))} target="_blank" rel="noreferrer">
            <ExternalLink size={17} aria-hidden />Open in {mod.name}
          </a>
          <p class="dim">Or <a href={address("theme")}>download the file</a> and import it in Settings, Custom themes.</p>
        </>
      ) : (
        formats.flatMap((format, i) => {
          const way = wayOf(mod, format);
          const style = format === "style";
          return [
            <a key={format} class={i === 0 ? "button main" : "button"} href={address(format)} target={style ? "_blank" : undefined} rel="noreferrer">
              {style ? <ExternalLink size={17} aria-hidden /> : <Download size={17} aria-hidden />}{way.button}
            </a>,
            <ol key={`${format} steps`}>{way.steps.map((step, n) => <li key={n}>{step}</li>)}</ol>,
          ];
        })
      )}
    </section>
  );
}

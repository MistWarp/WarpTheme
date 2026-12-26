/* How to get one theme into the mod a person uses. */

import type { ComponentChildren } from "preact";
import { Download, ExternalLink, Plug } from "lucide-preact";
import type { Theme } from "../lib/api";
import { useMod } from "../lib/choice";
import { partsOf, waysFor } from "../lib/mods";
import type { FormatId, Mod, NamedPart } from "../lib/mods";
import { ModSelect } from "./ModSelect";

function Away({ href, children }: { href: string; children: ComponentChildren }) {
  return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
}

interface Way {
  button: string;
  steps: ComponentChildren[];
  note?: ComponentChildren;
}

/* The steps for one file in one mod, in the words of the mod's own menus. */
function wayOf(mod: Mod, format: FormatId, theme: Theme): Way {
  const editor = <Away href={mod.editor}>{mod.name}</Away>;
  if (format === "accent")
    return {
      button: "Download the accent",
      steps: [
        <>In {editor}, go to Settings, Accent, Accent Manager.</>,
        "Open the Manage tab, press the dashed box and pick the file.",
        `Close it, go to Settings, Accent again and choose ${theme.name}.`,
        ...(theme.look.base === "dark" ? ["If the editor is light, choose Switch To Dark Mode in Settings."] : []),
      ],
    };
  if (format === "scratch-addons")
    return {
      button: "Download for Scratch Addons",
      steps: [
        <>Get <Away href="https://scratchaddons.com">Scratch Addons</Away> if you don't have it.</>,
        "In its settings, go to More Settings, Export and import settings, Import settings, and pick the file.",
        "Press Confirm. Scratch Addons restarts, and your other addons stay as they are.",
      ],
    };
  if (format === "addons")
    return {
      button: mod.carries?.addons ? "Download the settings file" : "Download the block colours",
      steps: [
        mod.addonsMenu ? <>In {editor}, go to {mod.addonsMenu}, Addons.</> : <>In {editor}, choose Addons in the menu bar.</>,
        "Choose Import settings and pick the file. Your other addons stay as they are.",
      ],
      note: mod.id === "bilup" && theme.look.menuBar.text && `With these in, ${mod.name} picks its own menu bar text colour.`,
    };
  if (format === "desktop-style")
    return {
      button: "Download the style",
      steps: [
        "In TurboWarp Desktop, go to Settings, Desktop Settings, Open User Data.",
        <>Put <code>userstyle.css</code> in the folder it opens.</>,
        "Close every TurboWarp Desktop window and open it again.",
      ],
    };
  if (format === "style")
    return {
      button: "Install the style",
      steps: [<>Get <Away href="https://add0n.com/stylus.html">Stylus</Away>, a free browser extension, if you don't have it.</>, <>Install the style, then open {editor}. It's already themed.</>],
      note: mod.id === "astraeditor" && (
        <>To set only the accent without Stylus, go to Settings, Accent, Costom (as {mod.name} spells it), put in <code>{theme.look.accent.primary}</code> as the theme colour and press Apply.</>
      ),
    };
  return {
    button: "Download the theme",
    steps: [<>In {editor}, go to Settings, Custom themes, Import, and pick the file.</>, `Press ${theme.name} in the list to use it.`],
  };
}

const list = (words: string[], last: string) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} ${last} ${words.at(-1)}`);
const named = (parts: NamedPart[], last: string) => list(parts.map((entry) => entry.name.toLowerCase()), last);

export function UseIt({ theme }: { theme: Theme }) {
  const mod = useMod();
  const parts = partsOf(theme.look);
  const ways = waysFor(mod, parts);
  const lost = parts.filter((entry) => !ways.some((way) => way.adds.includes(entry)));
  const address = (format: FormatId) =>
    format === "style" ? `/styles/${theme.uuid}/${mod.id}.user.css` : `/api/theme/download?uuid=${theme.uuid}&platform=${mod.id}&format=${format}`;
  return (
    <section class="use">
      <h2><Plug size={19} aria-hidden />Use it in</h2>
      <ModSelect />
      {lost.length > 0 && <p class="dim">{mod.name} can't show this theme's {named(lost, "or")}.</p>}
      {mod.tryUrl ? (
        <>
          <a class="button main" href={mod.tryUrl.replace("{DOWNLOAD_URL}", encodeURIComponent(new URL(address("theme"), location.origin).href))} target="_blank" rel="noreferrer">
            <ExternalLink size={17} aria-hidden />Open in {mod.name}
          </a>
          <p class="dim">Or <a href={address("theme")}>download the file</a> and import it in Settings, Custom themes.</p>
        </>
      ) : (
        ways.map(({ format, adds, enough }, i) => {
          const way = wayOf(mod, format, theme);
          const style = format === "style";
          return (
            <div key={format} class="way">
              {ways.length > 1 && <h3>For the {named(adds, "and")}</h3>}
              <a class={i === 0 ? "button main" : "button"} href={address(format)} target={style ? "_blank" : undefined} rel="noreferrer">
                {style ? <ExternalLink size={17} aria-hidden /> : <Download size={17} aria-hidden />}{way.button}
              </a>
              <ol>{way.steps.map((step, n) => <li key={n}>{step}</li>)}</ol>
              {i > 0 && enough && <p class="dim">This brings the {named(ways.slice(0, i).flatMap((each) => each.adds), "and")} too, so it's enough by itself.</p>}
              {way.note && <p class="dim">{way.note}</p>}
            </div>
          );
        })
      )}
    </section>
  );
}

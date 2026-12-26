/* The mods themes work in, how each takes one and what it leaves out. */

import { ModIcon } from "../components/ModSelect";
import { useTitle } from "../components/ui";
import { carried, mods, PART_NAMES } from "../lib/mods";
import type { FormatId } from "../lib/mods";

const HOW: Record<FormatId, string> = {
  theme: "Opens straight from the theme's page",
  accent: "Accent file",
  style: "Stylus, a browser extension",
  "desktop-style": "Style file",
  addons: "block colours through Addons",
  "scratch-addons": "Scratch Addons",
};

export function Guide() {
  useTitle("Supported mods");
  return (
    <main class="wide">
      <h1>Supported mods</h1>
      <p class="dim">Every theme works in all of these. Its page has the steps for the one you use.</p>
      <table>
        <thead><tr><th scope="col">Mod</th><th scope="col">How a theme gets in</th><th scope="col">What it leaves out</th></tr></thead>
        <tbody>
          {mods.map((mod) => {
            const has = carried(mod);
            const lost = PART_NAMES.filter((entry) => !has.has(entry.part)).map((entry) => entry.name);
            return (
              <tr key={mod.id}>
                <th scope="row"><a href={mod.home} target="_blank" rel="noreferrer"><ModIcon id={mod.id} />{mod.name}</a></th>
                <td>{mod.formats.map((format) => HOW[format]).join(", and ")}</td>
                <td class="dim"><span class="phone">Leaves out: </span>{lost.length > 0 ? lost.join(", ") : "Nothing"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </main>
  );
}

import { fromHsl } from "./colour";
import { newLook, shades } from "./look";
import type { Look } from "./look";

const between = (low: number, high: number) => low + Math.random() * (high - low);
const oneOf = <T,>(items: T[]) => items[Math.floor(Math.random() * items.length)];

/* A new look whose colours go together: one hue for the surfaces, and an
   accent beside it, across from it or a third of the way round. */
export function surprise(): Look {
  const hue = between(0, 360);
  const accentHue = hue + oneOf([0, 30, -30, 120, 180, 210]);
  const dark = Math.random() < 0.6;
  const tint = between(0.12, 0.45);
  const accent = fromHsl(accentHue, between(0.55, 0.9), dark ? between(0.55, 0.65) : between(0.4, 0.5));
  const next = accentHue + oneOf([40, -40, 70, 150]);
  const surface = (l: number, s = tint) => fromHsl(hue, s, l);
  return {
    ...newLook(),
    base: dark ? "dark" : "light",
    accent: shades(accent),
    gradient: Math.random() < 0.65 ? { direction: oneOf([90, 90, 120, 60]), stops: [{ color: accent, position: 0 }, { color: fromHsl(next, 0.75, dark ? 0.6 : 0.48), position: 100 }] } : null,
    ui: dark
      ? { page: surface(0.08), panel: surface(0.13), text: surface(0.93, 0.3), workspace: surface(0.1), palette: surface(0.15) }
      : { page: surface(0.9), panel: surface(0.985), text: surface(0.22), workspace: surface(0.96), palette: surface(0.985) },
  };
}

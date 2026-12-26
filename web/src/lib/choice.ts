/* The mod the person uses. Previews and instructions follow it. */

import { useEffect, useState } from "preact/hooks";
import { modNamed, mods } from "./mods";
import type { Mod } from "./mods";

const KEY = "scratch-theme:mod";
const listeners = new Set<(mod: Mod) => void>();

function read(): Mod {
  try {
    return modNamed(localStorage.getItem(KEY) ?? "") ?? mods[0];
  } catch {
    return mods[0];
  }
}

export function chooseMod(id: string) {
  const mod = modNamed(id);
  if (!mod) return;
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* Storage can be off. The choice then lasts until the page closes. */
  }
  listeners.forEach((listener) => listener(mod));
}

export function useMod(): Mod {
  const [mod, setMod] = useState(read);
  useEffect(() => {
    listeners.add(setMod);
    return () => void listeners.delete(setMod);
  }, []);
  return mod;
}

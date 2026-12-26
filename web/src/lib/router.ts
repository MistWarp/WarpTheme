/* The address bar. Links are plain <a href> and the app catches clicks on
   them, so they open in new tabs and read as links everywhere. */

import { useEffect, useState } from "preact/hooks";

function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

const listeners = new Set<() => void>();
let leaving: (() => boolean) | null = null;

/* A page with unsaved work can ask before someone leaves it. */
export function guardLeaving(check: (() => boolean) | null) {
  leaving = check;
}

export function navigate(href: string, replace = false) {
  if (href === location.pathname + location.search) return;
  if (!replace && leaving && !leaving()) return;
  if (replace) history.replaceState(null, "", href);
  else {
    history.pushState(null, "", href);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  listeners.forEach((listener) => listener());
}

export interface Place {
  parts: string[];
  query: URLSearchParams;
}

const here = (): Place => ({
  parts: location.pathname.split("/").filter(Boolean).map(decode),
  query: new URLSearchParams(location.search),
});

export function usePlace(): Place {
  const [place, setPlace] = useState(here);
  useEffect(() => {
    const update = () => setPlace(here());
    listeners.add(update);
    window.addEventListener("popstate", update);
    return () => {
      listeners.delete(update);
      window.removeEventListener("popstate", update);
    };
  }, []);
  return place;
}

/* Same-origin link clicks change the page instead of loading it. */
export function catchLinks(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const anchor = (event.target as Element | null)?.closest?.("a");
  if (!anchor || anchor.target || anchor.hasAttribute("download")) return;
  const url = new URL(anchor.href, location.href);
  if (url.origin !== location.origin || /^\/(api|styles)\//.test(url.pathname)) return;
  if (url.hash && url.pathname === location.pathname) return;
  event.preventDefault();
  navigate(url.pathname + url.search);
}

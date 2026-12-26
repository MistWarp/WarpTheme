import type { Look } from "./look";

export interface Theme {
  uuid: string;
  name: string;
  description: string;
  author: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
  look: Look;
  likes: number;
  dislikes: number;
  downloads: number;
  mine?: boolean;
  myRating?: string;
}

export interface Report {
  id: string;
  themeUuid: string;
  themeName: string;
  /* Whether the theme is still on the site. */
  themeUp: boolean;
  reporterName: string;
  category: string;
  reason: string;
  /* The theme as it was when reported. Empty on the oldest reports. */
  snapshot: string;
  createdAt: number;
  status: "open" | "resolved";
  action: "" | "dismiss" | "delete-theme" | "rotur";
  resolvedAt: number;
  /* How far it got with Rotur. Empty on reports from before they went there. */
  rotur: "" | "waiting" | "sending" | "filed" | "settled" | "refused";
  /* Whether Rotur's own staff have it. */
  escalated: boolean;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const signedOut = new Set<() => void>();
export const onSignedOut = (listener: () => void) => void signedOut.add(listener);

const sentence = (text: string) => {
  const capital = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(capital) ? capital : `${capital}.`;
};

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const form = body instanceof URLSearchParams;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers: body && !form ? { "Content-Type": "application/json" } : undefined,
      body: form ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Scratch Theme can't be reached. Check your connection and try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    if (response.status === 401) signedOut.forEach((listener) => listener());
    throw new ApiError(response.status, sentence(String(data?.error ?? "Something went wrong. Try again")));
  }
  return data as T;
}

export const get = <T>(path: string) => call<T>("GET", path);

export const like = (theme: string) =>
  call<{ likes: number; dislikes: number; myRating: string }>("POST", "/rate", new URLSearchParams({ uuid: theme, rating: "like" }));

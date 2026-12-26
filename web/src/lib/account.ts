/* Who's signed in. rotur.dev signs the person in and gives the page a token,
   the token makes a validator, the server checks it with Rotur and answers
   with its own session cookie. The page keeps nothing. */

import { useEffect, useState } from "preact/hooks";
import { handleAuthRedirect, performAuth } from "rotur-sdk";
import { call, get, onSignedOut } from "./api";

export interface Me {
  username: string;
  admin: boolean;
}

/* undefined until the first answer, null when signed out. */
let current: Me | null | undefined;
const listeners = new Set<(me: Me | null | undefined) => void>();
function set(me: Me | null) {
  current = me;
  listeners.forEach((listener) => listener(me));
}
onSignedOut(() => set(null));

async function openSession(token: string) {
  const made = await fetch("https://api.rotur.dev/v2/validators", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ key: "scratch-theme" }),
  });
  const minted = await made.json().catch(() => null);
  if (!made.ok || !minted?.validator) throw new Error(String(minted?.error ?? "Rotur didn't accept this sign-in. Try again."));
  const session = await call<{ username: string; isAdmin: boolean }>("POST", `/auth?key=scratch-theme&v=${encodeURIComponent(minted.validator)}`);
  set({ username: session.username, admin: session.isAdmin });
}

export async function signIn() {
  const result = await performAuth({ requires: ["validators:generate"] });
  if (!result.token) throw new Error("Rotur didn't sign you in. Try again.");
  await openSession(result.token);
}

/* A sign-in that went to rotur.dev in this tab finishes when it comes back. */
export async function start() {
  const returned = await handleAuthRedirect().catch(() => null);
  if (returned?.token) return openSession(returned.token).catch(() => set(null));
  try {
    const data = await get<{ user: { username: string } | null; isAdmin: boolean }>("/user");
    set(data.user && { username: data.user.username, admin: data.isAdmin });
  } catch {
    set(null);
  }
}

export async function signOut() {
  await call("POST", "/logout");
  set(null);
}

export const forgetMe = () => set(null);

export function useMe() {
  const [me, setMe] = useState(current);
  useEffect(() => {
    listeners.add(setMe);
    setMe(current);
    return () => void listeners.delete(setMe);
  }, []);
  return me;
}

/* Signs in first when needed. false when the person closed the window. */
export async function ensureSignedIn(): Promise<boolean> {
  if (current) return true;
  try {
    await signIn();
    return true;
  } catch (error) {
    if ((error as { code?: string }).code === "cancelled") return false;
    throw error;
  }
}

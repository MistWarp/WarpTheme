import { useState } from "preact/hooks";
import { Heart, LogIn, LogOut, Palette, Pencil, Plus, Trash2 } from "lucide-preact";
import { GridWaiting, ThemeGrid } from "../components/ThemeCard";
import { Avatar, Dialog, Problem, useAction, useLoad, useTitle } from "../components/ui";
import { forgetMe, signIn, signOut, useMe } from "../lib/account";
import { call, get } from "../lib/api";
import type { Theme } from "../lib/api";
import { navigate } from "../lib/router";
import { DeleteDialog } from "./ThemePage";

export function SignInFirst({ why }: { why: string }) {
  const act = useAction();
  return (
    <main class="wide empty">
      <h1>Sign in to continue</h1>
      <p>{why}</p>
      <button class="button main" disabled={act.busy} onClick={() => act.run(signIn)}><LogIn size={18} aria-hidden />Sign in with Rotur</button>
      <Problem message={act.problem} />
    </main>
  );
}

function DeleteEverything({ onClose }: { onClose: () => void }) {
  const act = useAction();
  return (
    <Dialog title="Delete everything here?" onClose={onClose}>
      <p>This removes all your themes, likes and reports from Scratch Theme and signs you out. It can't be undone. Your Rotur account stays.</p>
      <Problem message={act.problem} />
      <div class="row">
        <button
          class="button danger"
          disabled={act.busy}
          onClick={() =>
            act.run(async () => {
              await call("DELETE", "/settings/user-data");
              forgetMe();
              navigate("/");
            })
          }
        >
          Delete everything
        </button>
        <button class="button" onClick={onClose}>Cancel</button>
      </div>
    </Dialog>
  );
}

function Mine({ username }: { username: string }) {
  const themes = useLoad("mine", () => get<{ themes: Theme[] }>(`/user/themes?username=${encodeURIComponent(username)}`));
  const likes = useLoad("likes", () => get<{ themes: Theme[] }>("/user/likes"));
  const [going, setGoing] = useState<Theme | null>(null);
  const [wiping, setWiping] = useState(false);
  const act = useAction();
  return (
    <main class="wide">
      <div class="person">
        <Avatar name={username} size={64} />
        <div>
          <h1>{username}</h1>
          <p class="row links">
            <button class="link" onClick={() => act.run(async () => { await signOut(); navigate("/"); })}><LogOut size={16} aria-hidden />Sign out</button>
            <a class="link" href="/api/settings/download" download="scratch-theme-data.json">Download my data</a>
            <button class="link" onClick={() => setWiping(true)}>Delete my data</button>
          </p>
        </div>
      </div>
      <Problem message={act.problem} />

      <section>
        <div class="head">
          <h2><Palette size={19} aria-hidden />Your themes</h2>
          <a class="button main" href="/make"><Plus size={18} aria-hidden />Make a theme</a>
        </div>
        <Problem message={themes.problem} retry={themes.reload} />
        {!themes.data && !themes.problem && <GridWaiting />}
        {themes.data?.themes.length === 0 && <p class="dim">Themes you publish show up here.</p>}
        {themes.data && themes.data.themes.length > 0 && (
          <ThemeGrid
            themes={themes.data.themes}
            under={(theme) => (
              <div class="row links">
                <a class="link dim" href={`/make?edit=${theme.uuid}`}><Pencil size={14} aria-hidden />Edit</a>
                <button class="link dim" onClick={() => setGoing(theme)}><Trash2 size={14} aria-hidden />Delete</button>
              </div>
            )}
          />
        )}
      </section>

      <section>
        <div class="head"><h2><Heart size={19} aria-hidden />Themes you like</h2></div>
        <Problem message={likes.problem} retry={likes.reload} />
        {likes.data && (likes.data.themes.length > 0 ? <ThemeGrid themes={likes.data.themes} /> : <p class="dim">Like a theme to keep it here.</p>)}
      </section>
      {going && <DeleteDialog theme={going} onClose={() => setGoing(null)} onDeleted={() => { setGoing(null); themes.reload(); likes.reload(); }} />}
      {wiping && <DeleteEverything onClose={() => setWiping(false)} />}
    </main>
  );
}

export function MePage() {
  useTitle("Your themes");
  const me = useMe();
  if (me === undefined) return <main class="wide" />;
  if (!me) return <SignInFirst why="Your themes and the ones you like are kept with your Rotur account." />;
  return <Mine username={me.username} />;
}

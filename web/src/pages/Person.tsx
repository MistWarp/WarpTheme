import { Avatar, count, Problem, useLoad, useTitle } from "../components/ui";
import { GridWaiting, ThemeGrid } from "../components/ThemeCard";
import { get } from "../lib/api";
import type { Theme } from "../lib/api";
import { Missing } from "./Missing";

export function Person({ name }: { name: string }) {
  const loaded = useLoad(name, () => get<{ themes: Theme[]; user: { username: string } }>(`/user/themes?username=${encodeURIComponent(name)}`));
  const person = loaded.data?.user.username ?? name;
  useTitle(`Themes by ${person}`);
  if (loaded.missing) return <Missing />;
  const themes = loaded.data?.themes;
  return (
    <main class="wide">
      <div class="person">
        <Avatar name={person} size={64} />
        <div>
          <h1>{person}</h1>
          <p class="dim">
            {themes ? count(themes.length, "theme") : "Loading"} · <a href={`https://rotur.dev/@${encodeURIComponent(person)}`} target="_blank" rel="noreferrer">Rotur profile</a>
          </p>
        </div>
      </div>
      <Problem message={loaded.problem} retry={loaded.reload} />
      {!themes && !loaded.problem && <GridWaiting />}
      {themes && (themes.length > 0 ? <ThemeGrid themes={themes} /> : <p class="empty">{person} hasn't shared a theme yet.</p>)}
    </main>
  );
}

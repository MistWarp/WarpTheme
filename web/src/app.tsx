import { useEffect, useState } from "preact/hooks";
import { Palette } from "lucide-preact";
import { Avatar, Problem, useAction } from "./components/ui";
import { signIn, start, useMe } from "./lib/account";
import { catchLinks, usePlace } from "./lib/router";
import { Browse } from "./pages/Browse";
import { Guide } from "./pages/Guide";
import { Make } from "./pages/Make";
import { MePage } from "./pages/Me";
import { Missing } from "./pages/Missing";
import { Person } from "./pages/Person";
import { Reports } from "./pages/Reports";
import { ThemePage } from "./pages/ThemePage";

function Page() {
  const { parts, query } = usePlace();
  const [first, second] = parts;
  if (!first) return <Browse />;
  if (parts.length === 2 && first === "theme") return <ThemePage id={second} />;
  if (parts.length === 2 && first === "by") return <Person name={second} />;
  if (parts.length === 1) {
    if (first === "make") return <Make key={query.toString()} from={query.get("from") ?? ""} edit={query.get("edit") ?? ""} />;
    if (first === "me") return <MePage />;
    if (first === "reports") return <Reports />;
    if (first === "supported-mods") return <Guide />;
  }
  return <Missing />;
}

function Header() {
  const me = useMe();
  const { parts } = usePlace();
  const act = useAction();
  const at = (path: string) => (`/${parts[0] ?? ""}` === path ? "page" : undefined);
  return (
    <header class="bar">
      <div class="bar-in">
        <a class="brand" href="/"><Palette size={24} aria-hidden />Scratch Theme</a>
        <nav class="bar-in" aria-label="Main">
          <a class="tab desk" href="/" aria-current={at("/")}>Browse</a>
          <a class="tab desk" href="/make" aria-current={at("/make")}>Make</a>
          <a class="tab" href="/supported-mods" aria-current={at("/supported-mods")}><span class="desk">Supported mods</span><span class="phone">Mods</span></a>
          {me?.admin && <a class="tab" href="/reports" aria-current={at("/reports")}>Reports</a>}
        </nav>
        <div class="bar-end">
          {me && <a class="tab" href="/me" aria-current={at("/me")}><Avatar name={me.username} size={26} /><span class="desk">{me.username}</span><span class="unseen">Your themes</span></a>}
          {me === null && <button class="tab" disabled={act.busy} onClick={() => act.run(signIn)}>Sign in</button>}
        </div>
      </div>
      <Problem message={act.problem} />
    </header>
  );
}

export function App() {
  const [started] = useState(() => start());
  useEffect(() => {
    void started;
    document.addEventListener("click", catchLinks);
    return () => document.removeEventListener("click", catchLinks);
  }, []);
  return (
    <>
      <Header />
      <Page />
      <footer>
        <div>
        <p>Scratch Theme is made by the <a href="https://mistwarp.org">MistWarp</a> team and isn't affiliated with the Scratch Foundation.</p>
        <p><a href="https://github.com/MistWarp/WarpTheme">Source</a><a href="https://rotur.dev/privacy">Privacy</a></p>
        </div>
      </footer>
    </>
  );
}

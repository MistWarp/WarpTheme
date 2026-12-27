import { useRef, useState } from "preact/hooks";
import { ArrowLeft, ChevronDown, Download, Flag, Heart, Paintbrush, Pencil, Trash2 } from "lucide-preact";
import { EditorPreview } from "../components/EditorPreview";
import type { Showing } from "../components/EditorPreview";
import { UseIt } from "../components/UseIt";
import { Avatar, CopyButton, count, Dialog, Problem, useAction, useLoad, useTitle, when } from "../components/ui";
import { ensureSignedIn, useMe } from "../lib/account";
import { call, get, like } from "../lib/api";
import type { Theme } from "../lib/api";
import { useMod } from "../lib/choice";
import { lookIn } from "../lib/mods";
import { reasonOf, reasons } from "../lib/reports";
import { navigate } from "../lib/router";
import { Missing } from "./Missing";

function ReportDialog({ theme, onClose }: { theme: Theme; onClose: () => void }) {
  const [category, setCategory] = useState("");
  const [reason, setReason] = useState("");
  const [sent, setSent] = useState(false);
  const send = useAction();
  if (sent)
    return (
      <Dialog title="Report sent" onClose={onClose}>
        <p>Thanks. Someone will look at {theme.name} soon.</p>
        <button class="button main" onClick={onClose}>Close</button>
      </Dialog>
    );
  return (
    <Dialog title={`Report ${theme.name}`} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send.run(async () => {
            await call("POST", "/report", { uuid: theme.uuid, category, reason });
            setSent(true);
          });
        }}
      >
        <div class="field">
          What's wrong with it?
          <span class="select">
            <select aria-label="What's wrong with it?" required value={category} onChange={(event) => setCategory(event.currentTarget.value)}>
              <option value="" disabled>Pick a reason</option>
              {reasons.filter((each) => !each.urgent).map((each) => <option key={each.id} value={each.id}>{each.label}</option>)}
              <optgroup label="Urgent">
                {reasons.filter((each) => each.urgent).map((each) => <option key={each.id} value={each.id}>{each.label}</option>)}
              </optgroup>
            </select>
            <ChevronDown size={16} aria-hidden />
          </span>
        </div>
        {reasonOf(category)?.urgent && <p role="status">Rotur's safety team sees this straight away. If someone is in danger right now, contact your local emergency services.</p>}
        <label class="field">
          {category === "other" ? "Details" : "Details (optional)"}
          <textarea rows={4} maxLength={500} required={category === "other"} placeholder="For example, whether it's the name, the description or the wallpaper" value={reason} onInput={(event) => setReason(event.currentTarget.value)} />
        </label>
        <p class="dim">This goes to MistWarp's moderators through Rotur, with your name. The theme's author isn't told who sent it.</p>
        <Problem message={send.problem} />
        <div class="row">
          <button class="button main" disabled={send.busy}>Send report</button>
          <button class="button" type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  );
}

export function DeleteDialog({ theme, onClose, onDeleted }: { theme: Theme; onClose: () => void; onDeleted: () => void }) {
  const remove = useAction();
  return (
    <Dialog title={`Delete ${theme.name}?`} onClose={onClose}>
      <p>It goes for everyone, with its likes. People who already have it keep it in their editor.</p>
      <Problem message={remove.problem} />
      <div class="row">
        <button
          class="button danger"
          disabled={remove.busy}
          onClick={() =>
            remove.run(async () => {
              await call("DELETE", `/theme?uuid=${theme.uuid}`);
              onDeleted();
            })
          }
        >
          Delete theme
        </button>
        <button class="button" onClick={onClose}>Keep it</button>
      </div>
    </Dialog>
  );
}

export function ThemePage({ id }: { id: string }) {
  const me = useMe();
  const mod = useMod();
  const loaded = useLoad(`${id} ${me?.username ?? ""}`, () => get<{ theme: Theme }>(`/theme?uuid=${encodeURIComponent(id)}`).then((data) => data.theme));
  const [showing, setShowing] = useState<Showing | null>(null);
  /* The mod on show, which is the last one until the picked one has loaded. */
  const onShow = useRef(mod);
  if (!showing || showing.asked === (mod.still ?? "mistwarp")) onShow.current = mod;
  const pictured = onShow.current;
  const itsOwn = pictured.id === "mistwarp" || (pictured.still !== undefined && showing?.shown !== "mistwarp");
  const [asking, setAsking] = useState<"" | "report" | "delete">("");
  const act = useAction();
  const theme = loaded.data;
  useTitle(theme ? `${theme.name} by ${theme.authorName}` : "Theme");

  if (loaded.missing) return <Missing />;
  if (!theme)
    return (
      <main class="wide">
        <Problem message={loaded.problem} retry={loaded.reload} />
        {!loaded.problem && <div class="split" role="status" aria-label="Loading theme"><div class="picture waiting" /></div>}
      </main>
    );

  const liked = theme.myRating === "like";
  return (
    <main class="wide">
      <a class="back" href="/"><ArrowLeft size={15} aria-hidden />All themes</a>
      <h1>{theme.name}</h1>
      <div class="split">
        <figure>
          <div class="picture"><EditorPreview look={lookIn(theme.look, mod)} still={mod.still} label={itsOwn ? `${theme.name} in ${pictured.name}` : `${theme.name} in MistWarp`} onShow={setShowing} /></div>
          <figcaption class="dim">
            {itsOwn ? `In ${pictured.name}. ` : `The colours ${pictured.name} takes, on MistWarp's editor. `}
            <a class="link" href="https://github.com/MistWarp/WarpTheme/blob/main/web/src/editor/SOURCES.md">Credits and licences</a>
          </figcaption>
        </figure>
        <div class="side">
          <a class="by" href={`/by/${encodeURIComponent(theme.authorName)}`}>
            <Avatar name={theme.authorName} size={36} />
            <div>{theme.authorName}<span>{when(theme.createdAt)}</span></div>
          </a>
          {theme.description && <p class="words">{theme.description}</p>}
          <div class="row">
            <button
              class={liked ? "button on" : "button"}
              aria-pressed={liked}
              disabled={act.busy}
              onClick={() =>
                act.run(async () => {
                  if (!(await ensureSignedIn())) return;
                  loaded.set({ ...theme, ...(await like(theme.uuid)) });
                })
              }
            >
              <Heart size={17} aria-hidden />{count(theme.likes, "like")}
            </button>
            <a class="button" href={`/make?from=${theme.uuid}`}><Paintbrush size={17} aria-hidden />Remix</a>
            <CopyButton text={`${location.origin}/theme/${theme.uuid}`} label="Link" />
          </div>
          <Problem message={act.problem} />
          <UseIt theme={theme} />
          <div class="row links">
            <span class="link dim"><Download size={14} aria-hidden />{count(theme.downloads, "download")}</span>
            {theme.mine && <a class="link dim" href={`/make?edit=${theme.uuid}`}><Pencil size={14} aria-hidden />Edit</a>}
            {(theme.mine || me?.admin) && <button class="link dim" onClick={() => setAsking("delete")}><Trash2 size={14} aria-hidden />Delete</button>}
            {!theme.mine && (
              <button class="link dim" onClick={() => act.run(async () => void ((await ensureSignedIn()) && setAsking("report")))}><Flag size={14} aria-hidden />Report</button>
            )}
          </div>
        </div>
      </div>
      {asking === "report" && <ReportDialog theme={theme} onClose={() => setAsking("")} />}
      {asking === "delete" && <DeleteDialog theme={theme} onClose={() => setAsking("")} onDeleted={() => navigate(theme.mine ? "/me" : "/")} />}
    </main>
  );
}

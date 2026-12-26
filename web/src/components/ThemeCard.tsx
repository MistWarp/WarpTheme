import type { ComponentChildren } from "preact";
import { Download, Heart } from "lucide-preact";
import type { Theme } from "../lib/api";
import { EditorPreview } from "./EditorPreview";
import { Avatar } from "./ui";

export function ThemeCard({ theme, children }: { theme: Theme; children?: ComponentChildren }) {
  return (
    <article class="card">
      <a class="picture" href={`/theme/${theme.uuid}`} tabIndex={-1} aria-hidden="true"><EditorPreview look={theme.look} /></a>
      <h2><a href={`/theme/${theme.uuid}`} title={theme.name}>{theme.name}</a></h2>
      <div class="card-meta">
        <a href={`/by/${encodeURIComponent(theme.authorName)}`}><Avatar name={theme.authorName} size={18} /><span>{theme.authorName}</span></a>
        <span title="Likes"><Heart size={13} aria-hidden /><span class="unseen">Likes: </span>{theme.likes}</span>
        <span title="Downloads"><Download size={13} aria-hidden /><span class="unseen">Downloads: </span>{theme.downloads}</span>
      </div>
      {children}
    </article>
  );
}

export function ThemeGrid({ themes, under }: { themes: Theme[]; under?: (theme: Theme) => ComponentChildren }) {
  return <div class="grid">{themes.map((theme) => <ThemeCard key={theme.uuid} theme={theme}>{under?.(theme)}</ThemeCard>)}</div>;
}

export function GridWaiting() {
  return (
    <div class="grid" role="status" aria-label="Loading themes">
      {Array.from({ length: 8 }, (_, i) => <div class="picture waiting" key={i} />)}
    </div>
  );
}

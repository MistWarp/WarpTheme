import type { ComponentChildren } from "preact";
import { Problem, useAction, useLoad, useTitle, when } from "../components/ui";
import { useMe } from "../lib/account";
import { call, get } from "../lib/api";
import type { Report } from "../lib/api";
import { reasonOf } from "../lib/reports";
import { Missing } from "./Missing";

/* What an admin should know about where an open report is. */
function progress(report: Report): string {
  if (report.rotur === "settled") return report.themeUp ? "Rotur acted on this, but the theme is still up." : "Rotur acted on this.";
  if (report.escalated) return "Rotur's safety team has this too.";
  if (report.rotur === "waiting" || report.rotur === "sending") return "Rotur doesn't have this yet. It's sent again until it does.";
  if (report.rotur === "refused") return "Rotur couldn't take this one, so it's only here.";
  return "";
}

function outcome(report: Report): string {
  if (report.action === "delete-theme") return "Theme deleted";
  return report.action === "rotur" ? "Rotur acted on it" : "Nothing wrong";
}

function Item({ report, children }: { report: Report; children?: ComponentChildren }) {
  const label = reasonOf(report.category)?.label ?? "Something else";
  const note = report.status === "open" ? progress(report) : `${outcome(report)}, ${when(report.resolvedAt)}`;
  return (
    <li>
      <div class="about">
        <h3>{report.themeUp ? <a href={`/theme/${report.themeUuid}`}>{report.themeName}</a> : `${report.themeName} (deleted)`}</h3>
        <p><strong>{label}</strong></p>
        {report.reason && <p class="said">{report.reason}</p>}
        <p class="dim">From {report.reporterName ? <a href={`/by/${encodeURIComponent(report.reporterName)}`}>{report.reporterName}</a> : "someone who has removed their data"}, {when(report.createdAt)}</p>
        {note && <p class="dim">{note}</p>}
        {report.snapshot && (
          <details>
            <summary>The theme when it was reported</summary>
            <p class="said">{report.snapshot}</p>
          </details>
        )}
      </div>
      {children}
    </li>
  );
}

export function Reports() {
  useTitle("Reports");
  const me = useMe();
  const loaded = useLoad(`reports ${me?.username ?? ""}`, () => (me?.admin ? get<{ reports: Report[] }>("/admin/reports?status=all") : Promise.resolve({ reports: [] })));
  const act = useAction();
  if (me === undefined) return <main class="wide" />;
  if (!me?.admin) return <Missing />;
  const settle = (id: string, action: string) =>
    act.run(async () => {
      await call("POST", "/admin/report/resolve", { id, action });
      loaded.reload();
    });
  const open = loaded.data?.reports.filter((report) => report.status === "open") ?? [];
  const settled = (loaded.data?.reports.filter((report) => report.status !== "open") ?? []).sort((a, b) => b.resolvedAt - a.resolvedAt).slice(0, 50);
  return (
    <main class="wide">
      <h1>Reports</h1>
      <Problem message={act.problem || loaded.problem} />
      {loaded.data && open.length === 0 && <p class="dim">No reports to look at.</p>}
      <ul class="reports">
        {open.map((report) => (
          <Item key={report.id} report={report}>
            <div class="row">
              <button class="button" disabled={act.busy} onClick={() => settle(report.id, "dismiss")}>{report.rotur === "settled" ? "Close report" : "Nothing wrong"}</button>
              {report.themeUp && <button class="button danger" disabled={act.busy} onClick={() => settle(report.id, "delete-theme")}>Delete theme</button>}
            </div>
          </Item>
        ))}
      </ul>
      {settled.length > 0 && (
        <>
          <h2>Settled</h2>
          <ul class="reports">{settled.map((report) => <Item key={report.id} report={report} />)}</ul>
        </>
      )}
    </main>
  );
}

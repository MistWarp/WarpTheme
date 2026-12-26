import { Problem, useAction, useLoad, useTitle, when } from "../components/ui";
import { useMe } from "../lib/account";
import { call, get } from "../lib/api";
import type { Report } from "../lib/api";
import { Missing } from "./Missing";

export function Reports() {
  useTitle("Reports");
  const me = useMe();
  const loaded = useLoad(`reports ${me?.username ?? ""}`, () => (me?.admin ? get<{ reports: Report[] }>("/admin/reports") : Promise.resolve({ reports: [] })));
  const act = useAction();
  if (me === undefined) return <main class="wide" />;
  if (!me?.admin) return <Missing />;
  const settle = (id: string, action: string) =>
    act.run(async () => {
      await call("POST", "/admin/report/resolve", { id, action });
      loaded.reload();
    });
  return (
    <main class="wide">
      <h1>Reports</h1>
      <Problem message={act.problem || loaded.problem} />
      {loaded.data?.reports.length === 0 && <p class="dim">No reports to look at.</p>}
      <ul class="reports">
        {loaded.data?.reports.map((report) => (
          <li key={report.id}>
            <div>
              <h2><a href={`/theme/${report.themeUuid}`}>{report.themeName}</a></h2>
              <p>{report.reason}</p>
              <p class="dim">From <a href={`/by/${encodeURIComponent(report.reporterName)}`}>{report.reporterName}</a>, {when(report.createdAt)}</p>
            </div>
            <div class="row">
              <button class="button" disabled={act.busy} onClick={() => settle(report.id, "dismiss")}>Nothing wrong</button>
              <button class="button danger" disabled={act.busy} onClick={() => settle(report.id, "delete-theme")}>Delete theme</button>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}

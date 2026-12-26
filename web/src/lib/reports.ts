/* Why someone can report a theme. Rotur decides the categories behind them. */

import data from "../../../shared/reports.json";

export interface Reason {
  id: string;
  category: string;
  label: string;
  urgent?: boolean;
}

export const reasons: Reason[] = data.reasons;
export const reasonOf = (id: string) => reasons.find((each) => each.id === id);

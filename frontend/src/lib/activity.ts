// All amounts stay in integer paise until display. Days are supplied in the API's business timezone.
export type DailyActivity = {
  date: string;
  rent: number;
  bills: number;
  deposits: number;
  payments: number;
  reports: number;
  bookings: number;
  checkins: number;
};
export type MetricKey = Exclude<keyof DailyActivity, "date" | "payments"> | "collected";
export const amount = (key: MetricKey) => ["rent", "bills", "deposits", "collected"].includes(key);
export function periodTotal(days: DailyActivity[], key: MetricKey) {
  return days.reduce(
    (total, row) => total + (key === "collected" ? row.rent + row.bills + row.deposits : row[key]),
    0,
  );
}
export function activityWindow(days: DailyActivity[], index: number, length: number, key: MetricKey) {
  const current = days.slice(index - length + 1, index + 1);
  const previous = days.slice(index - 2 * length + 1, index - length + 1);
  let total = 0,
    prior = 0;
  const chart = current.map((d, i) => {
    const daily = periodTotal([d], key);
    total += daily;
    prior += periodTotal([previous[i]], key);
    return { date: d.date, daily, current: total, previous: prior, priorDate: previous[i].date };
  });
  return { current, previous, chart };
}

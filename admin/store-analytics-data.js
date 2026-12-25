(() => {
  "use strict";

  const SOURCES = ["rustore", "apple", "googleplay"];

  // The legacy RuStore importer stored monthly CSV periods as their last day.
  // Limit this repair to the known May–December export. Ordinary daily exports
  // (including a genuine last day of the month) must retain their dates.
  const legacyMonths = ["2026-05-31","2026-06-30","2026-07-31","2026-08-31",
    "2026-09-30","2026-10-31","2026-11-30","2026-12-31"];
  const dayInMoscow = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow" }).format(new Date());

  function rustoreReport(rows, days, today = dayInMoscow()) {
    const source = Array.isArray(rows) ? rows : [];
    const cutoff = days > 0
      ? new Date(Date.parse(today + "T00:00:00Z") - (days - 1) * 86400000).toISOString().slice(0, 10)
      : "";
    const dates = new Set(source.map(row => row.day));
    const legacy = legacyMonths.every(day => dates.has(day));
    const monthly = row => row.period === "month" ||
      (!row.period && legacy && legacyMonths.includes(row.day));
    const selected = new Map();
    for (const row of source) {
      if (!monthly(row)) continue;
      const month = row.day.slice(0, 7);
      if (month + "-01" >= cutoff && month + "-01" <= today) selected.set(month, row);
    }
    const daily = source.filter(row => !monthly(row) && row.day >= cutoff &&
      row.day <= today && !selected.has(row.day.slice(0, 7)));
    const months = [...selected.values()].map(row => ({ ...row, day: row.day.slice(0, 7) }));
    return {
      rows: [...daily, ...months].sort((a,b) => a.day.localeCompare(b.day)),
      hasMonthly: source.some(monthly),
      months: months.length,
      daily: daily.length,
    };
  }

  function resolveStoreMetrics(snapshot, days, sumRows, today = dayInMoscow()) {
    const complete = Boolean(snapshot) && snapshot.coverage?.complete !== false;
    const sourceMetrics = Object.fromEntries(SOURCES.map((key) => {
      const rows = Array.isArray(snapshot?.[key]?.rows) ? snapshot[key].rows : [];
      if (!complete || rows.length === 0 || typeof sumRows !== "function") {
        return [key, { total: null, delta: null }];
      }
      if (key === "rustore") {
        const all = rustoreReport(rows, 0, today).rows;
        const period = days ? rustoreReport(rows, days, today).rows : all;
        return [key, { total: all.length ? sumRows(all, 0) : null, delta: period.length ? sumRows(period, 0) : null }];
      }
      return [key, { total: sumRows(rows, 0), delta: sumRows(rows, days) }];
    }));
    const values = SOURCES.map((key) => sourceMetrics[key]);
    const hasEveryTotal = values.every(({ total }) => total != null);
    const hasEveryDelta = values.every(({ delta }) => delta != null);
    return {
      ...sourceMetrics,
      combinedTotal: hasEveryTotal ? values.reduce((sum, item) => sum + Number(item.total), 0) : null,
      combinedDelta: hasEveryDelta ? values.reduce((sum, item) => sum + Number(item.delta), 0) : null,
    };
  }

  window.AdminStoreAnalyticsData = Object.freeze({ resolveStoreMetrics, rustoreReport });
})();

// Chiffres du récapitulatif, sous la grille annuelle. cells : activité par jour ; projects : liste complète.
const DAY = 86_400_000;
const sum = (list, key) => list.reduce((n, item) => n + item[key], 0);

/** Totaux des jours compris entre deux clés AAAA-MM-JJ incluses. */
export function between(cells, from, to = '9999') {
  const days = cells.filter((c) => c.date >= from && c.date <= to);
  return { prompts: sum(days, 'prompts'), ms: sum(days, 'ms') };
}

export function recap({ cells, projects, year }) {
  const days = cells.filter((c) => c.date.startsWith(String(year))).sort((a, b) => (a.date < b.date ? -1 : 1));
  const byProject = new Map();
  let record = null;
  let streak = 0;
  let run = 0;
  let previous = -Infinity;
  for (const day of days) {
    const at = Date.parse(day.date);
    run = at - previous === DAY ? run + 1 : 1;
    previous = at;
    streak = Math.max(streak, run);
    if (day.prompts > (record?.prompts ?? 0)) record = day;
    for (const p of day.projects) {
      const known = byProject.get(p.id) ?? { ms: 0, prompts: 0 };
      byProject.set(p.id, { ms: known.ms + p.ms, prompts: known.prompts + p.prompts });
    }
  }
  const ms = sum(days, 'ms');
  // Tous les projets, même sans activité dans l'année, du plus long au plus court.
  const ranking = projects.map(({ id }) => ({ id, ms: 0, prompts: 0, ...byProject.get(id) }))
    .map((p) => ({ ...p, share: ms ? Math.round((p.ms / ms) * 100) : 0 })).sort((a, b) => b.ms - a.ms || b.prompts - a.prompts);
  return {
    prompts: sum(days, 'prompts'), ms, activeDays: days.length, activeProjects: byProject.size, streak, ranking,
    estimated: days.some((d) => d.projects.some((p) => p.estimated)),
    record: record && { date: record.date, prompts: record.prompts },
    allPrompts: sum(projects, 'prompts'), allMs: sum(projects, 'ms'),
  };
}

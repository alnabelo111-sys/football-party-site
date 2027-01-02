// Matches from the free public scores source. It answers for a day or a whole month, not for a stretch of days.
const API = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';
export async function eventsBetween(comp, from, to) { // from, to: 2026-12-25
  const months = [];
  for (let [y, m] = from.split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= to.slice(0, 7); m === 12 ? (y++, m = 1) : m++) months.push(`${y}${String(m).padStart(2, '0')}`);
  const lists = await Promise.all(months.map(async q => {
    const r = await fetch(`${API}${comp}/scoreboard?dates=${q}&limit=300`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`${comp} ${q}: ${r.status}`);
    return (await r.json()).events || [];
  }));
  return lists.flat().filter(e => e.date.slice(0, 10) >= from && e.date.slice(0, 10) <= to);
}
export async function squad(comp, team) {
  const r = await fetch(`${API}${comp}/teams/${team}/roster`, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`squad ${team}: ${r.status}`);
  return r.json();
}

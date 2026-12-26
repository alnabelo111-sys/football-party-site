// data/fixtures.json: the big matches people can guess (today and the next two days) and the results of the last days.
// data/squads.json: the players of those clubs, for the question "who scores".
// The public repo's job runs it every round; the league's server reads the file from the site (league/worker.js).
import { readFile, writeFile } from 'node:fs/promises';
import { dailyKey } from '../js/engine.js';
import { eventsBetween, squad } from './source.mjs';

const DAY = 864e5, A_DAY = 6;
const at = f => new URL('../data/' + f, import.meta.url);
const COMPS = { 'fifa.world': 90, 'uefa.champions': 40, 'uefa.euro': 80, 'afc.asian.cup': 80, 'caf.nations': 70, 'eng.1': 25, 'esp.1': 25, 'ksa.1': 24, 'ita.1': 14, 'ger.1': 12, 'fra.1': 8, 'afc.champions': 14, 'uefa.europa': 6, 'esp.copa_del_rey': 8, 'eng.fa': 8, 'esp.super_cup': 25, 'fifa.cwc': 30 };
const BOOST = { 929: 260, 817: 260, 2276: 220, 8346: 220 };

// what happened, for the three questions: who scored (no own goals), which side scored first, a red card or not.
// null when the goals do not add up to the score: better no points yet than wrong ones
export function eventsOf(k, h, a) {
  const d = k.details || [], g = d.filter(x => x.scoringPlay && !x.shootout), of = t => g.filter(x => x.team?.id === t.team.id).length;
  if (of(h) !== +h.score || of(a) !== +a.score || g.some(x => !x.ownGoal && !x.athletesInvolved?.[0]?.id)) return null;
  return { g: [...new Set(g.filter(x => !x.ownGoal).map(x => String(x.athletesInvolved[0].id)))], f: !g.length ? 'n' : g[0].team.id === h.team.id ? 'h' : 'a', r: d.some(x => x.redCard) ? 1 : 0 };
}
// the players who can score, the ones with most goals first; null when the list is too short to trust
export function squadOf(roster) {
  const n = x => x.statistics?.splits?.categories?.flatMap(c => c.stats || []).find(s => s.name === 'totalGoals')?.value || 0, pos = x => 'FMD'.indexOf(x.position?.abbreviation);
  const l = (roster.athletes || []).filter(x => x.id && x.displayName && pos(x) >= 0).sort((p, q) => n(q) - n(p) || pos(p) - pos(q));
  return l.length >= 14 ? l.map(x => [String(x.id), x.displayName]) : null;
}

export function choose(events, old, { fame, name, now }) {
  const keep = new Map(old.filter(m => Date.parse(m.d) > now - 4 * DAY).map(m => [m.id, { ...m }])), perDay = {};
  const seen = events.map(({ c, e }) => {
    const [h, a] = [...(e.competitions?.[0]?.competitors || [])].sort((x, y) => (y.homeAway === 'home') - (x.homeAway === 'home'));
    if (!a) return null;
    const st = e.status?.type || {}, team = x => [x.team.id, name(x.team), x.team.logo || ''];
    return { m: { id: e.id, c, d: new Date(e.date).toISOString(), h: team(h), a: team(a) }, v: COMPS[c] + (fame(h.team.id) + fame(a.team.id)) / 5, st, s: [+h.score, +a.score], e: eventsOf(e.competitions[0], h, a) };
  }).filter(Boolean);
  // a match that was chosen stays, so nobody loses a guess; it gets its new time, its result, or goes when it is off
  for (const x of seen) {
    const k = keep.get(x.m.id); if (!k) continue;
    if (/POSTPONED|CANCEL|ABANDON/.test(x.st.name)) keep.delete(k.id);
    else if (/^STATUS_(FULL_TIME|FINAL_PEN|FINAL_AET)$/.test(x.st.name) && x.s.every(Number.isInteger)) { k.s = x.s; if (x.e) k.e ??= x.e; }
    else k.d = x.m.d;
  }
  for (const m of keep.values()) (perDay[dailyKey(Date.parse(m.d))] ??= []).push(m.id);
  for (const x of seen.filter(x => x.st.state === 'pre' && !/POSTPONED|CANCEL/.test(x.st.name) && !keep.has(x.m.id) && Date.parse(x.m.d) > now).sort((p, q) => q.v - p.v)) {
    const l = (perDay[dailyKey(Date.parse(x.m.d))] ??= []);
    if (l.length < A_DAY) { l.push(x.m.id); keep.set(x.m.id, x.m); }
  }
  return [...keep.values()].sort((p, q) => (p.d < q.d ? -1 : p.d > q.d ? 1 : p.id - q.id));
}

if (process.argv[1]?.endsWith('fixtures.mjs')) {
  const json = async f => JSON.parse(await readFile(at(f), 'utf8')), now = Date.now();
  const [P, T, old] = [await json('players.json'), await json('teams.json'), await json('fixtures.json').catch(() => ({ m: [] }))];
  const fames = new Map(P.clubs.filter(c => c.espn).map(c => [c.espn, c.fame])), teams = new Map(T.teams.map(t => [t.id, t]));
  const day = n => new Date(now + n * DAY).toISOString().slice(0, 10), events = [], silent = [];
  await Promise.all(Object.keys(COMPS).map(async c => {
    try {
      for (const e of await eventsBetween(c, day(-2), day(3))) events.push({ c, e });
    } catch { silent.push(c); }
  }));
  const m = choose(events, old.m, { now, fame: id => (teams.get(id)?.national ? 120 : Math.min(300, Math.max(BOOST[id] || 0, fames.get(id) || 15))), name: t => (teams.get(t.id)?.ar || t.shortDisplayName || t.displayName).replace(/^منتخب /, '') });
  if (JSON.stringify(m) !== JSON.stringify(old.m)) await writeFile(at('fixtures.json'), JSON.stringify({ m }));
  // the squads of the coming matches, read again once a day; a club without a fresh list has no "who scores" question
  const sq = await json('squads.json').catch(() => ({})), today = day(0), want = new Map(m.flatMap(x => [[x.h[0], [x.c, x.d]], [x.a[0], [x.c, x.d]]])), next = {};
  let bad = 0;
  await Promise.all([...want].map(async ([id, [c, d]]) => {
    const had = sq[id];
    if (had?.d === today || (had && Date.parse(d) < now)) { next[id] = had; return; }
    const p = await squad(c, id).then(squadOf).catch(() => null);
    if (p) next[id] = { d: today, p }; else { bad++; if (had && now - Date.parse(had.d) < 4 * DAY) next[id] = had; }
  }));
  const text = JSON.stringify(Object.fromEntries(Object.entries(next).sort(([p], [q]) => p - q)));
  if (text !== JSON.stringify(sq)) await writeFile(at('squads.json'), text);
  console.log('squads', Object.keys(next).length, bad ? 'without an answer: ' + bad : '');
  console.log('matches', m.length, 'with a result', m.filter(x => x.s).length, silent.length ? 'silent: ' + silent.join(' ') : '');
}

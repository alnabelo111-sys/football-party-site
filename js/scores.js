// Live football data for the site: fixtures, results, live scores, league tables, match details and
// team schedules. Straight from the free ESPN public scores feed (no key), plus data/teams.json for the
// competitions we follow and the Arabic team names. Small in-memory cache so pages stay fast.
const API = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';
const API2 = 'https://site.api.espn.com/apis/v2/sports/soccer/';

let teamsP = null;
export function loadTeams() {
  teamsP ||= fetch('data/teams.json').then(r => r.json()).then(d => {
    d.byId = new Map(d.teams.map(t => [t.id, t]));
    d.comp = new Map(d.competitions.map(c => [c.id, c]));
    return d;
  }).catch(e => { teamsP = null; throw e; });
  return teamsP;
}

// the pages that make themselves (scripts/auto-pages.mjs): two clubs, one club, riddles. Only a built site has them.
let linksP = null;
export const loadLinks = () => (linksP ||= fetch('data/links.json').then(r => (r.ok ? r.json() : {})).catch(() => { linksP = null; return {}; }));

const cache = new Map();
async function get(url, ttl = 60000) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < ttl) return hit.p;
  const p = fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  cache.set(url, { t: Date.now(), p });
  p.catch(() => cache.delete(url));
  return p;
}

// YYYYMMDD in the visitor's own time zone
export function dayKey(d = new Date()) {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}
export function dayFromKey(k) { return new Date(+k.slice(0, 4), +k.slice(4, 6) - 1, +k.slice(6, 8)); }
export const addDays = (k, n) => { const d = dayFromKey(k); d.setDate(d.getDate() + n); return dayKey(d); };

function teamOf(T, c) {
  const t = T.byId.get(c.team.id);
  return {
    id: c.team.id, en: c.team.displayName, name: t?.ar || c.team.shortDisplayName || c.team.displayName,
    logo: c.team.logo || c.team.logos?.[0]?.href || t?.logo || null,
    score: c.score == null ? null : typeof c.score === 'object' ? (c.score.displayValue ?? c.score.value) : c.score,
    winner: !!c.winner, home: c.homeAway === 'home',
  };
}
function normEvent(T, compId, e) {
  const c = e.competitions[0];
  const st = e.status || c.status;
  const cs = c.competitors.map(x => teamOf(T, x));
  const home = cs.find(x => x.home) || cs[0];
  const away = cs.find(x => !x.home) || cs[1];
  const goals = (c.details || []).filter(d => d.scoringPlay).map(d => ({
    min: d.clock?.displayValue || '', team: d.team?.id, player: d.athletesInvolved?.[0]?.displayName || '',
    og: !!d.ownGoal, pen: !!d.penaltyKick,
  }));
  const reds = (c.details || []).filter(d => d.redCard).map(d => ({ min: d.clock?.displayValue || '', team: d.team?.id, player: d.athletesInvolved?.[0]?.displayName || '' }));
  return {
    id: e.id, comp: compId, date: e.date,
    state: st.type.state, // pre | in | post
    done: !!st.type.completed,
    clock: st.displayClock, detail: st.type.shortDetail, desc: st.type.description,
    postponed: /postpon|cancel|suspend/i.test(st.type.name + st.type.description),
    home, away, goals, reds, venue: c.venue?.fullName || '',
  };
}

// one competition on one day (or its current matchday when day is omitted)
export async function scoreboard(compId, day) {
  const T = await loadTeams();
  const live = day === dayKey();
  const j = await get(API + compId + '/scoreboard' + (day ? '?dates=' + day : ''), live ? 30000 : 300000);
  return (j.events || []).map(e => normEvent(T, compId, e));
}

// every competition we follow on one day, grouped and ordered: live first
export async function day(dayK, comps) {
  const T = await loadTeams();
  const list = comps || T.competitions.map(c => c.id);
  const res = await Promise.allSettled(list.map(id => scoreboard(id, dayK)));
  const groups = [];
  res.forEach((r, i) => {
    if (r.status !== 'fulfilled' || !r.value.length) return;
    // a match can show up in two feeds (e.g. a cup): keep it once
    groups.push({ comp: T.comp.get(list[i]), events: r.value.sort((a, b) => a.date.localeCompare(b.date)) });
  });
  const seen = new Set();
  for (const g of groups) g.events = g.events.filter(e => !seen.has(e.id) && seen.add(e.id));
  return groups.filter(g => g.events.length);
}

// league table(s). Cups with groups give one table per group.
export async function standings(compId) {
  const T = await loadTeams();
  const j = await get(API2 + compId + '/standings', 600000);
  const groups = (j.children || []).map(ch => ({
    name: ch.name,
    rows: (ch.standings?.entries || []).map(en => {
      const s = Object.fromEntries(en.stats.map(x => [x.name, x.displayValue]));
      const t = T.byId.get(en.team.id);
      return {
        id: en.team.id, name: t?.ar || en.team.shortDisplayName || en.team.displayName, en: en.team.displayName,
        logo: en.team.logos?.[0]?.href || t?.logo || null,
        rank: +s.rank || 0, p: s.gamesPlayed, w: s.wins, d: s.ties, l: s.losses, gf: s.pointsFor, ga: s.pointsAgainst, gd: s.pointDifferential, pts: s.points,
        note: en.note ? { color: en.note.color, text: en.note.description } : null,
      };
    }).sort((a, b) => a.rank - b.rank),
  }));
  return groups.filter(g => g.rows.length);
}

// one match in full: header, goals, cards, stats, line-ups
export async function match(compId, id) {
  const T = await loadTeams();
  const j = await get(API + compId + '/summary?event=' + id, 30000);
  const comp = j.header?.competitions?.[0];
  if (!comp) throw new Error('no match');
  const st = comp.status;
  const cs = comp.competitors.map(c => ({ ...teamOf(T, c), logo: c.team.logos?.[0]?.href || T.byId.get(c.team.id)?.logo || null }));
  const home = cs.find(x => x.home) || cs[0];
  const away = cs.find(x => !x.home) || cs[1];
  const events = (j.keyEvents || []).filter(k => /goal|red card|yellow card|penalty/i.test(k.type?.text || '') && k.team).map(k => ({
    min: k.clock?.displayValue || '', team: k.team.id,
    type: /own goal/i.test(k.type.text) ? 'og' : /goal|penalty - scored/i.test(k.type.text) ? 'goal' : /red/i.test(k.type.text) ? 'red' : /yellow/i.test(k.type.text) ? 'yellow' : 'other',
    player: k.participants?.[0]?.athlete?.displayName || '',
  })).filter(k => k.type !== 'other');
  const STAT = { possessionPct: 'الاستحواذ %', totalShots: 'التسديدات', shotsOnTarget: 'على المرمى', wonCorners: 'الركنيات', foulsCommitted: 'الأخطاء', offsides: 'التسلل', yellowCards: 'بطاقات صفراء', redCards: 'بطاقات حمراء', saves: 'تصديات' };
  const stats = [];
  const bt = j.boxscore?.teams || [];
  if (bt.length === 2) {
    const side = id => bt.find(b => b.team.id === id) || {};
    const val = (b, n) => b.statistics?.find(s => s.name === n)?.displayValue;
    for (const [n, label] of Object.entries(STAT)) {
      const a = val(side(home.id), n), b = val(side(away.id), n);
      if (a != null && b != null) stats.push({ label, home: a, away: b });
    }
  }
  const lineup = teamId => {
    const r = (j.rosters || []).find(x => x.team?.id === teamId);
    if (!r?.roster) return null;
    return { formation: r.formation || '', start: r.roster.filter(p => p.starter).map(p => ({ n: p.jersey, name: p.athlete?.displayName, pos: p.position?.abbreviation })), subs: r.roster.filter(p => !p.starter).map(p => ({ n: p.jersey, name: p.athlete?.displayName })) };
  };
  return {
    id, comp: compId, date: comp.date, state: st.type.state, done: !!st.type.completed, clock: st.displayClock, detail: st.type.shortDetail, desc: st.type.description,
    home, away, events, stats, venue: j.gameInfo?.venue?.fullName || '', city: j.gameInfo?.venue?.address?.city || '',
    lineups: { home: lineup(home.id), away: lineup(away.id) },
  };
}

// a team's results and upcoming matches (from its main competition's feed)
export async function teamSchedule(team) {
  const T = await loadTeams();
  const base = API + team.league + '/teams/' + team.id + '/schedule';
  const [past, next] = await Promise.allSettled([get(base, 300000), get(base + '?fixture=true', 300000)]);
  const norm = r => r.status === 'fulfilled' ? (r.value.events || []).map(e => {
    const compId = T.competitions.find(c => (e.league?.slug || '') === c.id)?.id || team.league;
    return normEvent(T, compId, { ...e, status: e.competitions[0].status });
  }) : [];
  return {
    results: norm(past).filter(e => e.state === 'post').sort((a, b) => b.date.localeCompare(a.date)),
    fixtures: norm(next).filter(e => e.state !== 'post').sort((a, b) => a.date.localeCompare(b.date)),
  };
}

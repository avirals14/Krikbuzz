import { z } from 'zod';
const pct = (v) => (100 * v).toFixed(1) + '%';
const overs = (n) => Math.floor(n / 6) + '.' + (n % 6);
const batting = (a, id) => a.batters.find((b) => b.id === id);
const bowling = (a, id) => a.bowlers.find((b) => b.id === id);
const total = (a, id, n) => a.facts.filter((b) => (!id || b.striker === id) && b.runs === n).length;
function bat(a, id) {
  const b = batting(a, id);
  if (!b) return;
  return (
    a.names[id] +
    ' — ' +
    b.runs +
    ' runs from ' +
    b.balls +
    ' balls, ' +
    total(a, id, 4) +
    ' fours and ' +
    total(a, id, 6) +
    ' sixes'
  );
}
const tools = {
  top: (a) => {
    const b = [...a.batters].sort(
      (x, y) => y.runs - x.runs || x.balls - y.balls || x.id.localeCompare(y.id),
    )[0];
    return b ? a.names[b.id] + ' — ' + b.runs + ' runs' : 'No result yet';
  },
  score: ({ totals: t }) => t.runs + '/' + t.wickets + ' after ' + overs(t.balls) + ' overs',
  wickets: (a) => a.totals.wickets + ' wickets lost',
  target: (a) =>
    a.target
      ? 'Target ' + a.target + ', ' + Math.max(0, a.target - a.totals.runs) + ' runs needed'
      : 'No target yet',
  rate: (a) => 'Run rate ' + (a.totals.runRate ?? 0).toFixed(2),
  remaining: (a) => (a.done ? 0 : a.limit - a.totals.balls) + ' balls left',
  best: (a) => {
    const b = [...a.bowlers].sort(
      (x, y) => y.wickets - x.wickets || x.runs - y.runs || x.id.localeCompare(y.id),
    )[0];
    return b?.wickets ? a.names[b.id] + ' — ' + b.wickets + ' wickets' : 'No result yet';
  },
  sixes: (a) => total(a, null, 6) + ' sixes',
  fours: (a) => total(a, null, 4) + ' fours',
  boundaries: (a) => a.totals.boundaries + ' boundaries',
  required: (a) =>
    a.progression.at(-1)?.required != null
      ? 'Required run rate ' + a.progression.at(-1).required.toFixed(2)
      : undefined,
  partnership: (a) => {
    const p = a.partnerships.at(-1);
    return (
      p &&
      p.players.map((id) => a.names[id]).join(' and ') +
        ' — ' +
        p.runs +
        ' runs from ' +
        p.balls +
        ' legal balls'
    );
  },
  over: (a, t) => {
    const o = a.overs[t.n - 1];
    return (
      o &&
      'Over ' +
        o.over +
        ' — ' +
        o.runs +
        ' runs, ' +
        o.wickets +
        ' wickets, ' +
        o.balls +
        ' legal balls'
    );
  },
  phase: (a, t) => {
    const p = a.phases.find((p) => p.name === t.phase);
    return p?.deliveries
      ? p.name + ' — ' + p.runs + ' runs, ' + p.wickets + ' wickets in ' + p.balls + ' legal balls'
      : undefined;
  },
  batter: (a, t) => bat(a, t.ids[0]),
  bowler: (a, t) => {
    const id = t.ids[0],
      b = bowling(a, id);
    return (
      b &&
      a.names[id] +
        ' — ' +
        b.wickets +
        ' wickets for ' +
        b.runs +
        ' runs in ' +
        overs(b.balls) +
        ' overs'
    );
  },
  compare: (a, t) => {
    const results = t.ids.map((id) => bat(a, id));
    return results.every(Boolean) ? results.join('. ') : undefined;
  },
  probability: (a) =>
    a.odds &&
    'Simulation estimate · ' +
      a.teams[0] +
      ' ' +
      pct(a.odds.home) +
      ', ' +
      a.teams[1] +
      ' ' +
      pct(a.odds.away) +
      ', tie ' +
      pct(a.odds.tie),
  turns: (a) =>
    a.turningPoints
      .slice(-3)
      .map((p) => '#' + p.seq + ' ' + p.event)
      .join(', '),
  result: (a) =>
    a.innings === 2 && a.done
      ? a.totals.runs === a.target - 1
        ? 'Tie'
        : a.teams[Number(a.totals.runs >= a.target)] + ' won'
      : undefined,
  whatif: (a) => a.scenario,
};
export const toolNames = Object.keys(tools);
const spec = z
  .object({
    tool: z.enum(toolNames),
    n: z.number().int().min(1).max(20).optional(),
    phase: z.enum(['powerplay', 'middle', 'death']).optional(),
    ids: z.array(z.string()).max(2).optional(),
    scenario: z.enum(['wicket', 'twoFours', 'fifteen']).optional(),
  })
  .strict();
const patterns = {
  top: /^(?:(?:current )?(?:top scorer|highest scorer|leading batter|leading run scorer|leading scorer)|(?:scored )?(?:the )?most runs)$/,
  score: /^(?:(?:live|current|match|team) )?(?:score|runs|how many runs)$/,
  wickets: /^(?:how many wickets(?: (?:have )?(?:fallen|been lost))?|wickets (?:lost|fallen))$/,
  target:
    /^(?:target|runs needed|how many runs (?:are )?needed|chase target|how many runs do they need)$/,
  rate: /^(?:current )?(?:run rate|rr|crr)$/,
  remaining: /^(?:how many )?balls (?:are )?(?:left|remaining)$/,
  best: /^(?:(?:taken )?(?:the )?most wickets|top bowler|best bowler|leading wicket taker)$/,
  sixes: /^(?:how many sixes(?: have been hit)?|total sixes|sixes)$/,
  fours: /^(?:how many fours(?: have been hit)?|total fours|fours)$/,
  boundaries: /^(?:how many boundaries|total boundaries|boundaries)$/,
  required: /^(?:required run rate|rrr|asking rate)$/,
  partnership: /^(?:(?:latest|last|current) )?(?:partnership|stand)(?: runs)?$/,
  probability: /^(?:win probability|winning chances|win chances|chances of winning)$/,
  turns: /^(?:turning points|key moments|highlights)$/,
  result: /^(?:won(?: the match)?|result|match result)$/,
};
const refuse = { status: 'refused', answer: "I can't answer that from the stored match data." };
export function parseQuestion(raw, a, context) {
  const q = raw
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\s*[?.]$/, '')
    .replace(/ (?:in |for )?(?:this|the current) innings$/, '')
    .replace(/^(?:what|who)(?:'s| is| has) (?:the )?/, '');
  for (const [tool, p] of Object.entries(patterns)) if (p.test(q)) return spec.parse({ tool });
  const over = q.match(
    /^(?:summarise |summarize |what happened in |how many runs in )?over ([1-9]|1\d|20)$/,
  );
  if (over) return spec.parse({ tool: 'over', n: Number(over[1]) });
  const period = q.match(
    /^(?:how many runs in (?:the )?)?(powerplay|middle|death)(?: overs)?(?: score| runs)?$/,
  );
  if (period) return spec.parse({ tool: 'phase', phase: period[1] });
  const whatif = {
    'what if the current striker gets dismissed': 'wicket',
    'what if the striker gets out': 'wicket',
    'what if the next over goes for 15': 'fifteen',
    'what if the team scores two consecutive boundaries': 'twoFours',
    'what if the next two balls are fours': 'twoFours',
  };
  if (Object.hasOwn(whatif, q)) return spec.parse({ tool: 'whatif', scenario: whatif[q] });
  const team = a.teams.findIndex((name) =>
    [name.toLowerCase() + ' score', name.toLowerCase() + "'s score"].includes(q),
  );
  if (team >= 0) return team === a.innings - 1 ? { tool: 'score' } : refuse;
  const pair = q.match(/^compare (.+?) (?:and|with|vs) (.+)$/);
  const player = q.match(
    /^(?:batting stats for |how many (?:runs|sixes|fours) (?:did|has) |how many runs for )(.+?)(?: score| hit| scored)?$/,
  );
  const bowl = q.match(
    /^(?:bowling stats for |how many wickets (?:did|has) )(.+?)(?: take| taken)?$/,
  );
  const follow = /^(?:and |what about )?(?:his|their) (?:runs|sixes|fours|wickets)$/;
  if (
    follow.test(q) &&
    context?.cycleId === a.cycleId &&
    context.innings === a.innings &&
    context.seq <= a.seq &&
    a.names[context.playerId]
  )
    return spec.parse({
      tool: q.endsWith('wickets') ? 'bowler' : 'batter',
      ids: [context.playerId],
    });
  const terms = pair ? pair.slice(1) : player || bowl ? [(player || bowl)[1]] : [];
  if (!terms.length) return refuse;
  const ids = [];
  for (const term of terms) {
    const found = Object.keys(a.names).filter((id) => {
      const n = a.names[id].toLowerCase();
      return n === term || n.split(' ').includes(term);
    });
    if (!found.length) return refuse;
    if (found.length > 1)
      return {
        status: 'clarify',
        answer: 'Which player do you mean? ' + found.map((id) => a.names[id]).join(' or '),
      };
    ids.push(found[0]);
  }
  if (new Set(ids).size !== ids.length) return refuse;
  return spec.parse({ tool: pair ? 'compare' : bowl ? 'bowler' : 'batter', ids });
}

export function render(a, t) {
  if (t.status) return t;
  const args = spec.parse(t);
  const text = tools[args.tool](a, args)
    ?.replace(/\b1 (runs|balls|wickets|fours)\b/g, (_, unit) => '1 ' + unit.slice(0, -1))
    .replace(/\b1 sixes\b/g, '1 six');
  if (!text || /NaN|undefined|Infinity/.test(text)) return refuse;
  const context =
    args.ids?.length === 1
      ? { cycleId: a.cycleId, innings: a.innings, seq: a.seq, playerId: args.ids[0] }
      : undefined;
  return {
    status: 'answered',
    tool: args.tool,
    answer: (a.replay ? 'Replay' : 'Current innings') + ' · ' + text,
    context,
    evidence: {
      matchId: a.matchId,
      cycleId: a.cycleId,
      innings: a.innings,
      from: a.facts[0]?.seq ?? null,
      through: a.seq,
    },
  };
}

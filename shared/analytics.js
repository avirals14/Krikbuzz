// Browser and API consume exactly the same ordered delivery facts.
const rate = (runs, balls, unit = 6) => (balls ? Number(((unit * runs) / balls).toFixed(2)) : null);
const empty = () => ({
  runs: 0,
  wickets: 0,
  balls: 0,
  extras: 0,
  boundaries: 0,
  dots: 0,
  rotations: 0,
  deliveries: 0,
});
function add(a, b) {
  a.runs += b.totalRuns;
  a.deliveries++;
  a.wickets += Number(b.isWicket);
  a.extras += b.extras;
  a.boundaries += Number(b.runs === 4 || b.runs === 6);
  if (b.isLegal) {
    a.balls++;
    a.dots += Number(!b.totalRuns);
    a.rotations += b.runs % 2;
  }
  return a;
}
function stats(t) {
  return {
    ...t,
    runRate: rate(t.runs, t.balls),
    dotPct: rate(t.dots, t.balls, 100),
    boundaryPct: rate(t.boundaries, t.deliveries, 100),
    rotationPct: rate(t.rotations, t.balls, 100),
  };
}

export function analyse(facts, { matchId, cycleId, innings, target = null, limit = 120 }) {
  const total = empty(),
    overs = [],
    progression = [],
    partnerships = [],
    wickets = [],
    milestones = [],
    turningPoints = [];
  const phases = { powerplay: empty(), middle: empty(), death: empty() };
  const batters = new Map(),
    bowlers = new Map();
  let stand,
    last = 0;
  for (const b of facts) {
    if (
      b.matchId !== matchId ||
      b.cycleId !== cycleId ||
      b.innings !== innings ||
      b.seq <= last ||
      b.legalBefore !== total.balls ||
      b.legalAfter !== b.legalBefore + Number(b.isLegal)
    )
      throw Error('Inconsistent innings facts');
    last = b.seq;
    const phase = b.legalBefore < 36 ? 'powerplay' : b.legalBefore < 90 ? 'middle' : 'death';
    add(phases[phase], b);
    add(total, b);
    const over = (overs[b.over - 1] ??= { over: b.over, ...empty() });
    add(over, b);
    const remaining = limit - total.balls;
    const point = {
      seq: b.seq,
      legal: total.balls,
      runs: total.runs,
      wickets: total.wickets,
      current: rate(total.runs, total.balls),
      required:
        target === null
          ? null
          : total.runs >= target
            ? 0
            : total.wickets === 10
              ? null
              : rate(target - total.runs, remaining),
    };
    progression.push(point);
    over.end = point;
    stand ??= { players: [b.striker, b.nonStriker], from: b.seq, ...empty() };
    add(stand, b);
    stand.through = b.seq;
    const batter = batters.get(b.striker) ?? { id: b.striker, runs: 0, balls: 0, blocks: [] };
    if (b.extraType !== 'WD') {
      const block = (batter.blocks[Math.floor(batter.balls / 10)] ??= { runs: 0, balls: 0 });
      block.runs += b.runs;
      block.balls++;
      block.strikeRate = rate(block.runs, block.balls, 100);
      batter.balls++;
    }
    const before = batter.runs;
    batter.runs += b.runs;
    batters.set(b.striker, batter);
    for (const mark of [50, 100, 150, 200, 250, 300, 350, 400]) {
      if (before < mark && batter.runs >= mark)
        milestones.push({ seq: b.seq, id: b.striker, mark, unit: 'runs' });
    }
    const bowler = bowlers.get(b.bowler) ?? {
      id: b.bowler,
      ...empty(),
      spells: [],
      progression: [],
    };
    let spell = bowler.spells.at(-1);
    if (!spell || b.over - spell.to > 2) {
      spell = { from: b.over, to: b.over, ...empty() };
      bowler.spells.push(spell);
    }
    spell.to = b.over;
    add(spell, b);
    add(bowler, b);
    bowler.progression.push({ seq: b.seq, economy: rate(bowler.runs, bowler.balls) });
    bowlers.set(b.bowler, bowler);
    if (b.isWicket) {
      partnerships.push(stand);
      stand = null;
      wickets.push({ ...point, id: b.dismissed, over: b.over });
      turningPoints.push({ seq: b.seq, event: 'Wicket', id: b.dismissed });
      if ([3, 5, 10].includes(bowler.wickets))
        milestones.push({ seq: b.seq, id: b.bowler, mark: bowler.wickets, unit: 'wickets' });
    }
    if (over.runs >= 15 && over.runs - b.totalRuns < 15)
      turningPoints.push({ seq: b.seq, event: '15-run over threshold' });
    if (target && total.runs >= target) turningPoints.push({ seq: b.seq, event: 'Target reached' });
  }
  if (stand) partnerships.push(stand);
  const windows = [6, 12, 18, 30].map((n) => {
    // Include extras after the preceding legal ball and before the latest delivery.
    const floor = Math.max(0, total.balls - n);
    return {
      window: n,
      ...stats(facts.filter((b) => b.legalBefore >= floor).reduce(add, empty())),
    };
  });
  const done =
    total.wickets === 10 || total.balls >= limit || (target !== null && total.runs >= target);
  const projection =
    innings !== 1 || !total.balls
      ? null
      : done
        ? total.runs
        : Math.round((total.runs * limit) / total.balls);
  return {
    version: 1,
    matchId,
    cycleId,
    innings,
    seq: last,
    target,
    limit,
    done,
    projection,
    totals: stats(total),
    overs: overs.map(stats),
    progression,
    partnerships,
    wickets,
    windows,
    phases: Object.entries(phases).map(([name, t]) => ({ name, ...stats(t) })),
    milestones,
    turningPoints,
    batters: [...batters.values()],
    bowlers: [...bowlers.values()].map((b) => ({ ...stats(b), spells: b.spells.map(stats) })),
  };
}

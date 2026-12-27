import { endpoints } from './api.js';
import React, { useEffect, useMemo, useState } from 'react';
import { analyse } from '../shared/analytics.js';

function Series({ a }) {
  const [mode, select] = useState('Manhattan');
  const bars = mode === 'Manhattan',
    rate = mode === 'Run rates';
  const rows = a.overs;
  const max = Math.max(
    1,
    ...rows.flatMap((o) =>
      bars ? [o.runs] : rate ? [o.end.current, o.end.required] : [o.end.runs],
    ),
  );
  const y = (v) => 134 - (118 * v) / max;
  const x = (o) => 34 + o.over * 14;
  const points = (key) =>
    rows
      .filter((o) => o.end[key] != null)
      .map((o) => x(o) + ',' + y(o.end[key]))
      .join(' ');
  return (
    <figure>
      <div className="view-strip" role="group" aria-label="Chart type">
        {['Manhattan', 'Worm', 'Run rates'].map((m) => (
          <button key={m} aria-pressed={mode === m} onClick={() => select(m)}>
            {m}
          </button>
        ))}
      </div>
      <svg
        key={mode}
        className="plot"
        role="img"
        viewBox="0 0 330 162"
        aria-label={mode + ' by over. Exact values in the table below.'}
      >
        {[0, 0.5, 1].map((k) => (
          <g key={k}>
            <path d={'M36 ' + y(max * k) + ' H326'} stroke="#ccd5e4" />
            <text x="1" y={y(max * k) + 4}>
              {Number((max * k).toFixed(1))}
            </text>
          </g>
        ))}
        {[1, 5, 10, 15, 20].map((o) => (
          <text key={o} x={34 + 14 * o} textAnchor="middle" y="154">
            {o}
          </text>
        ))}
        {bars
          ? rows.map((o) => (
              <g key={o.over}>
                <rect
                  x={x(o) - 5}
                  y={y(o.runs)}
                  width="10"
                  height={134 - y(o.runs)}
                  fill="var(--blue)"
                  rx="2"
                />
                {o.wickets > 0 && <circle cx={x(o)} cy={y(o.runs) - 5} r="3" fill="#bc354f" />}
              </g>
            ))
          : (rate ? ['current', 'required'] : ['runs']).map((k) => (
              <g key={k} stroke={k === 'required' ? '#bd4b17' : 'var(--blue)'} fill="none">
                <polyline
                  points={points(k)}
                  strokeWidth="2.5"
                  strokeDasharray={k === 'required' ? '4 3' : undefined}
                />
                {rows
                  .filter((o) => o.end[k] != null)
                  .map((o) => (
                    <circle key={o.over} cx={x(o)} cy={y(o.end[k])} r="2" />
                  ))}
              </g>
            ))}
      </svg>
      <figcaption>
        {bars
          ? 'Runs per over · dot marks a wicket over'
          : rate
            ? 'Current rate · dashed line shows required rate in a chase'
            : 'Cumulative runs by over'}{' '}
        · includes partial overs
      </figcaption>
      <details>
        <summary>Over-by-over figures</summary>
        <Grid
          labels={['Over', 'Runs', 'W', 'Total', 'CRR', 'RRR']}
          rows={rows.map((o) => [
            o.over,
            o.runs,
            o.wickets,
            o.end.runs,
            o.end.current,
            o.end.required,
          ])}
        />
      </details>
    </figure>
  );
}

function Grid({ labels, rows }) {
  return (
    <table>
      <thead>
        <tr>
          {labels.map((l) => (
            <th key={l} scope="col">
              {l}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}>
            {row.map((v, j) => (
              <td key={j}>{v ?? '–'}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Analysis({ a, names }) {
  if (!a.seq) return <p>Waiting for a delivery.</p>;
  const name = (id) => names[id] ?? 'Unknown';
  const pct = (v) => (v == null ? '–' : v + '%');
  return (
    <div className="analysis">
      <h3>
        Innings {a.innings} · {a.totals.runs}/{a.totals.wickets}
      </h3>
      <small>
        Through delivery #{a.seq}{' '}
        {a.projection != null && !a.done ? ' · At this pace ' + a.projection + ' runs' : ''}
      </small>
      <Series a={a} />
      <p>
        Boundaries {pct(a.totals.boundaryPct)} · Dots {pct(a.totals.dotPct)} · Rotation{' '}
        {pct(a.totals.rotationPct)}
      </p>
      <h3>Phases</h3>
      <Grid
        labels={['Phase', 'Balls', 'Runs', 'W', 'Rate']}
        rows={a.phases.map((p) => [p.name, p.balls, p.runs, p.wickets, p.runRate])}
      />
      <h3>Recent form</h3>
      <Grid
        labels={['Last', 'Balls', 'Runs', 'W', 'Rate']}
        rows={a.windows.map((p) => [p.window, p.balls, p.runs, p.wickets, p.runRate])}
      />
      <details>
        <summary>Partnerships and wickets</summary>
        {a.partnerships.map((p) => (
          <p key={p.from}>
            {p.players.map(name).join(' + ')} · {p.runs} ({p.balls})
          </p>
        ))}
        {a.wickets.map((w) => (
          <p key={w.seq}>
            {w.runs}/{w.wickets} · {name(w.id)} · #{w.seq}
          </p>
        ))}
      </details>
      <details>
        <summary>Batting acceleration</summary>
        <p>Strike rate by successive blocks of ten balls faced, including the current block.</p>
        {a.batters.map((b) => (
          <p key={b.id}>
            {name(b.id)} · {b.blocks.map((t) => t.strikeRate).join(' → ') || '–'}
          </p>
        ))}
      </details>
      <details>
        <summary>Bowling spells and economy</summary>
        {a.bowlers.map((b) => (
          <div key={b.id}>
            <b>{name(b.id)}</b>
            {b.spells.map((p) => (
              <p key={p.from}>
                Overs {p.from}–{p.to} · {p.wickets}/{p.runs} · economy {p.runRate ?? '–'}
              </p>
            ))}
            <p>Economy by delivery · {b.progression.map((p) => p.economy ?? '–').join(' → ')}</p>
          </div>
        ))}
      </details>
      <details>
        <summary>Milestones and key moments</summary>
        {!a.milestones.length && !a.turningPoints.length && (
          <p>No milestones or key moments yet.</p>
        )}
        {a.milestones.map((p) => (
          <p key={p.seq}>
            #{p.seq} · {name(p.id)} reached {p.mark} {p.unit}
          </p>
        ))}
        {a.turningPoints.map((p) => (
          <p key={p.seq + p.event}>
            #{p.seq} · {p.event}
          </p>
        ))}
      </details>
    </div>
  );
}

function Innings({ cycleId, innings, live }) {
  const [source, set] = useState(null),
    [attempt, retry] = useState(0);
  const extra = useMemo(
    () => live?.recent.filter((b) => b.innings === innings && b.seq > (source?.seq ?? 0)) ?? [],
    [live, source, innings],
  );
  const gap =
    source?.facts &&
    live &&
    live.lastSeq > source.seq &&
    (source.seq ? extra[0]?.seq !== source.seq + 1 : extra[0]?.legalBefore > 0);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(endpoints + '/analytics?cycleId=' + cycleId + '&innings=' + innings + '&facts=1', {
      signal: ctrl.signal,
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((value) => {
        if (!ctrl.signal.aborted) set(value);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) set({ error: true });
      });
    return () => ctrl.abort();
  }, [cycleId, innings, attempt, !!gap]);
  useEffect(() => {
    if (!extra.length || gap || !source?.facts) return;
    set({ ...source, seq: extra.at(-1).seq, facts: [...source.facts, ...extra] });
  }, [extra, gap, source]);
  if (source?.error)
    return (
      <button
        onClick={() => {
          set(null);
          retry(attempt + 1);
        }}
      >
        Retry analysis
      </button>
    );
  if (!source || gap) return <p role="status">Loading analysis…</p>;
  return <Analysis a={analyse(source.facts, source)} names={source.names} />;
}

export function Analytics({ card, live, probability: p }) {
  const [choice, choose] = useState(null);
  if (!card?.innings.length) return <p>Waiting for the first innings.</p>;
  const innings = choice ?? card.innings.at(-1).innings;
  return (
    <section className="card">
      {live && p?.cycleId === live.cycleId && p.seq <= live.lastSeq && (
        <div className="analysis">
          <h3>Win estimate · #{p.seq}</h3>
          <p>
            {live.teams[0].name} {(100 * p.home).toFixed(1)}% · Tie {(100 * p.tie).toFixed(1)}% ·{' '}
            {live.teams[1].name} {(100 * p.away).toFixed(1)}%
          </p>
          <small>
            {p.trials} simulations · {live.teams[0].name} 95% sampling interval{' '}
            {p.interval.map((n) => (n * 100).toFixed(1)).join('–')}%. Uncalibrated.
          </small>
          {p.delta != null && (
            <p>
              {p.turningPoint ? 'Large swing · ' : ''}
              {live.teams[0].name} {p.delta >= 0 ? '+' : ''}
              {(100 * p.delta).toFixed(1)} percentage points on #{p.seq}
            </p>
          )}
        </div>
      )}
      <div className="view-strip" role="group" aria-label="Analysis innings">
        {card.innings.map((i) => (
          <button
            key={i.innings}
            aria-pressed={i.innings === innings}
            onClick={() => choose(i.innings)}
          >
            Innings {i.innings}
          </button>
        ))}
      </div>
      <Innings
        key={card.cycleId + innings}
        cycleId={card.cycleId}
        innings={innings}
        live={live?.innings === innings ? live : null}
      />
    </section>
  );
}

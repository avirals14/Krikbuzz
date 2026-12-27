import { Radio, Clapperboard, ChevronDown, Play, Pause, SkipBack, SkipForward } from 'lucide-react';
import { Commentary } from './Board.jsx';
import { ResultCard } from './Community.jsx';
import React, { useState, useEffect } from 'react';
import { api } from './api.js';
import { analyse } from '../shared/analytics.js';
import { Analysis, Analytics as ArchiveAnalysis } from './Analytics.jsx';
import { Card } from './Card.jsx';

function atCursor(a, names, facts) {
  const sums = (id, n) => facts.filter((b) => b.striker === id && b.runs === n).length;
  return {
    innings: a.innings,
    extras: a.totals.extras,
    score: facts.at(-1).score,
    batting: a.batters.map((b) => ({
      ...b,
      name: names[b.id],
      dismissed: a.wickets.some((w) => w.id === b.id),
      fours: sums(b.id, 4),
      sixes: sums(b.id, 6),
      strike_rate: b.balls ? ((b.runs * 100) / b.balls).toFixed(2) : null,
    })),
    bowling: a.bowlers.map((b) => ({
      ...b,
      player_id: b.id,
      name: names[b.id],
      economy: b.runRate,
      maidens: a.overs.filter(
        (o) =>
          o.balls === 6 && !o.runs && facts.some((x) => x.over === o.over && x.bowler === b.id),
      ).length,
    })),
  };
}

export function Scenario({ scope = {}, pause = () => {} }) {
  const [msg, type] = useState(''),
    [answer, set] = useState(''),
    [busy, wait] = useState(false);
  async function ask(question) {
    if (busy || !question.trim()) return;
    pause();
    wait(true);
    set('');
    try {
      const r = await api('/ask', { question, ...scope });
      set(r.answer + (r.evidence?.through ? ' · through #' + r.evidence.through : ''));
    } catch (e) {
      set(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="scenarios">
      <h3>What if?</h3>
      <small>
        Simulation only · 15 runs uses a fresh over. A free hit rules out a bowler dismissal.
      </small>
      <div className="plot-controls">
        {[
          ['Striker out', 'What if the striker gets out?'],
          ['Two fours', 'What if the next two balls are fours?'],
          ['15-run over', 'What if the next over goes for 15?'],
        ].map(([label, q]) => (
          <button key={label} disabled={busy} onClick={() => ask(q)}>
            {label}
          </button>
        ))}
      </div>
      {scope.through && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(msg);
          }}
        >
          <input
            aria-label="Replay question"
            placeholder="Ask up to this ball"
            value={msg}
            onChange={(e) => type(e.target.value)}
            maxLength={250}
          />
          <button className="primary" disabled={busy}>
            Ask replay
          </button>
        </form>
      )}
      <p role="status">{busy ? 'Computing…' : answer}</p>
    </div>
  );
}

function FinalReport({ past, TeamName }) {
  const { result, innings } = past.data;
  const names = [past.h.home, past.h.away];
  return (
    <section>
      <h3>
        {result.tie ? (
          'Tied match'
        ) : (
          <>
            <TeamName name={names[innings.findIndex((i) => i.team === result.winner)]} /> won by{' '}
            {result.wickets ? result.wickets + ' wickets' : result.runs + ' runs'}
          </>
        )}
      </h3>
      {innings.map((i, n) => {
        const top = [...i.batting].sort((a, b) => b.runs - a.runs)[0];
        const best = [...i.bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
        return (
          <p key={n}>
            Innings {n + 1} · <TeamName name={names[n]} /> {i.score.runs}/{i.score.wickets} · Top
            score {top.name} {top.runs} ({top.balls})
            {best?.wickets > 0
              ? ' · ' + best.name + ' took ' + best.wickets + ' for ' + best.runs
              : ''}
          </p>
        );
      })}
    </section>
  );
}
export function Archive({ past, back, TeamName }) {
  const [section, switchTo] = useState('Scorecard');
  const replay = section === 'Replay match';
  return (
    <>
      <h2 className="fixture-heading">
        <TeamName name={past.h.home} /> vs <TeamName name={past.h.away} />
        <time dateTime={past.h.completedAt}>{new Date(past.h.completedAt).toLocaleString()}</time>
      </h2>
      <div className="replay-tools">
        <button onClick={() => switchTo(replay ? 'Scorecard' : 'Replay match')}>
          <Clapperboard size={16} />
          {replay ? 'Full scorecard' : 'Replay match'}
        </button>
        <button onClick={back}>
          <Radio size={16} />
          Return to live
        </button>
      </div>
      {!replay && (
        <div className="view-strip archive-views" role="group" aria-label="Match report">
          {['Scorecard', 'Commentary', 'Analysis'].map((x) => (
            <button key={x} aria-pressed={section === x} onClick={() => switchTo(x)}>
              {x}
            </button>
          ))}
        </div>
      )}
      {replay ? (
        <Timeline fixture={past.h} TeamName={TeamName} />
      ) : section === 'Commentary' ? (
        <Commentary cycleId={past.h.cycleId} />
      ) : section === 'Analysis' ? (
        <ArchiveAnalysis card={past.data} />
      ) : (
        <>
          <FinalReport past={past} TeamName={TeamName} />
          <ResultCard past={past} />
          <Card card={past.data} />
        </>
      )}
    </>
  );
}

function Timeline({ fixture, TeamName }) {
  const { cycleId } = fixture;
  const [data, set] = useState(null),
    [cursor, seek] = useState(0),
    [playing, play] = useState(false),
    [speed, change] = useState(1);
  useEffect(() => {
    let active = true;
    Promise.all(
      [1, 2]
        .map((i) => api('/analytics?facts=1&cycleId=' + cycleId + '&innings=' + i))
        .concat(api('/probabilities?cycleId=' + cycleId)),
    )
      .then(([first, second, prob]) => {
        if (active) set({ first, second, prob, balls: [...first.facts, ...second.facts] });
      })
      .catch(() => {
        if (active) set({ error: true });
      });
    return () => {
      active = false;
    };
  }, [cycleId]);
  useEffect(() => {
    if (!playing) return;
    if (cursor >= data.balls.length - 1) {
      play(false);
      return;
    }
    const timer = setTimeout(() => seek(cursor + 1), 2500 / speed);
    return () => clearTimeout(timer);
  }, [playing, cursor, data, speed]);
  if (!data) return <p>Loading replay…</p>;
  if (data.error || !data.balls.length)
    return <p>Replay unavailable. Reopen the match to retry.</p>;
  const { balls, first, second, prob } = data;
  const b = balls[cursor],
    meta = b.innings === 1 ? first : second;
  const prefix = meta.facts.filter((x) => x.seq <= b.seq);
  const a = analyse(prefix, meta);
  const odds = prob.estimates.find((e) => e.seq === b.seq);
  const jump = (i) => {
    play(false);
    seek(i);
  };
  const shortcut = (test) => balls.findIndex((x, i) => i > cursor && test(x));
  return (
    <div className="timeline">
      <h3>
        Replay · #{b.seq} · {b.score.runs}/{b.score.wickets} ({b.score.overs})
      </h3>
      <p>
        {meta.names[b.striker]} · {b.isWicket ? 'Wicket' : b.totalRuns + ' runs'} {b.extraType}
      </p>
      {odds && (
        <p>
          Simulation estimate · <TeamName name={fixture.home} /> {(100 * odds.home).toFixed(1)}% ·{' '}
          <TeamName name={fixture.away} /> {(100 * odds.away).toFixed(1)}% · Tie{' '}
          {(100 * odds.tie).toFixed(1)}%
        </p>
      )}
      <input
        type="range"
        aria-label="Delivery"
        min="0"
        max={balls.length - 1}
        value={cursor}
        onChange={(e) => jump(+e.target.value)}
      />
      <div className="replay-tools transport">
        <button disabled={!cursor} onClick={() => jump(cursor - 1)}>
          <SkipBack size={15} />
          Previous
        </button>
        <button disabled={cursor === balls.length - 1} onClick={() => play(!playing)}>
          {playing ? <Pause size={15} /> : <Play size={15} />}
          {playing ? 'Pause' : 'Play'}
        </button>
        <button disabled={cursor === balls.length - 1} onClick={() => jump(cursor + 1)}>
          Next
          <SkipForward size={15} />
        </button>
      </div>
      <div className="replay-settings">
        <details
          onToggle={(e) => {
            if (e.currentTarget.open) play(false);
          }}
        >
          <summary>
            Innings {b.innings} · Over {b.over}
            <ChevronDown size={15} />
          </summary>
          {[1, 2].map((n) => (
            <div key={n} className="over-grid" role="group" aria-label={'Innings ' + n}>
              <b>Innings {n}</b>
              {balls.map(
                (x, i) =>
                  x.innings === n &&
                  x.ball === 1 && (
                    <button
                      key={x.seq}
                      aria-label={'Innings ' + n + ' Over ' + x.over}
                      aria-pressed={b.innings === n && b.over === x.over}
                      onClick={(e) => {
                        jump(i);
                        const menu = e.currentTarget.closest('details');
                        menu.open = false;
                        menu.querySelector('summary').focus({ preventScroll: true });
                      }}
                    >
                      {x.over}
                    </button>
                  ),
              )}
            </div>
          ))}
        </details>
        <div className="view-strip speed" role="group" aria-label="Playback speed">
          {[1, 2, 5, 10].map((v) => (
            <button key={v} aria-pressed={speed === v} onClick={() => change(v)}>
              {v}×
            </button>
          ))}
        </div>
      </div>
      <div className="replay-tools">
        {[
          ['Next wicket', (x) => x.isWicket],
          ['Next boundary', (x) => x.runs >= 4],
        ].map(([label, test]) => {
          const index = shortcut(test);
          return (
            <button key={label} disabled={index < 0} onClick={() => jump(index)}>
              {label}
            </button>
          );
        })}
      </div>
      <Scenario
        key={b.seq}
        pause={() => play(false)}
        scope={{ cycleId, innings: b.innings, through: b.seq }}
      />
      <Card card={{ innings: [atCursor(a, meta.names, prefix)] }} />
      <Analysis a={a} names={meta.names} />
    </div>
  );
}

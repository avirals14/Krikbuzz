import React, { useState, useEffect } from 'react';
import { ArrowUpRight, ArrowRight, ChevronRight, Search } from 'lucide-react';
import { api, matchId } from './api.js';

const codes = {
  'South Africa': 'RSA',
  India: 'IND',
  Australia: 'AUS',
  'New Zealand': 'NZ',
  England: 'ENG',
  Pakistan: 'PAK',
  'Sri Lanka': 'SL',
  'West Indies': 'WI',
};
const stamp = (date) =>
  new Date(date).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
const link = (id) => (id === matchId ? '#Match' : '/?match=' + encodeURIComponent(id) + '#Match');

function Ticket({ game: g, Flag, open }) {
  const names = [g.home, g.away],
    winner = g.result?.winner === g.homeId ? g.home : g.away;
  const margin = g.result?.wickets || g.result?.runs;
  return (
    <button
      className="ticket"
      onClick={() => {
        if (g.matchId && g.matchId !== matchId)
          location.href = '/?match=' + encodeURIComponent(g.matchId) + '#History/' + g.cycleId;
        else open(g);
      }}
    >
      <span className="cap">
        T20 · Final <time>{stamp(g.completedAt)}</time>
      </span>
      {names.map((name, i) => {
        const side = g.scores?.[i];
        return (
          <span key={name} className="ticket-team">
            <Flag team={name} />
            {name}
            {side && (
              <b>
                {side.runs}/{side.wickets}{' '}
                <small>
                  ({Math.floor(side.balls / 6)}.{side.balls % 6})
                </small>
              </b>
            )}
          </span>
        );
      })}
      <span className="verdict">
        {g.result?.tie
          ? 'Match tied'
          : g.homeId && margin
            ? winner +
              ' won by ' +
              margin +
              (g.result.wickets ? ' wicket' : ' run') +
              (margin === 1 ? '' : 's')
            : 'Open scorecard'}
        <ArrowUpRight />
      </span>
    </button>
  );
}

function LiveTicket({ m, Flag, status }) {
  const batting = m.teams.find((t) => t.id === m.battingTeam),
    other = m.teams.find((t) => t.id !== m.battingTeam);
  return (
    <a className="feature" href={link(m.id)}>
      <div className="cap">
        <span className="signal" data-live={status === "Live"}>● {status}</span> {m.id==="demo"?"Demo · ":""}T20 <i /> {m.innings === 1 ? '1st' : '2nd'}{' '}
        innings
      </div>
      <div className="cover-teams">
        <div>
          <Flag team={batting.name} />
          {batting.name}
          <b className="score-tick" key={m.score.runs+"-"+m.score.wickets}>
            {m.score.runs}/{m.score.wickets}
          </b>
          <small>{m.score.overs} ov</small>
        </div>
        <div>
          <Flag team={other.name} />
          {other.name}
          <b>{m.target ? m.target - 1 : '—'}</b>
          {!m.target && <small>Yet to bat</small>}
        </div>
      </div>
      <p>
        {m.target
          ? batting.name + ' need ' + m.remainingRuns + ' off ' + m.remainingBalls
          : batting.name + ' batting'}{' '}
        · CRR {m.score.runRate.toFixed(2)}
      </p>
      <span className="enter">
        Match centre <ArrowRight />
      </span>
    </a>
  );
}

function Spotlight({ m, card, Flag, status, probability }) {
  const line = card?.innings.find((i) => i.innings === m.innings);
  const odds =
    probability?.cycleId === m.cycleId && probability.seq <= m.lastSeq ? probability : null;
  return (
    <div className="spotlight">
      <LiveTicket {...{ m, Flag, status }} />
      <div className="insight">
        <h2>At the crease</h2>
        {[m.striker, m.nonStriker, m.bowler].map((p, i) => {
          const stat =
            i === 2
              ? line?.bowling.find((x) => x.player_id === p.id)
              : line?.batting.find((x) => x.id === p.id);
          return (
            <div className="performer" key={p.id}>
              <span>
                {p.name}
                {!i && <sup aria-label="on strike">✱</sup>}
              </span>
              <b>
                {stat
                  ? i === 2
                    ? stat.wickets + ' / ' + stat.runs
                    : stat.runs + ' (' + stat.balls + ')'
                  : '–'}
              </b>
            </div>
          );
        })}
        <div className="pulse">
          <div className="cap">This over</div>
          {m.recent
            .filter((b) => b.innings === m.innings && b.over === m.currentOver)
            .map((b) => (
              <span key={b.seq} className={'chip c' + (b.isWicket ? 'W' : b.runs)}>
                {b.isWicket ? 'W' : b.extraType || b.runs}
              </span>
            ))}
          {Array.from({ length: 6 - (m.legalBalls % 6) }, (_, i) => (
            <i key={i} />
          ))}
        </div>
        {odds && (
          <div className="odds">
            <div className="cap">
              Win estimate <span>#{odds.seq}</span>
            </div>
            <div className="rail">
              <i style={{ width: odds.home * 100 + '%' }} />
              <i style={{ width: odds.away * 100 + '%' }} />
            </div>
            <div>
              {[odds.home, odds.tie, odds.away].map((v, i) => (
                <span key={i}>
                  {[codes[m.teams[0].name], 'Tie', codes[m.teams[1].name]][i]}{' '}
                  {(100 * v).toFixed(1)}%
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function Board({ m, card, status, probability, history, historyError, Flag, open }) {
  const [filter, choose] = useState('All'),
    [query, search] = useState(''),
    [others, set] = useState([]),
    [error, fail] = useState(false);
  const [all, update] = useState(null);
  const [more, append] = useState([]),
    [done, end] = useState(false),
    [busy, wait] = useState(false),
    [problem, warn] = useState(false);
  useEffect(() => {
    let active = true,
      timer;
    async function refresh() {
      try {
        const { matches } = await api('/api/matches');
        const list = matches.filter((x) => x.id !== matchId && x.status !== 'completed');
        if (matches.length > 1) {
          const combined = await api('/history?scope=all&limit=10').catch(() => null);
          if (active && combined) update(combined.history);
        } else if (active) update(null);
        const responses = await Promise.allSettled(
          list.map((x) => api('/api/matches/' + encodeURIComponent(x.id))),
        );
        if (active) {
          set(responses.filter((x) => x.status === 'fulfilled').map((x) => x.value));
          fail(responses.some((x) => x.status === 'rejected'));
        }
      } catch {
        if (active) fail(true);
      } finally {
        if (active) timer = setTimeout(refresh, 15000);
      }
    }
    refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);
  const previous = all ?? history?.history ?? [];
  async function next() {
    wait(true);
    warn(false);
    try {
      const { history: rows } = await api(
        '/history?' +
          (all ? 'scope=all&' : '') +
          'limit=10&offset=' +
          (previous.length + more.length),
      );
      append([...more, ...rows]);
      end(rows.length < 10);
    } catch {
      warn(true);
    } finally {
      wait(false);
    }
  }
  const results = [...new Map([...previous, ...more].map((h) => [h.cycleId, h])).values()];
  const matches = (names) =>
    names.some((n) => n.toLowerCase().includes(query.trim().toLowerCase()));
  const live = [m, ...others].filter((x) => x && matches(x.teams.map((t) => t.name)));
  const finished = results.filter((h) => matches([h.home, h.away]));
  return (
    <div className="board">
      <div className="mast">
        <h1>
          Matchday<span>.</span>
        </h1>
        <div className="switch">
          {['All', 'Live', 'Results'].map((x) => (
            <button key={x} aria-pressed={filter === x} onClick={() => choose(x)}>
              {x==='Live'?'In play':x}
            </button>
          ))}
        </div>
        <label className="lookup">
          <Search />
          <input
            aria-label="Find a team"
            type="search"
            placeholder="Find a team"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </div>
      {filter !== 'Results' && (
        <>
          {live.map((x) =>
            x.id === matchId ? (
              <Spotlight
                key={x.id}
                {...{
                  m: x,
                  card,
                  Flag,
                  probability,
                  status: matchId.startsWith('sandbox-') ? 'Sandbox' : status,
                }}
              />
            ) : (
              <LiveTicket
                key={x.id}
                m={x}
                Flag={Flag}
                status={x.id.startsWith('sandbox-') ? 'Sandbox' : x.status || 'Live'}
              />
            ),
          )}
          {!live.length && (
            <p role="status">
              {m ? 'No matches in play for this selection.' : 'Connecting to the match…'}
            </p>
          )}
          {error && <p>Could not refresh the full fixture list. Retrying…</p>}
        </>
      )}
      {filter !== 'Live' && (
        <>
          <div className="results-title">
            <h2>{filter === 'All' ? 'Recent results' : 'Results'}</h2>
            <span>Scorecards &amp; commentary</span>
          </div>
          <div className="results">
            {finished.map((game) => (
              <Ticket key={game.cycleId} {...{ game, Flag, open }} />
            ))}
          </div>
          {!finished.length && (
            <p>
              {historyError
                ? 'Unable to load results.'
                : history
                  ? 'No matching results loaded.'
                  : 'Loading results…'}
            </p>
          )}
          {!done && previous.length === 10 && (
            <button className="older" disabled={busy} onClick={next}>
              {busy ? 'Loading…' : problem ? 'Retry' : 'Older matches'} <ChevronRight />
            </button>
          )}
        </>
      )}
    </div>
  );
}

export function Commentary({ cycleId }) {
  const [rows, set] = useState(),
    [part, select] = useState(1),
    [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    api('/commentary?cycleId=' + cycleId)
      .then((r) => {
        if (active) set(r.lines);
      })
      .catch(() => {
        if (active) set(null);
      });
    return () => {
      active = false;
    };
  }, [cycleId, attempt]);
  if (rows === null)
    return (
      <button
        onClick={() => {
          set();
          retry(attempt + 1);
        }}
      >
        Retry commentary
      </button>
    );
  if (!rows) return <p role="status">Loading commentary…</p>;
  const lines = rows.filter((x) => x.innings === part);
  return (
    <div className="archive-lines">
      <div className="view-strip" role="group" aria-label="Commentary innings">
        {[1, 2].map((i) => (
          <button key={i} aria-pressed={i === part} onClick={() => select(i)}>
            Innings {i}
          </button>
        ))}
      </div>
      {!lines.length && <p>No deliveries recorded.</p>}
      {lines.map((l) => (
        <article key={l.seq}>
          <time>
            {l.over}.{l.ball}
          </time>
          <span className={'chip c' + l.mark}>{l.mark}</span>
          <div>
            <b>
              {l.bowler} to {l.batter}
            </b>
            <p>{l.line}</p>
          </div>
          <strong>{l.score}</strong>
        </article>
      ))}
    </div>
  );
}

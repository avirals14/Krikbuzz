import React, { useEffect, useState } from 'react';
import { Activity, ArrowUpRight, ShieldCheck, Play } from 'lucide-react';
import { api } from './api.js';
import { Talk } from './Fans.jsx';
export function LiveCricket({ fan, login }) {
  const [selected, select] = useState(() => location.hash.split('/')[1]);
  useEffect(() => {
    const sync = () => select(location.hash.split('/')[1]);
    addEventListener('hashchange', sync);
    return () => removeEventListener('hashchange', sync);
  }, []);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let disposed = false;
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch('/api/live/cricket', { signal: controller.signal });
        if (!response.ok) throw new Error('Live scores unavailable');
        const value = await response.json();
        if (!disposed) {
          setData(value);
          setFailed(false);
        }
      } catch {
        if (!disposed && !controller.signal.aborted) setFailed(true);
      } finally {
        if (!disposed) setLoading(false);
      }
    }
    refresh();
    const timer = setInterval(refresh, 60_000);
    return () => {
      disposed = true;
      clearInterval(timer);
      controller.abort();
    };
  }, [retry]);
  const game = data?.matches.find((m) => m.id === selected);
  return (
    <section className="live-cricket">
      <h2>
        <Activity /> Live cricket
        <small>Refreshes every 60 seconds</small>
      </h2>
      {loading && !data && <p role="status">Loading live scores…</p>}
      {failed && (
        <p role="alert">
          Live scores are temporarily unavailable. {data && 'Showing the last successful refresh.'}{' '}
          <button
            className="link"
            onClick={() => {
              setLoading(true);
              setRetry((n) => n + 1);
            }}
          >
            Retry
          </button>
        </p>
      )}
      {data?.matches.length === 0 && <p>No live cricket matches right now.</p>}
      {selected && (
        <a className="back-link" href="#Live">
          ← All live fixtures
        </a>
      )}
      {selected && data && !game && <p>This fixture is no longer in the live feed.</p>}
      {game ? (
        <RealMatch key={game.id} {...{ game, fan, login }} />
      ) : (
        <div className="real-grid">
          {data?.matches.map((match) => (
            <article
              className="box live-match"
              key={match.url || match.home + '-' + match.away + match.time}
              aria-label={`${match.home} versus ${match.away}, ${match.statusText || match.status}`}
            >
              <div className="live-match-heading">
                <span className={match.status === 'live' ? 'live' : 'offline'}>
                  {match.statusText || match.status}
                </span>
                <span>{match.competition}</span>
              </div>
              <div className="live-match-teams">
                <div>
                  {match.homeLogo?.startsWith('https://img.thesports.com/') && (
                    <img src={match.homeLogo} alt="" loading="lazy" />
                  )}
                  <b>{match.home}</b>
                  <strong>{match.homeScore}</strong>
                </div>
                <div>
                  {match.awayLogo?.startsWith('https://img.thesports.com/') && (
                    <img src={match.awayLogo} alt="" loading="lazy" />
                  )}
                  <b>{match.away}</b>
                  <strong>{match.awayScore}</strong>
                </div>
              </div>
              {(match.homeInnings.length > 0 || match.awayInnings.length > 0) && (
                <p className="innings-detail">
                  Innings:{' '}
                  {[...match.homeInnings, ...match.awayInnings]
                    .map((innings) => `${innings.runs}/${innings.wickets} (${innings.overs})`)
                    .join(' · ')}
                </p>
              )}
              <a href={'#Live/' + match.id}>
                Match centre <ArrowUpRight size={16} />
              </a>
            </article>
          ))}
        </div>
      )}
      <a
        className="sportscore-credit"
        href="https://sportscore.com/"
        target="_blank"
        rel="noreferrer"
      >
        Powered by SportScore
      </a>
    </section>
  );
}
export function AdminPage({ match }) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  async function advance() {
    setBusy(true);
    setFeedback(null);
    try {
      const ball = await api('/simulate', {});
      setFeedback({
        text: `Delivery ${ball.seq} recorded · ${ball.score.runs}/${ball.score.wickets}`,
        error: false,
      });
    } catch (error) {
      setFeedback({ text: error.message, error: true });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="box admin-page">
      <h2>
        <ShieldCheck /> Admin controls
      </h2>
      <p>
        Advance {match.teams.map((t) => t.name).join(' vs ')} ({match.id}) by one simulated
        delivery. {match.id === 'demo' && 'The automatic simulator stays on.'}
      </p>
      <div className="admin-stats">
        <div>
          <small>Current score</small>
          <strong>
            {match.score.runs}/{match.score.wickets}
          </strong>
        </div>
        <div>
          <small>Innings and over</small>
          <strong>
            {match.innings} · {match.score.overs} overs
          </strong>
        </div>
        <div>
          <small>Delivery sequence</small>
          <strong>{match.lastSeq}</strong>
        </div>
      </div>
      <button className="primary admin-action" onClick={advance} disabled={busy}>
        <Play />
        {busy ? 'Advancing…' : 'Advance one delivery'}
      </button>
      {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
    </section>
  );
}

function RealMatch({ game: initial, fan, login }) {
  const path = '/api/live/' + initial.id;
  const [room, set] = useState(),
    [error, fail] = useState(false),
    [now, tick] = useState(Date.now()),
    [tab, select] = useState('Scorecard');
  const [busy, lock] = useState(false),
    [message, say] = useState('');
  useEffect(() => {
    let alive = true,
      timer;
    async function refresh() {
      try {
        const d = await api(path + '/room');
        if (alive) {
          set({ ...d, offset: d.now - Date.now() });
          fail(false);
        }
      } catch {
        if (alive) fail(true);
      } finally {
        if (alive) timer = setTimeout(refresh, 3500);
      }
    }
    refresh();
    const clock = setInterval(() => tick(Date.now()), 1000);
    return () => {
      alive = false;
      clearInterval(clock);
      clearTimeout(timer);
    };
  }, [path]);
  const game = room?.game || initial;
  const left = room ? Math.max(0, Math.ceil((room.close - now - room.offset) / 1000)) : 0;
  const id = 'sport:' + game.id + ':' + fan?.user.id;
  const saved = localStorage.getItem(id);
  const pick = room && saved?.startsWith(room.stamp + ':') ? saved.split(':')[1] : null;
  useEffect(() => say(''), [room?.stamp, fan?.user.id]);
  async function submit(bucket) {
    if (!fan) return login();
    lock(true);
    try {
      await api(path + '/picks', { bucket, stamp: room.stamp });
      localStorage.setItem(id, room.stamp + ':' + bucket);
      say('Pick saved');
    } catch {
      say('Round closed or pick already submitted.');
    } finally {
      lock(false);
    }
  }
  return (
    <div className="real-room">
      <div>
        <section className="real-score">
          <small>
            {game.competition} · {game.statusText || game.status}
          </small>
          {['home', 'away'].map((side) => (
            <div key={side}>
              {game[side + 'Logo']?.startsWith('https://img.thesports.com/') && (
                <img alt="" src={game[side + 'Logo']} />
              )}
              <b>{game[side]}</b>
              <strong>{game[side + 'Score']}</strong>
            </div>
          ))}
          {room && <small>Checked {new Date(room.stamp).toLocaleTimeString()} · SportScore</small>}
        </section>
        {error && <p role="alert">Live refresh unavailable. Retrying…</p>}
        <section className="box">
          <div className="view-strip">
            {['Scorecard', 'Updates', 'Leaderboard'].map((x) => (
              <button key={x} aria-pressed={tab === x} onClick={() => select(x)}>
                {x}
              </button>
            ))}
          </div>
          {tab === 'Scorecard' &&
            ['home', 'away'].map((s) => (
              <section className="real-side" key={s}>
                <h3>{game[s]}</h3>
                {game[s + 'Innings'].map((i, n) => {
                  const [o, b = 0] = i.overs.split('.').map(Number),
                    balls = 6 * o + b;
                  return (
                    <p key={n}>
                      {i.superOver ? 'Super over' : 'Innings ' + (n + 1)} ·{' '}
                      <b>
                        {i.runs}/{i.wickets}
                      </b>{' '}
                      · {i.overs} ov{' '}
                      {balls > 0 && b < 6 ? ' · RR ' + ((i.runs * 6) / balls).toFixed(2) : ''}
                    </p>
                  );
                })}
                {!game[s + 'Innings'].length && <p>Innings details pending</p>}
              </section>
            ))}
          {tab === 'Updates' && (
            <>
              <p>Recorded score changes · newest first</p>
              {room?.frames.map((f) => (
                <p className="real-side" key={f.stamp}>
                  <small>
                    {new Date(f.stamp).toLocaleTimeString()} · {f.state}
                  </small>
                  <br />
                  {f.scores}
                </p>
              ))}
            </>
          )}
          {tab === 'Leaderboard' &&
            (room?.leaders.length ? (
              room.leaders.map((x, i) => (
                <p key={i}>
                  {i + 1}. {x.name} · {x.points} pts
                </p>
              ))
            ) : (
              <p>Rankings appear after a round is scored.</p>
            ))}
          {game.url && (
            <a className="link" target="_blank" rel="noreferrer" href={game.url}>
              Full details on SportScore ↗
            </a>
          )}
        </section>
      </div>
      <div>
        <section className="box">
          <h2>Predict the next update</h2>
          <p>
            Runs added by the next score refresh. Exact +10 · adjacent +3. Breaks and unchanged
            feeds are void.
          </p>
          {room?.actual != null && <p>Last scored round · {room.actual} runs</p>}
          {room && !error && room.close > 0 ? (
            <>
              <div className="choices">
                {['0-5', '6-10', '11+'].map((b) => (
                  <button
                    key={b}
                    disabled={!!pick || !left || busy}
                    aria-pressed={pick === b}
                    onClick={() => submit(b)}
                  >
                    {b}
                  </button>
                ))}
              </div>
              <p role="status">
                {pick
                  ? 'Locked · ' + pick
                  : message ||
                    (left
                      ? (fan ? 'Pick now' : 'Sign in to predict') + ' · ' + left + 's'
                      : 'Locked until the next update')}
              </p>
            </>
          ) : (
            <p>{room ? 'Predictions paused' : 'Checking match…'}</p>
          )}
        </section>
        <Talk livePath={path} scope={game.id} fan={fan} login={login} chat={room} failed={error} />
      </div>
    </div>
  );
}

import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity,
  Radio,
  History,
  Trophy,
  Send,
  Mic,
  Sparkles,
  Bell,
  Target,
  MessageCircle,
  ChevronRight,
  X,
  UserRound,
  ArrowUpRight,
  ShieldCheck,
  Play,
} from 'lucide-react';
import './style.css';

const flags = import.meta.glob(
  '../node_modules/flag-icons/flags/4x3/{in,au,gb-eng,nz,pk,za,lk}.svg',
  {
    eager: true,
    import: 'default',
    query: '?url',
  },
);
const countries = {
  India: 'in',
  Australia: 'au',
  England: 'gb-eng',
  Pakistan: 'pk',
  'New Zealand': 'nz',
  'South Africa': 'za',
  'Sri Lanka': 'lk',
};
const endpoints = '/api/matches/demo';
const saved = () => {
  const f = JSON.parse(localStorage.getItem('fan') || 'null');
  if (f?.expires > Date.now()) return f;
  return null;
};
const errors = {
  401: 'Please sign in again.',
  403: 'Only fans can predict.',
  409: 'This over has locked or you already predicted.',
  422: 'That message was blocked. Keep it respectful.',
  429: 'Five messages in ten seconds. Try again shortly.',
  503: 'Moderation unavailable. Try again soon.',
};
async function api(path = '', body, signal) {
  const token = saved()?.token;
  const r = await fetch(
    path.startsWith('/api/') ? path : endpoints + path,
    body
      ? {
          method: 'POST',
          signal,
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: 'Bearer ' + token } : {}),
          },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!r.ok) {
    const code = (await r.json().catch(() => null))?.error?.code;
    throw Error(
      {
        EMAIL_EXISTS: 'This email is registered. Sign in instead.',
        INVALID_CREDENTIALS: 'Check your email and password.',
        INVALID_INPUT: 'Check the fields and try again.',
      }[code] ||
        (r.status === 403 && path === '/simulate' ? 'Administrator access required.' : '') ||
        errors[r.status] ||
        'Could not load data. Please retry.',
    );
  }
  return r.json();
}
function Flag({ team }) {
  const src = flags['../node_modules/flag-icons/flags/4x3/' + countries[team] + '.svg'];
  return src ? <img className="flag" alt="" src={src} /> : <span className="wi">WI</span>;
}
const mark = (b) => (b.isWicket ? 'W' : b.extraType || b.runs);
function Chip({ b }) {
  return <span className={'chip c' + mark(b)}>{mark(b)}</span>;
}
function useMatch() {
  const [data, set] = useState({}),
    [status, state] = useState('Connecting');
  useEffect(() => {
    let disposed = false,
      ws,
      timer,
      last,
      delay = 500;
    const requests = {};
    async function refresh(key, path) {
      const version = (requests[key] = (requests[key] || 0) + 1);
      try {
        const value = await api(path);
        if (disposed || version !== requests[key]) return;
        if (key === 'm') {
          if (value.lastSeq < last) return;
          if (last == null) last = value.lastSeq;
        }
        set((d) => ({ ...d, [key]: value, [key + 'Error']: false }));
      } catch {
        if (!disposed && version === requests[key]) set((d) => ({ ...d, [key + 'Error']: true }));
      }
    }
    function sync() {
      refresh('m', '');
      refresh('card', '/scorecard');
      refresh('u', '/updates');
      refresh('board', '/leaderboard');
      refresh('history', '/history?limit=10');
    }
    function retry() {
      if (disposed) return;
      state(navigator.onLine ? 'Reconnecting' : 'Offline');
      timer = setTimeout(connect, delay);
      delay = Math.min(6000, delay * 2);
    }
    async function connect() {
      await refresh('m', '');
      if (disposed) return;
      if (last == null || !navigator.onLine) return retry();
      ws = new WebSocket(
        (location.protocol === 'https:' ? 'wss' : 'ws') +
          '://' +
          location.host +
          '/ws?matchId=demo&fans=1&since=' +
          last,
      );
      ws.onopen = () => {
        delay = 500;
        state('Live');
        sync();
        refresh('chat', '/chat');
      };
      ws.onclose = retry;
      ws.onmessage = ({ data }) => {
        const b = JSON.parse(data);
        if (b.type === 'chat') return refresh('chat', '/chat');
        if (b.type === 'updates') return refresh('u', '/updates');
        if (b.seq <= last) return;
        if (b.seq !== last + 1) return ws.close();
        last = b.seq;
        set((d) =>
          d.m.lastSeq >= b.seq || d.m.cycleId !== b.cycleId || d.m.innings !== b.innings
            ? d
            : {
                ...d,
                m: {
                  ...d.m,
                  score: b.score,
                  lastSeq: b.seq,
                  recent: [...d.m.recent.slice(-11), b],
                },
              },
        );
        sync();
      };
    }
    refresh('card', '/scorecard');
    connect();
    const poll = setInterval(() => {
      refresh('chat', '/chat');
      refresh('u', '/updates');
      if (ws?.readyState !== 1) sync();
    }, 6000);
    return () => {
      disposed = true;
      clearTimeout(timer);
      clearInterval(poll);
      ws?.close();
    };
  }, []);
  return { ...data, status };
}
function Login({ close, done }) {
  const [signup, toggle] = useState(false),
    [error, fail] = useState(''),
    [busy, wait] = useState(false);
  const dialog = useRef();
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  async function submit(e) {
    e.preventDefault();
    wait(true);
    try {
      const f = await api(
        '/api/auth/' + (signup ? 'signup' : 'login'),
        Object.fromEntries(new FormData(e.target)),
      );
      f.expires = Date.now() + 3595000;
      localStorage.setItem('fan', JSON.stringify(f));
      done(f);
      close();
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <dialog ref={dialog} onCancel={close}>
      <button className="close" aria-label="Close" onClick={close}>
        <X />
      </button>
      <h2>{signup ? 'Join Krikbuzz' : 'Sign in'}</h2>
      <form onSubmit={submit}>
        {signup && (
          <label>
            Display name
            <input name="name" maxLength="80" required />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" required />
        </label>
        <label>
          Password
          <input name="password" type="password" minLength="8" required />
        </label>
        <p role="alert">{error}</p>
        <button className="primary" disabled={busy}>
          {busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <button
        className="link"
        onClick={() => {
          toggle(!signup);
          fail('');
        }}
      >
        {signup ? 'Already registered? Sign in' : 'New fan? Create an account'}
      </button>
    </dialog>
  );
}
function Prediction({ p, fan, login }) {
  const key = fan && p ? 'pick' + fan.user.id + p.cycleId + p.innings + '-' + p.over : '';
  const [pick, choose] = useState(''),
    [msg, say] = useState(''),
    [busy, wait] = useState(false);
  const stored = localStorage.getItem(key);
  async function lock() {
    if (!fan) return login();
    wait(true);
    try {
      await api('/predictions', { ...p, bucket: pick });
      localStorage.setItem(key, pick);
      say('Prediction saved.');
    } catch (e) {
      say(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="box predict">
      <h2>
        <Target />
        Predict the over <small>+10 pts</small>
      </h2>
      {p ? (
        <>
          <p>
            How many runs in <b>over {p.over}</b>?
          </p>
          <div className="choices">
            {['0-5', '6-10', '11+'].map((x) => (
              <button
                key={x}
                disabled={!!stored || busy}
                aria-pressed={(stored || pick) === x}
                onClick={() => choose(x)}
              >
                {x}
              </button>
            ))}
          </div>
          <button
            className="primary"
            disabled={!!stored || busy || (!pick && !!fan)}
            onClick={lock}
          >
            {stored
              ? 'Prediction saved'
              : busy
                ? 'Saving…'
                : fan
                  ? 'Lock prediction'
                  : 'Sign in to predict'}{' '}
            <ChevronRight size={17} />
          </button>
          {!stored && msg && <p role="status">{msg}</p>}
        </>
      ) : (
        <p>Waiting for the next prediction window.</p>
      )}
    </section>
  );
}
function Talk({ chat, fan, login, failed, scope }) {
  const [ask, mode] = useState(false),
    [msg, type] = useState(''),
    [reply, answer] = useState(''),
    [busy, wait] = useState(false);
  const log = useRef();
  const pending = useRef(null);
  useEffect(() => {
    if (pending.current || ask) {
      answer('');
      wait(false);
      pending.current = null;
    }
    return () => pending.current?.abort();
  }, [scope]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [chat?.messages.at(-1)?.id, ask]);
  async function send(e) {
    e.preventDefault();
    if (!ask && !fan) return login();
    if (!msg.trim()) return;
    const request = new AbortController();
    pending.current = ask ? request : null;
    wait(true);
    try {
      const r = await api(
        ask ? '/ask' : '/chat',
        ask ? { question: msg } : { text: msg },
        request.signal,
      );
      if (request.signal.aborted) return;
      answer(r.answer || '');
      type('');
    } catch (e) {
      if (!request.signal.aborted) answer(e.message);
    } finally {
      if (!request.signal.aborted) wait(false);
    }
  }
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  return (
    <section className="box talk">
      <div className="tabs">
        {['Fan chat', 'Ask the match'].map((x, i) => (
          <button
            key={x}
            disabled={busy}
            aria-pressed={ask === !!i}
            onClick={() => {
              mode(!!i);
              answer('');
              type('');
            }}
          >
            {i ? <Sparkles /> : <MessageCircle />}
            {x}
          </button>
        ))}
      </div>
      {ask ? (
        <div className="ask">
          <p>Ask about this innings</p>
          {['Who is the top scorer?', 'How many sixes?', 'What is the run rate?'].map((x) => (
            <button key={x} onClick={() => type(x)}>
              {x} <ArrowUpRight size={14} />
            </button>
          ))}
        </div>
      ) : (
        <div className="messages" ref={log} role="log">
          {chat?.messages.map((c) => (
            <p key={c.id}>
              <b>{c.name}</b> {c.text}
            </p>
          ))}
          {!chat?.messages.length && (
            <center>
              <MessageCircle />
              <p>
                {failed ? 'Chat unavailable' : chat ? 'Start the conversation' : 'Loading chat…'}
              </p>
            </center>
          )}
        </div>
      )}
      <div aria-live="polite">{reply}</div>
      <form onSubmit={send}>
        <input
          aria-label={ask ? 'Question' : 'Chat message'}
          maxLength={ask ? 250 : 300}
          value={msg}
          onChange={(e) => type(e.target.value)}
          placeholder={ask ? 'Ask a question…' : 'Say something…'}
        />
        {ask && Speech && (
          <button
            type="button"
            aria-label="Dictate question"
            onClick={() => {
              const s = new Speech();
              s.onresult = (e) => type(e.results[0][0].transcript);
              s.onerror = () => answer('Voice input unavailable');
              try {
                s.start();
              } catch {
                answer('Voice input unavailable');
              }
            }}
          >
            <Mic />
          </button>
        )}
        <button aria-label="Send" disabled={busy}>
          {busy ? '…' : <Send />}
        </button>
      </form>
    </section>
  );
}
function Card({ card, teams }) {
  if (!card?.innings.length) return <p>Awaiting scorecard…</p>;
  return [...card.innings].reverse().map((i) => (
    <div key={i.innings} className="card">
      <h3>
        {teams?.find((t) => t.id === i.team)?.name || 'Innings ' + i.innings} · {i.score.runs}/
        {i.score.wickets} ({i.score.overs})
      </h3>
      <table>
        <thead>
          <tr>
            {['Batting', 'R', 'B', '4s', '6s', 'SR'].map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {i.batting.map((b) => (
            <tr key={b.id}>
              <td>
                {b.name}
                {!b.dismissed && b.balls > 0 ? ' *' : ''}
              </td>
              <td>{b.runs}</td>
              <td>{b.balls}</td>
              <td>{b.fours}</td>
              <td>{b.sixes}</td>
              <td>{b.strike_rate ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>Extras {i.extras}</p>
      <table>
        <thead>
          <tr>
            {['Bowling', 'O', 'M', 'R', 'W', 'Econ'].map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {i.bowling.map((b) => (
            <tr key={b.player_id}>
              <td>{b.name}</td>
              <td>
                {Math.floor(b.balls / 6)}.{b.balls % 6}
              </td>
              <td>{b.maidens}</td>
              <td>{b.runs}</td>
              <td>{b.wickets}</td>
              <td>{b.economy ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ));
}
function LiveCricket() {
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
  return (
    <section className="box live-cricket">
      <h2>
        <Activity /> Live cricket
        <small>Refreshes every 60 seconds</small>
      </h2>
      {loading && !data && <p role="status">Loading live scores…</p>}
      {failed && (
        <p role="alert">
          Live scores are temporarily unavailable.{' '}
          <button className="link" onClick={() => { setLoading(true); setRetry((n) => n + 1); }}>
            Retry
          </button>
        </p>
      )}
      {data?.matches.length === 0 && <p>No live cricket matches right now.</p>}
      {data?.matches.map((match) => (
        <article
          className="live-match"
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
              Innings: {[...match.homeInnings, ...match.awayInnings]
                .map((innings) => `${innings.runs}/${innings.wickets} (${innings.overs})`)
                .join(' · ')}
            </p>
          )}
          {match.url && (
            <a href={match.url} target="_blank" rel="noreferrer">
              <span className="sr-only">View {match.home} versus {match.away} on SportScore</span>
              Match details <ArrowUpRight size={14} />
            </a>
          )}
        </article>
      ))}
      <a className="sportscore-credit" href="https://sportscore.com/" target="_blank" rel="noreferrer">
        Powered by SportScore
      </a>
    </section>
  );
}
function AdminPage({ match }) {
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
      <p>Advance the demo match by one delivery using the normal simulator engine.</p>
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
            {match.innings} · {match.overs} overs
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
      {feedback && (
        <p role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>
      )}
    </section>
  );
}
function App() {
  const {
    m,
    status,
    u,
    card: latestCard,
    chat,
    board,
    history,
    chatError,
    mError,
    cardError,
    boardError,
    historyError,
    uError,
  } = useMatch();
  const card = latestCard?.cycleId === m?.cycleId ? latestCard : null;
  const recap = u?.recap?.cycleId === m?.cycleId ? u?.recap : null;
  const selected = useRef(null);
  async function selectPast(h) {
    const request = (selected.current = {});
    view({ loading: true });
    try {
      const data = await api('/scorecard?cycleId=' + h.cycleId);
      if (selected.current === request) view({ data, h });
    } catch {
      if (selected.current === request) view({ error: true });
    }
  }
  const [fan, setFan] = useState(saved),
    [modal, show] = useState(false),
    [page, nav] = useState('Match'),
    [tab, select] = useState('Live feed'),
    [past, view] = useState(null),
    [alert, setAlert] = useState(localStorage.alerts === 'on');
  const team = m?.teams.find((t) => t.id === m.battingTeam),
    other = m?.teams.find((t) => t !== team);
  useEffect(() => {
    if (!fan) return;
    const timer = setTimeout(() => setFan(null), Math.max(0, fan.expires - Date.now()));
    return () => clearTimeout(timer);
  }, [fan]);
  const recent = m?.recent.filter((b) => b.innings === m.innings) || [];
  const names = Object.fromEntries(
    (card?.innings.at(-1)?.batting || []).map((b) => [b.id, b.name]),
  );
  async function notify() {
    if (!fan) return show(true);
    try {
      if (!('Notification' in window) || (await Notification.requestPermission()) !== 'granted')
        return window.alert('Enable notifications in your browser first.');
      const reg = await navigator.serviceWorker.ready;
      const old = await reg.pushManager.getSubscription();
      if (alert) await old?.unsubscribe();
      else {
        const { key } = await api('/alerts');
        if (!key) throw Error();
        const sub =
          old ||
          (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
        const res = await fetch(endpoints + '/alerts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + fan.token },
          body: JSON.stringify(sub),
        });
        if (!res.ok) throw Error();
      }
      localStorage.alerts = alert ? 'off' : 'on';
      setAlert(!alert);
      window.alert(alert ? 'Wicket alerts disabled' : 'Wicket alerts enabled');
    } catch {
      window.alert('Push registration unavailable. Check browser support and sign in again.');
    }
  }
  return (
    <>
      <header>
        <div className="wrap bar">
          <button className="brand" onClick={() => nav('Match')}>
            <img src="/ball.svg" alt="" />
            Krikbuzz
          </button>
          <nav>
            {[
              ['Match', Radio],
              ['Live cricket', Activity],
              ['Leaderboard', Trophy],
              ['History', History],
              ...(fan?.user.role === 'admin' ? [['Admin', ShieldCheck]] : []),
            ].map(([name, I]) => (
              <button
                key={name}
                aria-pressed={name === page}
                onClick={() => {
                  nav(name);
                  view(null);
                }}
              >
                <I />
                {name}
              </button>
            ))}
          </nav>
          <button
            aria-label="Wicket alerts"
            title="Wicket alerts"
            aria-pressed={alert}
            onClick={notify}
          >
            <Bell />
          </button>
          <button
            className="login"
            title={fan ? 'Sign out' : 'Sign in'}
            onClick={() => {
              if (!fan) return show(true);
              if (confirm('Sign out?')) {
                localStorage.removeItem('fan');
                setFan(null);
                nav('Match');
              }
            }}
          >
            <UserRound />
            {fan?.user.name || 'Sign in'}
          </button>
        </div>
      </header>
      <main className="wrap">
        {!m && page !== 'Live cricket' ? (
          <section className="box">
            {mError ? 'Match unavailable. Reconnecting…' : 'Loading the match…'}
          </section>
        ) : (
          <>
            <div className="heading">
              <h1>{page === 'Match' ? 'Match centre' : page}</h1>
              {page === 'Live cricket' ? (
                <span className="live">SportScore feed</span>
              ) : (
                <span className={status === 'Live' ? 'live' : 'offline'} role="status">
                  ● {status}
                </span>
              )}
            </div>
            {page === 'Match' ? (
              <div className="layout">
                <div className="left">
                  <section className="hero">
                    <div className="eyebrow">
                      T20 <i /> {m.innings === 1 ? '1st' : '2nd'} innings
                    </div>
                    <div className="teams">
                      <Flag team={team.name} />
                      {team.name}
                      <em>vs</em>
                      <Flag team={other.name} />
                      {other.name}
                    </div>
                    <div className="score" aria-live="polite">
                      {m.score.runs}
                      <span>/{m.score.wickets}</span>
                      <small>
                        {m.score.overs} <b>OV</b>
                      </small>
                    </div>
                    <p>
                      CRR <strong>{m.score.runRate.toFixed(2)}</strong>{' '}
                      {m.target ? (
                        <>
                          &nbsp; Need {m.remainingRuns} off {m.remainingBalls} · RRR{' '}
                          {m.requiredRunRate}
                        </>
                      ) : (
                        <> · {team.name} batting</>
                      )}
                    </p>
                    <div className="strip">
                      This over{' '}
                      {recent
                        .filter((b) => b.over === m.currentOver)
                        .map((b) => (
                          <Chip key={b.seq} b={b} />
                        ))}
                      {Array.from({ length: 6 - (m.legalBalls % 6) }, (_, i) => (
                        <i key={i} />
                      ))}
                      {m.freeHit && <b>Free hit</b>}
                    </div>
                  </section>
                  <section className="box players">
                    {[m.striker, m.nonStriker, m.bowler].map((p, i) => {
                      const line = card?.innings.at(-1),
                        stat =
                          i === 2
                            ? line?.bowling.find((b) => b.player_id === p.id)
                            : line?.batting.find((b) => b.id === p.id);
                      return (
                        <div key={p.id}>
                          <small>{['On strike', 'Non-striker', 'Bowling'][i]}</small>
                          <b>{p.name}</b>
                          {i === 2
                            ? (stat?.wickets || 0) + ' / ' + (stat?.runs || 0)
                            : (stat?.runs || 0) + ' (' + (stat?.balls || 0) + ')'}
                        </div>
                      );
                    })}
                  </section>
                  <section className="box feed">
                    <div className="tabs">
                      {['Live feed', 'Scorecard', 'Highlights'].map((x) => (
                        <button key={x} aria-pressed={tab === x} onClick={() => select(x)}>
                          {x}
                        </button>
                      ))}
                    </div>
                    {tab === 'Live feed' ? (
                      <>
                        {!recent.length && <p>Waiting for the first ball…</p>}
                        {[...recent].reverse().map((b) => {
                          const line = u?.lines?.find((l) => +l.seq === b.seq);
                          return (
                            <article key={b.seq}>
                              <time>
                                {Math.floor(b.legalBefore / 6)}.{(b.legalBefore % 6) + 1}
                              </time>
                              <Chip b={b} />
                              <div>
                                <b>
                                  {names[b.striker] || 'Batter'} ·{' '}
                                  {b.isWicket
                                    ? 'Wicket'
                                    : b.extraType || b.runs + ' run' + (b.runs === 1 ? '' : 's')}
                                </b>
                                <p>
                                  {line?.line ||
                                    (b.isWicket
                                      ? 'Wicket!'
                                      : b.totalRuns === 0
                                        ? 'Dot ball.'
                                        : b.totalRuns +
                                          (b.totalRuns === 1 ? ' run added.' : ' runs added.'))}
                                </p>
                              </div>
                              <strong>
                                {b.score.runs}/{b.score.wickets}
                              </strong>
                            </article>
                          );
                        })}
                      </>
                    ) : tab === 'Scorecard' ? (
                      cardError ? (
                        <p>Scorecard unavailable.</p>
                      ) : (
                        <Card card={card} teams={m.teams} />
                      )
                    ) : (
                      <div className="card">
                        <h3>
                          {recap
                            ? 'Innings ' + recap.innings + ' · ' + recap.summary
                            : uError
                              ? 'Highlights unavailable.'
                              : 'Highlights arrive at the end of the innings.'}
                        </h3>
                        {recap?.highlights.map((h) => (
                          <p key={h}>{h}</p>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
                <aside>
                  <Prediction
                    key={JSON.stringify(u?.prediction)}
                    p={u?.prediction}
                    fan={fan}
                    login={() => show(true)}
                  />
                  <Talk
                    scope={m.cycleId + ':' + m.innings}
                    chat={chat}
                    failed={chatError}
                    fan={fan}
                    login={() => show(true)}
                  />
                </aside>
              </div>
            ) : page === 'Live cricket' ? (
              <LiveCricket />
            ) : page === 'Admin' ? (
              fan?.user.role === 'admin' ? (
                <AdminPage match={m} />
              ) : (
                <section className="box" role="alert">
                  Administrator access required.
                </section>
              )
            ) : (
              <section className="box">
                {page === 'Leaderboard' ? (
                  <>
                    <h2>
                      <Trophy /> Fan rankings
                    </h2>
                    <p>Exact picks earn 10 points, adjacent picks earn 3.</p>
                    {board?.leaderboard.map((b, i) => (
                      <article key={b.id}>
                        #{i + 1} <b>{b.name}</b> {b.played} picks <strong>{b.points} pts</strong>
                      </article>
                    ))}
                    {!board?.leaderboard.length && (
                      <p>
                        {boardError
                          ? 'Rankings unavailable.'
                          : board
                            ? 'No settled predictions yet.'
                            : 'Loading rankings…'}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    {history?.history.map((h) => (
                      <button className="row" key={h.cycleId} onClick={() => selectPast(h)}>
                        {h.home} vs {h.away} · {new Date(h.completedAt).toLocaleString()}{' '}
                        <ChevronRight />
                      </button>
                    ))}
                    {!history?.history.length && (
                      <p>
                        {historyError
                          ? 'History unavailable.'
                          : history
                            ? 'No finished matches yet.'
                            : 'Loading history…'}
                      </p>
                    )}
                    {past?.loading && <p role="status">Loading scorecard…</p>}
                    {past?.error && (
                      <p role="alert">Scorecard unavailable. Select a match to retry.</p>
                    )}
                    {past?.data && (
                      <>
                        <h2>
                          {past.h.home} vs {past.h.away} ·{' '}
                          {new Date(past.h.completedAt).toLocaleString()}
                        </h2>
                        <Card card={past.data} />
                      </>
                    )}
                  </>
                )}
              </section>
            )}
          </>
        )}
      </main>
      {modal && <Login close={() => show(false)} done={setFan} />}
    </>
  );
}
createRoot(document.getElementById('root')).render(<App />);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');

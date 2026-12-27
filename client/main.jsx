import './type.css';
import { LiveCricket, AdminPage } from './Extras.jsx';
import { Operations } from './Operations.jsx';
import { CommentaryStyle, Picker } from './CommentaryStyle.jsx';
import { Board } from './Board.jsx';
import { Community, Rankings } from './Community.jsx';
import { Archive, Scenario } from './Replay.jsx';
import { Analytics } from './Analytics.jsx';
import { useMatch } from './useMatch.js';
import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import {
  House, Activity,
  History,
  Trophy,
  Bell,
  UserRound,
  ChevronRight,
  Sun,
  Moon,
  MessageCircleQuestion,
} from 'lucide-react';
import { Login, Talk, Prediction } from './Fans.jsx';
import { Card } from './Card.jsx';
import { api, saved, endpoints } from './api.js';
import { Sheet, Player, CompactScore, Forecast, Brand, Profile } from './Product.jsx';
import './style.css';
import './product.css';
import './matchday.css';
import './motion.css';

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
function Flag({ team }) {
  const src = team === 'West Indies' ? '/west-indies.svg' : flags['../node_modules/flag-icons/flags/4x3/' + countries[team] + '.svg'];
  return src ? <img className="flag" alt="" src={src} /> : null;
}
const mark = (b) => (b.isWicket ? 'W' : b.extraType || b.runs);
function Chip({ b }) {
  return <span className={'chip c' + mark(b)}>{mark(b)}</span>;
}
function currentPage() {
  const path = location.hash.slice(1).split('/')[0];
  return ['Match', 'History', 'Leaderboard', 'Profile','Admin','Live'].includes(path) ? path : 'Matches';
}
function nav(name) {
  location.hash = name;
  window.scrollTo(0, 0);
}
function TeamName({ name }) {
  return <span className="team-name"><Flag team={name} />{name}</span>;
}
function App() {
  const [page, setPage] = useState(currentPage);
  const [mode, changeMode] = useState(localStorage.commentaryMode || 'professional');
  const [dark, theme] = useState(
    () =>
      localStorage.theme === 'dark' ||
      (!localStorage.theme && matchMedia('(prefers-color-scheme:dark)').matches),
  );
  const [expanded, expand] = useState(false);
  const [panel, open] = useState(null),
    [jump, ask] = useState(0);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    localStorage.theme = dark ? 'dark' : 'light';
  }, [dark]);
  const {
    m,
    status,
    probability,
    community,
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
  } = useMatch(api, page !== 'Live');
  const card = latestCard?.cycleId === m?.cycleId ? latestCard : null;
  const recap = u?.recap?.cycleId === m?.cycleId ? u?.recap : null;
  const selected = useRef(null);
  useEffect(() => {
    function route() {
      selected.current = null;
      view(null);
      setPage(currentPage());
      if (location.hash.startsWith('#History/')) {
        const id = location.hash.split('/')[1];
        if (/^[a-f0-9-]{36}$/i.test(id)) selectPast({ cycleId: id });
      }
      window.scrollTo(0, 0);
    }
    route();
    addEventListener('hashchange', route);
    return () => removeEventListener('hashchange', route);
  }, []);
  async function selectPast(h) {
    const request = (selected.current = {});
    view({ loading: true });
    try {
      const data = await api('/scorecard?cycleId=' + h.cycleId);
      if (selected.current === request) view({ data, h: data.fixture || h });
    } catch {
      if (selected.current === request) view({ error: true });
    }
  }
  const [fan, setFan] = useState(saved),
    [modal, show] = useState(false),

    [tab, select] = useState('Live feed'),
    [past, view] = useState(null),
    [alert, setAlert] = useState(localStorage.alerts === 'on');
  useEffect(() => {
    if (page === 'History' && (past?.data || past?.error))
      document.getElementById('archive-detail')?.focus();
  }, [past, page]);
  const team = m?.teams.find((t) => t.id === m.battingTeam);
  useEffect(() => {
    if (!fan) return;
    const timer = setTimeout(() => setFan(null), Math.max(0, fan.expires - Date.now()));
    return () => clearTimeout(timer);
  }, [fan]);
  const recent = m?.recent.filter((b) => b.innings === m.innings) || [];
  const names = Object.fromEntries(
    (card?.innings.at(-1)?.batting || []).map((b) => [b.id, b.name]),
  );
  const [milestones, setMilestones] = useState(localStorage.milestones === 'yes');
  const [preferred, prefer] = useState(localStorage.preferred || '');
  async function notify(save = false) {
    if (!fan) return show(true);
    try {
      if (!('Notification' in window) || (await Notification.requestPermission()) !== 'granted')
        return window.alert('Enable notifications in your browser first.');
      const reg = await navigator.serviceWorker.ready;
      const old = await reg.pushManager.getSubscription();
      if (alert && !save) await old?.unsubscribe();
      else {
        const { key } = await api('/alerts');
        if (!key) throw Error();
        const sub =
          old ||
          (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
        const res = await fetch(endpoints + '/alerts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + fan.token },
          body: JSON.stringify({ ...sub.toJSON(), team: preferred || null, milestones }),
        });
        if (!res.ok) throw Error();
      }
      localStorage.milestones = milestones ? 'yes' : 'no';
      localStorage.preferred = preferred;
      if (save) {
        localStorage.alerts = 'on';
        setAlert(true);
        window.alert('Alert preferences saved');
        return;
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
          <button className="brand" onClick={() => nav('Matches')}>
            <Brand /> Krikbuzz
          </button>
          <nav>
            {[
              ['Matches', House],
              ['Live', Activity],
              ...page === 'Live' ? [] : [['Leaderboard', Trophy],
              ['History', History]],
              ['Profile', UserRound],
            ].map(([name, I]) => (
              <button
                key={name}
                aria-pressed={name === page || (name === 'Matches' && ['Match','Matches'].includes(page))}
                onClick={() => {
                  nav(name);
                  window.scrollTo(0, 0);
                  view(null);
                }}
              >
                <I />
                {name}
              </button>
            ))}
            {page!=='Live' && <button
              className="nav-ask" 
              onClick={() => {
                const replay = document.querySelector(
                  '.timeline input[aria-label="Replay question"]',
                );
                if (replay) {
                  replay.focus();
                  return;
                }
                nav('Match');
                ask(Date.now());
              }}
            >
              <MessageCircleQuestion />
              Ask AI
            </button>}
          </nav>
          <button
            className="icon"
            aria-label={dark ? 'Use light theme' : 'Use dark theme'}
            onClick={() => theme(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          {page!=='Live' && <button
            className="icon"
            aria-label="Wicket alerts" 
            title="Wicket alerts"
            aria-pressed={alert}
            onClick={() => notify()}
          >
            <Bell />
          </button>}
          <button
            className={fan ? "icon account" : "login"}
            aria-label={fan ? "Open profile" : "Sign in"}
            title={fan ? 'Profile' : 'Sign in'}
            onClick={() => {
              if (!fan) return show(true);
              nav('Profile');
            }}
          >
            <UserRound />
            {!fan && 'Sign in'}
          </button>
        </div>
      </header>
      {m && <CompactScore match={m} status={status} team={team.name} page={page} />}
      <main className="wrap" data-page={page}>
        {page==='Live' ? <LiveCricket fan={fan} login={()=>show(true)} /> : page==='Admin' ? (
          <div className="ops">
            <button className="back-link" onClick={()=>nav('Matches')}>← Demo</button>
            {fan?.user.role==='admin' ? <>
              {m ? <AdminPage key={m.id} match={m}/> : <p>Waiting for the selected simulator…</p>}
              <div className="box"><Operations/></div>
            </> : <section className="box"><h2>Administrator access required</h2>
            {!fan && <button className="primary" onClick={()=>show(true)}>Sign in</button>}</section>}
          </div>
        ) : page === 'Matches' ? (
          <Board
            {...{ m, card, status, probability, history, historyError, Flag }}
            open={(h) => nav('History/' + h.cycleId)}
          />
        ) : !m && page !== 'History' ? (
          <section className="box">
            {mError ? 'Match unavailable. Reconnecting…' : 'Loading the match…'}
          </section>
        ) : (
          <>
            <button className="back-link" onClick={() => nav('Matches')}>
              ← All matches
            </button>
            <div className="heading">
              <h1>
                {page === 'Match' ? (
                  <>
                    {m.teams[0].name} <em>v</em> {m.teams[1].name}
                  </>
                ) : (
                  page
                )}
              </h1>
              {page === 'Match' && (
                <span className={status === 'Live' ? 'live' : 'offline'} role="status">
                  ● {status}
                </span>
              )}
            </div>
            {status !== 'Live' && m?.recent.at(-1)?.timestamp && (
              <p>Last delivery · {new Date(m.recent.at(-1).timestamp).toLocaleString()}</p>
            )}
            {page === 'Profile' ? (
              <>
                {fan && (
                  <section className="box alert-settings">
                    <h2>Wicket alerts</h2>
                    <div className="alert-team">
                      Follow team
                      <Picker
                        label="Follow team"
                        value={preferred}
                        onChange={prefer}
                        options={[
                          { id: '', name: 'All teams' },
                          ...m.teams,
                          ...(preferred && !m.teams.some((t) => t.id === preferred)
                            ? [{ id: preferred, name: 'Saved team' }]
                            : []),
                        ]}
                      />
                    </div>
                    <p>
                      <label>
                        <input
                          type="checkbox"
                          checked={milestones}
                          onChange={(e) => setMilestones(e.target.checked)}
                        />{' '}
                        Include batting fifties and hundreds
                      </label>
                    </p>
                    <button onClick={() => notify(true)}>Enable and save alerts</button>
                    {alert && (
                      <button className="link" onClick={() => notify()}>
                        Disable alerts
                      </button>
                    )}
                  </section>
                )}
                <Profile
                  fan={fan}
                  login={() => show(true)}
                  logout={() => {
                    localStorage.removeItem('fan');
                    setFan(null);
                  }}
                  board={board}
                />
              </>
            ) : page === 'Match' ? (
              <div className="layout">
                <div className="left">
                  <section id="scoreboard" className="hero">
                    <div className="eyebrow">T20 · {m.innings === 1 ? '1st' : '2nd'} innings</div>
                    <div className="teams">
                      <Flag team={team.name} />
                      {team.name}
                    </div>
                    <div className="score" aria-live="polite">
                      <strong className="score-tick" key={'r' + m.score.runs}>
                        {m.score.runs}
                      </strong>
                      <span className="score-tick" key={'w' + m.score.wickets}>
                        /{m.score.wickets}
                      </span>
                      <small>
                        {m.score.overs} <b>OV</b>
                      </small>
                    </div>
                    <p className="rates">
                      CRR <strong>{m.score.runRate.toFixed(2)}</strong>{' '}
                      {m.target ? (
                        <>
                          · Need{' '}
                          <strong>
                            {m.remainingRuns} off {m.remainingBalls}
                          </strong>{' '}
                          · RRR {m.requiredRunRate}
                        </>
                      ) : (
                        <>
                          {' '}
                          · {120 - m.legalBalls} {m.legalBalls === 119 ? 'ball' : 'balls'} left
                        </>
                      )}
                    </p>
                    <div className="strip">
                      <span className="caption">This over</span>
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
                          <button
                            className="player-name"
                            onClick={() => open({ p, stat, bowling: i === 2 })}
                          >
                            {p.name}
                          </button>
                          <strong>
                            {i === 2
                              ? (stat?.wickets || 0) + ' / ' + (stat?.runs || 0)
                              : (stat?.runs || 0) + ' (' + (stat?.balls || 0) + ')'}
                          </strong>
                        </div>
                      );
                    })}
                  </section>
                  <Forecast
                    match={m}
                    probability={probability}
                    inspect={() => {
                      select('Analysis');
                      document.getElementById('match-tabs')?.scrollIntoView({ block: 'start' });
                    }}
                  />
                  <section id="match-tabs" className={'box feed' + (expanded ? ' expanded' : '')}>
                    <div className="tabs">
                      {['Live feed', 'Scorecard', 'Analysis', 'Highlights'].map((x) => (
                        <button key={x} aria-pressed={tab === x} onClick={() => select(x)}>
                          {x}
                        </button>
                      ))}
                    </div>
                    {tab === 'Live feed' ? (
                      <>
                        <CommentaryStyle value={mode} onChange={changeMode} />
                        {!recent.length && <p>Waiting for the first ball…</p>}
                        {[...recent].reverse().map((b) => {
                          const line = u?.lines?.find((l) => +l.seq === b.seq);
                          return (
                            <article
                              key={b.seq}
                              className={b.isWicket ? 'wicket' : b.runs >= 4 ? 'boundary' : ''}
                            >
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
                                  {line?.variants?.[mode] ||
                                    line?.line ||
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
                        {recent.length > 4 && (
                          <button className="more" onClick={() => expand(!expanded)}>
                            {expanded
                              ? 'Show fewer deliveries'
                              : 'Show all ' + recent.length + ' deliveries'}
                          </button>
                        )}
                      </>
                    ) : tab === 'Analysis' ? (
                      <>
                        <Analytics key={m.cycleId} card={card} live={m} probability={probability} />
                        <Scenario key={m.cycleId + m.innings} />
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
                          <p key={h}>{h.replace(/^#\d+\s*·\s*/, "")}</p>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
                <aside>
                  <Prediction
                    match={m}
                    key={JSON.stringify(u?.prediction)}
                    p={u?.prediction}
                    fan={fan}
                    login={() => show(true)}
                  />
                  <Talk
                    jump={jump}
                    scope={m.cycleId + ':' + m.innings}
                    chat={chat}
                    failed={chatError}
                    fan={fan}
                    login={() => show(true)}
                  />
                  <Community
                    Flag={Flag}
                    key={m.cycleId}
                    data={community}
                    prediction={u?.prediction}
                    m={m}
                    fan={fan}
                    login={() => show(true)}
                  />
                </aside>
              </div>
            ) : (
              <section className="box directory">
                {page === 'Leaderboard' ? (
                  <>
                    <h2>
                      <Trophy /> Fan rankings
                    </h2>
                    <p>Exact picks earn 10 points, adjacent picks earn 3.</p>
                    <Rankings board={board} failed={boardError} />
                  </>
                ) : (
                  <>
                    {!past?.data &&
                      history?.history.map((h) => (
                        <button
                          className="row"
                          key={h.cycleId}
                          onClick={() =>
                            location.hash === '#History/' + h.cycleId
                              ? selectPast(h)
                              : nav('History/' + h.cycleId)
                          }
                        >
                          <span>
                            <Flag team={h.home} />
                            {h.home} <em>v</em> <Flag team={h.away} />{h.away}
                          </span>
                          <time>{new Date(h.completedAt).toLocaleString()}</time>
                          <ChevronRight />
                        </button>
                      ))}
                    {!past && !history?.history.length && (
                      <p>
                        {historyError
                          ? 'History unavailable.'
                          : history
                            ? 'No finished matches yet.'
                            : 'Loading history…'}
                      </p>
                    )}
                    <div id="archive-detail" tabIndex={-1}>
                      {past?.loading && <p role="status">Loading scorecard…</p>}
                      {past?.error && (
                        <p role="alert">Scorecard unavailable. Select a match to retry.</p>
                      )}
                      {past?.data && (
                        <Archive
                          TeamName={TeamName}
                          key={past.data.cycleId}
                          past={past}
                          back={() => {
                            nav('Match');
                            window.scrollTo(0, 0);
                          }}
                        />
                      )}
                    </div>
                  </>
                )}
              </section>
            )}
          </>
        )}
      </main>
      {panel && (
        <Sheet close={() => open(null)}>
          <Player {...panel} />
        </Sheet>
      )}
      {modal && <Login close={() => show(false)} done={setFan} />}
    </>
  );
}
createRoot(document.getElementById('root')).render(<App />);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');

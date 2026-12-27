
import { Performance } from './Community.jsx';
import React, { useState, useEffect, useRef } from 'react';
import { X, LogOut, ArrowUpRight } from 'lucide-react';
export function Brand() {
  return <img className="crest" src="/ball.svg" alt="" />;
}

export function Forecast({ match, probability: p, inspect }) {
  if (!p || p.cycleId !== match.cycleId || p.seq > match.lastSeq) return null;
  const pct = (x) => (100 * x).toFixed(1) + '%';
  return (
    <button className="forecast" onClick={inspect}>
      <span className="caption">
        Win estimate{' '}
        <span>
          Ball #{p.seq} <ArrowUpRight size={14} />
        </span>
      </span>
      <span className="forecast-labels">
        <span>
          {match.teams[0].name} <b>{pct(p.home)}</b>
        </span>
        <span>Tie {pct(p.tie)}</span>
        <span>
          {match.teams[1].name} <b>{pct(p.away)}</b>
        </span>
      </span>
      <span className="forecast-line" aria-hidden="true">
        <i style={{ width: pct(p.home) }} />
        <i style={{ width: pct(p.away) }} />
      </span>
    </button>
  );
}

export function Sheet({ close, children }) {
  const d = useRef();
  useEffect(() => {
    d.current.showModal();
  }, []);
  return (
    <dialog ref={d} aria-label="Player information" onCancel={close}>
      <button className="close icon" aria-label="Close" onClick={close}>
        <X />
      </button>
      {children}
    </dialog>
  );
}
export function Player({ p, stat, bowling }) {
  return (
    <>
      <small>{bowling ? 'Bowling' : 'Batting'} · at selection</small>
      <h2>{p.name}</h2>
      {stat ? (
        <dl className="player-stats">
          {(bowling
            ? ['wickets', 'runs', 'balls', 'economy', 'maidens']
            : ['runs', 'balls', 'strike_rate', 'fours', 'sixes']
          ).map((k) => (
            <div key={k}>
              <dt>{k.replace('_', ' ')}</dt>
              <dd>{stat[k] ?? '–'}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>No recorded deliveries for this player yet.</p>
      )}
    </>
  );
}
export function CompactScore({ match: m, team, status, page }) {
  const [visible, set] = useState(false);
  useEffect(() => {
    const hero = document.querySelector('.hero');
    if (!hero) {
      set(false);
      return;
    }
    const observer = new IntersectionObserver(([entry]) =>
      set(entry.boundingClientRect.bottom < 0),
    );
    observer.observe(hero);
    return () => observer.disconnect();
  }, [page]);
  return visible ? (
    <a className="ticker" href="#scoreboard">
      <b>
        {team} {m.score.runs}/{m.score.wickets}
      </b>{' '}
      {m.score.overs} ov <span>{status}</span>
    </a>
  ) : null;
}
export function Profile({ fan, login, logout, board }) {
  if (!fan)
    return (
      <section className="box">
        <h2>My cricket profile</h2>
        <p>Sign in to track your predictions.</p>
        <button className="primary" onClick={login}>
          Sign in to continue
        </button>
      </section>
    );
  return (
    <section className="box profile">
      <h2>{fan.user.name}</h2>
      <p>
        {fan.user.role} · {fan.user.email}
      </p>
      {fan.user.role === 'admin' ? <button className="primary" onClick={()=>location.hash="Admin"}>Admin controls</button> : <Performance key={fan.user.id} board={board} />}
      <button className="link" onClick={logout}>
        <LogOut />
        Sign out
      </button>
    </section>
  );
}

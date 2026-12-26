import React, { useState, useEffect, useRef } from 'react';
import { X, Trophy, LogOut } from 'lucide-react';
export function Brand() {
  return (
    <svg viewBox="0 0 44 44" aria-hidden="true" className="crest">
      <path d="M1 23Q4 3 25 1H43L39 21Q35 41 15 43H0Z" fill="#ff6344" />
      <path d="M12 11h6l-1 10L29 11h8L23 23l9 10h-8l-8-9-1 9H9z" fill="white" />
      <path
        d="M5 36Q25 38 38 17"
        fill="none"
        stroke="#fff"
        strokeDasharray="2 2"
        strokeWidth="1.5"
      />
    </svg>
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
  const rank = board?.leaderboard.findIndex((b) => b.id === fan.user.id);
  const row = rank >= 0 ? board.leaderboard[rank] : null;
  return (
    <section className="box profile">
      <h2>{fan.user.name}</h2>
      <p>
        {fan.user.role} · {fan.user.email}
      </p>
      <h3>
        <Trophy />{' '}
        {row
          ? 'Rank #' + (rank + 1) + ' · ' + row.points + ' points · ' + row.played + ' predictions'
          : 'No entry in the top 100 yet'}
      </h3>
      <button className="link" onClick={logout}>
        <LogOut />
        Sign out
      </button>
    </section>
  );
}

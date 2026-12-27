import React, { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

function useRead(path, revision) {
  const [result, set] = useState();
  useEffect(() => {
    if (!path) return;
    let current = true;
    api(path)
      .then((data) => {
        if (current) set({ path, data });
      })
      .catch(() => {
        if (current) set({ path, error: true });
      });
    return () => {
      current = false;
    };
  }, [path, revision]);
  return result?.path === path ? result : null;
}
export function Performance({ board }) {
  const r = useRead('/profile', board);
  if (!r || r.error) return <p>{r ? 'Profile unavailable' : 'Loading picks…'}</p>;
  const p = r.data;
  return (
    <>
      <h3>
        {p.rank ? 'Rank #' + p.rank : 'Unranked'} · {p.points} pts
      </h3>
      <p>
        {p.played} settled ·{' '}
        {p.played ? Math.round((100 * p.correct) / p.played) + '% exact' : 'No exact rate yet'} ·{' '}
        {p.streak} consecutive exact
      </p>
      <b>{p.badges.join(' · ')}</b>
      <details>
        <summary>Recent predictions ({p.picks.length})</summary>
        {p.picks.map((x) => (
          <p key={x.cycleId + x.innings + '-' + x.over}>
            Innings {x.innings} · Over {x.over} · Pick {x.pick} ·{' '}
            {x.points === null
              ? x.status
              : x.runs +
                ' runs (' +
                x.actual +
                ') · ' +
                { 10: 'Exact +10', 3: 'Adjacent +3', 0: 'Miss +0' }[x.points]}
          </p>
        ))}
      </details>
    </>
  );
}
export function Community({ data, m, fan, login, prediction }) {
  const [message, set] = useState('');
  async function act(body) {
    if (!fan) return login();
    try {
      await api('/community', { cycleId: m.cycleId, ...body });
      set(body.choice ? 'Vote counted' : 'Reaction sent');
    } catch (e) {
      set(
        body.choice
          ? 'Vote unavailable or already recorded.'
          : 'Could not react. Try again in a few seconds.',
      );
    }
  }
  if (data?.cycleId !== m.cycleId) return null;
  const total = Object.values(data.picks ?? {}).reduce((sum, n) => sum + n, 0);
  return (
    <section className="box community">
      <h2>In the stands</h2>
      <p>Reactions · last ten seconds</p>
      <div className="plot-controls">
        {['🔥', '👏', '😮', '💔'].map((emoji) => (
          <button key={emoji} onClick={() => act({ emoji })}>
            {emoji} {data.reactions?.[emoji] ?? 0}
          </button>
        ))}
      </div>
      <p>Who will win? One vote per fan</p>
      <div className="plot-controls">
        {['home', 'away', 'tie'].map((choice, i) => (
          <button key={choice} onClick={() => act({ choice })}>
            {m.teams[i]?.name ?? 'Tie'} · {data.votes?.[choice] ?? 0}
          </button>
        ))}
      </div>
      <small role="status">{message}</small>
      {prediction?.cycleId === m.cycleId && (
        <section className="pick-breakdown">
          <b>Community picks · Over {prediction.over}</b>
          {total === 0 ? (
            <p>No predictions yet for this over.</p>
          ) : (
            <dl>
              {['0-5', '6-10', '11+'].map(bucket => {
                const count = data.picks[bucket] ?? 0;
                return (
                  <div key={bucket}>
                    <dt>{bucket.replace('-', '–')} runs</dt>
                    <dd>
                      <span aria-hidden="true"><i style={{width: (count / total) * 100 + '%'}} /></span>
                      {count} {count === 1 ? 'pick' : 'picks'}
                    </dd>
                  </div>
                );
              })}
            </dl>
          )}
        </section>
      )}
    </section>
  );
}
export function Rankings({ board, failed }) {
  const [scope, choose] = useState('lifetime');
  const remote = useRead(scope === 'lifetime' ? null : '/leaderboard?scope=' + scope, board);
  const list = scope === 'lifetime' ? board?.leaderboard : remote?.data?.leaderboard;
  const prior = useRef({});
  const [movement, update] = useState({});
  useEffect(() => {
    if (!list || prior.current[scope] === list) return;
    const old = prior.current[scope] ?? [];
    update(
      Object.fromEntries(
        list.map((p, i) => {
          const n = old.findIndex((o) => o.id === p.id);
          return [p.id, n === -1 ? 0 : n - i];
        }),
      ),
    );
    prior.current[scope] = list;
  }, [list, scope]);
  return (
    <>
      <div className="view-strip" role="group" aria-label="Ranking period">
        {[
          ['lifetime', 'Lifetime'],
          ['daily', 'Today · UTC'],
          ['cycle', 'This fixture'],
        ].map(([key, label]) => (
          <button key={key} aria-pressed={scope === key} onClick={() => choose(key)}>
            {label}
          </button>
        ))}
      </div>
      {list?.map((p, i) => (
        <article key={p.id}>
          <span className="place">#{i + 1}</span> <b>{p.name}</b>{' '}
          {movement[p.id] ? (movement[p.id] > 0 ? '↑' : '↓') + Math.abs(movement[p.id]) : ''}{' '}
          <strong>{p.points} pts</strong>
        </article>
      ))}
      {!list?.length && (
        <p>
          {(scope === 'lifetime' ? failed : remote?.error)
            ? 'Rankings unavailable.'
            : list
              ? 'No settled predictions yet.'
              : 'Loading rankings…'}
        </p>
      )}
    </>
  );
}
export function ResultCard({ past }) {
  const [href, set] = useState();
  function create() {
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 480;
    const g = c.getContext('2d');
    g.fillStyle = '#232120';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#ffd7bc';
    g.font = 'bold 32px system-ui';
    g.fillText('Krikbuzz   /   T20 FINAL', 52, 75);
    g.fillStyle = '#fff';
    g.font = 'bold 46px Georgia';
    const names = [past.h.home, past.h.away];
    past.data.innings.forEach((i, n) =>
      g.fillText(
        names[n] + '   ' + i.score.runs + '/' + i.score.wickets + '   (' + i.score.overs + ')',
        52,
        180 + n * 85,
      ),
    );
    const r = past.data.result;
    g.fillStyle = '#ffd7bc';
    g.font = 'bold 34px system-ui';
    g.fillText(
      r.tie
        ? 'Tied match'
        : names[past.data.innings.findIndex((i) => i.team === r.winner)] +
            ' won by ' +
            (r.wickets ? r.wickets + ' wickets' : r.runs + ' runs'),
      52,
      390,
    );
    set(c.toDataURL('image/png'));
  }
  return href ? (
    <a className="link" download="krikbuzz-result.png" href={href}>
      Save result image
    </a>
  ) : (
    <button className="link" onClick={create}>
      Create result card
    </button>
  );
}

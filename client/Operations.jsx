import React, { useState, useEffect } from 'react';
import { api } from './api.js';

function Lineup({ label, team, teams, set }) {
  return (
    <details>
      <summary>
        {label} · {team.name}
      </summary>
      <select
        aria-label={label}
        value={team.id}
        onChange={(e) => set(teams.find((t) => t.id === e.target.value))}
      >
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      {team.players.map((p, i) => (
        <p key={p.id}>
          {i + 1}. {p.name}{' '}
          <button
            disabled={!i}
            aria-label={'Move up ' + p.name}
            onClick={() => {
              const players = [...team.players];
              players.splice(i, 1);
              players.splice(i - 1, 0, p);
              set({ ...team, players });
            }}
          >
            ↑
          </button>
        </p>
      ))}
    </details>
  );
}
function Metrics({ row }) {
  return (
    <p>
      {Object.entries(row)
        .map(([k, v]) => k.replaceAll('_', ' ') + ' ' + (v ?? '—'))
        .join(' · ')}
    </p>
  );
}
export function Operations() {
  const [data, show] = useState(),
    [home, setHome] = useState(),
    [away, setAway] = useState(),
    [busy, lock] = useState(false),
    [error, fail] = useState('');
  async function refresh() {
    const d = await api('/api/admin');
    show(d);
    setHome((t) => t ?? d.teams[0]);
    setAway((t) => t ?? d.teams[1]);
  }
  async function run(action) {
    lock(true);
    fail('');
    try {
      await action();
      await refresh();
    } catch {
      fail('Operation failed. Refresh before retrying.');
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void run(async () => {});
  }, []);
  const side = (t) => ({ id: t.id, order: t.players.map((p) => p.id) });
  return (
    <section style={{ overflowWrap: 'anywhere' }}>
      <h2>Match operations</h2>
      <button disabled={busy} onClick={() => run(async () => {})}>
        Refresh metrics
      </button>
      <p role="status">{busy ? 'Updating…' : error}</p>
      {data && home && away && (
        <>
          <Metrics
            row={{
              postgres: data.postgres,
              redis: data.redis,
              uptime_s: data.uptime_s,
              rss_mb: data.rss_mb,
              cpu_s: data.cpu_s,
            }}
          />
          <h3>Instances · clients and last live enqueue delay</h3>
          {data.instances.map((i) => (
            <Metrics key={i.instance} row={i} />
          ))}
          <h3>Demo intervals · last 60</h3>
          <Metrics row={data.intervals} />
          <h3>Outbox</h3>
          <Metrics row={data.outbox} />
          <h3>AI queue and last hour</h3>
          {data.queue ? <Metrics row={data.queue} /> : <p>Unavailable</p>}
          {data.ai.map((a) => (
            <Metrics key={a.task} row={a} />
          ))}
          <h3>Predictions and chat</h3>
          <Metrics row={data.picks} />
          <Metrics row={data.chat} />
          <h3>New manual sandbox</h3>
          <Lineup label="Home" team={home} teams={data.teams} set={setHome} />
          <Lineup label="Away" team={away} teams={data.teams} set={setAway} />
          <button
            className="primary"
            disabled={busy || home.id === away.id}
            onClick={() =>
              run(() => api('/api/admin/sandbox', { home: side(home), away: side(away) }))
            }
          >
            Create sandbox
          </button>
          {data.matches.map((m) => (
            <article key={m.slug}>
              <div>
                {m.home} vs {m.away} ·{' '}
                {m.innings
                  ? 'Innings ' + m.innings + ' · ' + m.runs + '/' + m.wickets
                  : 'Scheduled'}{' '}
                <p>{m.slug.startsWith('sandbox-') ? 'Sandbox' : 'Demo'}</p>
                {m.slug.startsWith('sandbox-') && (
                  <button
                    disabled={busy}
                    onClick={() => run(() => api('/api/matches/' + m.slug + '/simulate', {}))}
                  >
                    Bowl one delivery
                  </button>
                )}
              </div>
            </article>
          ))}
        </>
      )}
    </section>
  );
}

import { matchId } from './api.js';
import { useEffect, useState } from 'react';

export function useMatch(api, enabled=true) {
  const [data, set] = useState({}),
    [status, state] = useState('Connecting');
  useEffect(() => {
    if (!enabled) {set({});state('Connecting');return;}
    let disposed = false,
      ws,
      timer,
      watchdog,
      last,
      cycle,
      retries = 0,
      generation = 0;
    const versions = {};
    function apply(values) {
      if (disposed) return;
      for (const key of Object.keys(values)) {
        versions[key] = (versions[key] || 0) + 1;
        values[key + 'Error'] = false;
      }
      set((d) => ({ ...d, ...values }));
      if (values.m && cycle !== values.m.cycleId) {
        cycle = values.m.cycleId;
        void refresh('history', '/history?limit=10');
      }
    }
    async function refresh(key, path) {
      const version = (versions[key] = (versions[key] || 0) + 1);
      try {
        const value = await api(path);
        if (disposed || version !== versions[key]) return;
        if (key === 'm') {
          if (value.lastSeq < last) return;
          last ??= value.lastSeq;
        }
        apply({ [key]: value });
      } catch {
        if (!disposed && version === versions[key]) set((d) => ({ ...d, [key + 'Error']: true }));
      }
    }
    function retry() {
      if (disposed) return;
      clearTimeout(watchdog);
      state(
        !navigator.onLine
          ? 'Offline'
          : retries
            ? 'Sync failed. Retrying… Reload if this persists.'
            : 'Reconnecting',
      );
      clearTimeout(timer);
      const delay = Math.min(10000, 500 * 2 ** Math.min(retries++, 5));
      timer = setTimeout(connect, delay * (0.5 + Math.random() * 0.5));
    }
    async function connect() {
      const gen = ++generation;
      if (last == null) await refresh('m', '');
      if (disposed || gen !== generation) return;
      if (last == null || !navigator.onLine) return retry();
      const socket = (ws = new WebSocket(
        (location.protocol === 'https:' ? 'wss' : 'ws') +
          '://' +
          location.host +
          '/ws?matchId=' +
          encodeURIComponent(matchId) +
          '&rich=1&since=' +
          last,
      ));
      // Only a synchronized rich snapshot proves the server speaks this protocol.
      // Ball-only legacy endpoints can keep an otherwise healthy socket open forever.
      watchdog = setTimeout(() => {
        if (disposed || gen !== generation) return;
        generation++;
        socket.close();
        retry();
      }, 10000);
      socket.onopen = () => {
        if (!disposed && gen === generation) state(retries ? 'Retrying sync…' : 'Catching up');
      };
      socket.onclose = () => {
        if (gen === generation) retry();
      };
      socket.onmessage = ({ data }) => {
        if (disposed || gen !== generation) return;
        const b = JSON.parse(data);
        if (b.type === 'ball') {
          if (b.seq <= last) return;
          if (b.seq !== last + 1) return socket.close();
          last = b.seq;
          versions.m++;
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
          return;
        }
        if (b.seq !== last) return;
        if (b.type === 'state' || b.type === 'transition') {
          clearTimeout(watchdog);
          retries = 0;
          state('Live');
          apply({ ...b.data });
          navigator.serviceWorker?.controller?.postMessage({ type: 'score', ...b.data });
          return;
        }
        const key = {
          commentary: 'u',
          leaderboard: 'board',
          chat: 'chat',
          analytics: 'analytics',
          probability: 'probability',
          community: 'community',
        }[b.type];
        if (key && b.cycleId === cycle) apply({ [key]: b.data });
      };
    }
    void refresh('card', '/scorecard');
    void connect();
    const fallback = setInterval(() => {
      if (ws?.readyState === 1 || !navigator.onLine) return;
      void refresh('m', '');
      void refresh('card', '/scorecard');
      void refresh('chat', '/chat');
      void refresh('u', '/updates');
      void refresh('board', '/leaderboard');
    }, 6000);
    return () => {
      disposed = true;
      clearInterval(fallback);
      clearTimeout(timer);
      clearTimeout(watchdog);
      ws?.close();
    };
  }, [api,enabled]);
  return { ...data, status };
}

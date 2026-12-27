import React, { useRef, useState, useEffect } from 'react';
import {
  ChevronRight,
  Target,
  CheckCircle2,
  X,
  ArrowUpRight,
  Send,
  MessageCircle,
  Mic,
  MessageCircleQuestion,
  Timer,
} from 'lucide-react';
import { api } from './api.js';
export function Login({ close, done }) {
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
export function Prediction({ p, fan, login, match }) {
  const key = fan && p ? 'pick' + fan.user.id + p.cycleId + p.innings + '-' + p.over : '';
  const [pick, choose] = useState(''),
    [msg, say] = useState(''),
    [busy, wait] = useState(false);
  const stored = localStorage.getItem(key);
  const left = 6 - (match.legalBalls % 6);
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
        Predict the over {p && <small>Over {p.over}</small>}
      </h2>
      {p ? (
        <>
          <div className="pick-time">
            {stored ? (
              <>
                <CheckCircle2 />
                Your pick is locked
              </>
            ) : (
              <>
                <Timer />
                {p.over === match.currentOver
                  ? 'Locks on the next delivery'
                  : left + (left === 1 ? ' ball' : ' balls') + ' left to predict'}
              </>
            )}
          </div>
          <div className="prediction-actions">
            <div className="choices">
              {['0-5', '6-10', '11+'].map((x, i) => (
                <button
                  key={x}
                  disabled={!!stored || busy}
                  aria-pressed={(stored || pick) === x}
                  onClick={() => choose(x)}
                >
                  <span className="run-meter" aria-hidden="true">
                    {[0, 1, 2].map((n) => (
                      <i key={n} data-lit={n <= i} />
                    ))}
                  </span>
                  <b>{x}</b>
                  <small>runs</small>
                </button>
              ))}
            </div>
            <div className="pick-points">
              <span>
                Exact pick <b>+10 pts</b>
              </span>
              <span>
                Adjacent <b>+3 pts</b>
              </span>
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
              {stored ? <CheckCircle2 size={17} /> : <ChevronRight size={17} />}
            </button>
          </div>
          {!stored && msg && <p role="status">{msg}</p>}
        </>
      ) : (
        <p>Waiting for the next prediction window.</p>
      )}
    </section>
  );
}
export function Talk({ chat, fan, login, failed, scope, jump, livePath }) {
  const [ask, mode] = useState(false),
    [msg, type] = useState(''),
    [reply, answer] = useState(''),
    [busy, wait] = useState(false);
  const [turns, setTurns] = useState([]);
  const thread = useRef();
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [turns, ask]);
  const log = useRef();
  const field = useRef();
  useEffect(() => {
    if (!jump) return;
    mode(true);
    answer('');
    type('');
    field.current?.focus();
    field.current?.scrollIntoView({ block: 'center' });
  }, [jump]);
  const pending = useRef(null);
  const context = useRef();
  useEffect(() => {
    setTurns([]);
    context.current = undefined;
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
  async function send(text = msg) {
    if (busy || !text.trim()) return;
    if (!ask && !fan) return login();
    answer('');
    if (ask) {
      setTurns((previous) => [...previous.slice(-19), { question: text }]);
      type('');
    }
    function finish(result) {
      setTurns((previous) =>
        previous.map((turn, i) => (i === previous.length - 1 ? { ...turn, ...result } : turn)),
      );
    }
    const request = new AbortController();
    pending.current = ask ? request : null;
    wait(true);
    try {
      const r = await api(
        (livePath || '') + (ask ? '/ask' : '/chat'),
        ask ? { question: text, context: context.current } : { text: msg },
        request.signal,
      );
      if (request.signal.aborted) return;
      if (ask) {
        context.current = r.context;
        finish({ answer: r.answer, through: r.evidence?.through });
      } else type('');
    } catch (e) {
      if (!request.signal.aborted) {
        if (ask) finish({ error: e.message });
        else answer(e.message);
      }
    } finally {
      if (!request.signal.aborted) {
        pending.current = null;
        wait(false);
      }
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
            {i ? <MessageCircleQuestion /> : <MessageCircle />}
            {x}
          </button>
        ))}
      </div>
      {ask ? (
        <div className="ask">
          <p>{livePath?'Ask about the latest SportScore snapshot':'Ask about this innings'}</p>
          {(livePath?['What is the score?', 'Match status', 'What is the run rate?']:['Who is the top scorer?', 'How many sixes?', 'What is the run rate?']).map((x) => (
            <button key={x} disabled={busy} onClick={() => send(x)}>
              {x} <ArrowUpRight size={14} />
            </button>
          ))}
          <div className="ai-thread" role="log" aria-label="Match questions" ref={thread}>
            {turns.map((turn, i) => (
              <div key={i}>
                <div className="question-bubble">
                  <b>You</b>
                  {turn.question}
                </div>
                <div className="answer-bubble">
                  <b>Krikbuzz AI</b>
                  {turn.error || turn.answer || 'Checking the scorecard…'}
                  {turn.through && <small>Through #{turn.through}</small>}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="messages" ref={log} role="log">
          {chat?.messages.map((c) => (
            <p key={c.id}>
              <span className="initial" aria-hidden="true">
                {Array.from(c.name)[0]}
              </span>
              <b>{c.name}</b> <span>{c.text}</span>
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
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          ref={field}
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
              s.lang = 'en-IN';
              s.interimResults = false;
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

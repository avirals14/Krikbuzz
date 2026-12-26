let local;
async function load() {
  const { getLlama, LlamaChatSession } = await import('node-llama-cpp');
  const llama = await getLlama({ gpu: false, build: 'never' });
  const model = await llama.loadModel({ modelPath: process.env.LOCAL_MODEL });
  const context = await model.createContext({ contextSize: 1024, threads: 3 });
  const sequence = context.getSequence();
  let queue = Promise.resolve();
  return (prompt, count, moderation) => {
    const result = queue.then(async () => {
      await sequence.clearHistory();
      const session = new LlamaChatSession({ contextSequence: sequence });
      try {
        const grammar = await llama.createGrammar({
          grammar: moderation
            ? 'root ::= "positive" | "negative"'
            : 'root ::= [A-' + String.fromCharCode(64 + count) + ']',
        });
        const value = await session.prompt(prompt, { temperature: 0, maxTokens: 4, grammar });
        const answer = moderation ? (value === 'positive' ? 'A' : 'B') : value;
        return { answer, tokens: sequence.nextTokenIndex };
      } finally {
        session.dispose();
      }
    });
    queue = result.catch(() => {});
    return result;
  };
}

// API and worker are separate processes. Share each process's initial load
// with the first request, without putting inference on the scoring path.
export function warmModel() {
  if (!process.env.AI_URL && process.env.LOCAL_MODEL) {
    local ??= load();
    local.catch(() => console.error('Local inference unavailable'));
  }
}

// The model chooses an approved intent or sentence. Never display its raw output.
export async function choose(db, task, instruction, choices, defaultIndex, data) {
  const prompt =
    instruction +
    ' Reply with only the letter of one option.\n' +
    choices.map((v, i) => String.fromCharCode(65 + i) + '. ' + v).join('\n') +
    '\nInput data: ' +
    JSON.stringify(data);
  const start = Date.now();
  let index = defaultIndex,
    fallback = true,
    tokens = null;
  const model = process.env.AI_MODEL || 'local';
  try {
    let answer;
    if (process.env.AI_URL) {
      const res = await fetch(process.env.AI_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(4000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.AI_KEY },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: 8,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (!res.ok) throw Error();
      const body = await res.json();
      answer = body.choices[0].message.content;
      tokens = body.usage?.total_tokens;
    } else if (process.env.LOCAL_MODEL) {
      const run = await (local ??= load());
      const mod = task === 'moderation';
      ({ answer, tokens } = await run(
        mod
          ? 'Classify sentiment. Reply positive or negative. Message: ' + JSON.stringify(data)
          : prompt,
        choices.length,
        mod,
      ));
    }
    const letter = answer
      ?.trim()
      .match(/^([A-Z])\b/i)?.[1]
      .toUpperCase();
    if (letter && letter.charCodeAt(0) - 65 < choices.length) {
      index = letter.charCodeAt(0) - 65;
      fallback = false;
    }
  } catch {
    /* explicit degraded path */
  }
  await db.query(
    'INSERT INTO ai_usage_logs(task,model,latency_ms,tokens,fallback) VALUES($1,$2,$3,$4,$5)',
    [task, model, Date.now() - start, tokens, fallback],
  );
  return { index, fallback };
}

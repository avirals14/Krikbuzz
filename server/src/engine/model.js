export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function phase(balls) {
  return balls < 36 ? 'powerplay' : balls < 90 ? 'middle' : 'death';
}

// Relative weights, normalized at draw time. Risk increases both boundaries and dismissals.
export function weights(s, batter, bowler) {
  const period = phase(s.balls);
  const required = s.target ? (s.target - s.runs) * 6 / (120 - s.balls) : 8;
  const pressure = Math.max(-0.25, Math.min(0.45, (required - 8) / 18));
  const risk = (period === 'death' ? 0.38 : period === 'powerplay' ? 0.12 : -0.08)
    + pressure + (batter.aggression - 68) / 110 - s.wickets * 0.023;
  const power = (batter.batting_power - bowler.bowling_economy) / 100;
  const control = (batter.batting_technique - bowler.wicket_taking) / 100;
  const rotation = (batter.strike_rotation - bowler.bowling_accuracy) / 100;
  const loose = (100 - bowler.bowling_accuracy) / 50;
  return [
    30 * Math.exp(-rotation * 0.55 - risk * 0.3),
    36 * Math.exp(rotation * 0.6 - risk * 0.3),
    8 * Math.exp(rotation * 0.4), 0.8,
    11 * Math.exp(power + risk),
    5 * Math.exp(1.4 * power + 1.3 * risk),
    s.freeHit ? 0 : 4.5 * Math.exp(risk - control),
    1 + 3 * loose, 0.35 + loose
  ];
}

const outcomes = [0, 1, 2, 3, 4, 6, 'W', 'WD', 'NB'];
export function draw(s, random) {
  const w = weights(s, s.batting.players[s.striker], s.bowlers[s.over % 5]);
  let roll = random() * w.reduce((a,b) => a+b, 0);
  for (let i = 0; i < w.length; i++) {
    roll -= w[i];
    if (roll < 0) return outcomes[i];
  }
  throw new RangeError('Random draw must be in [0,1)');
}

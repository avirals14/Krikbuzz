export function phrases(b) {
  if (b.dismissed) return ['Wicket! ' + b.name + ' has to go.', 'Breakthrough for the bowling side.'];
  if (b.extra_type === 'WD')
    return ['Wide. An extra and another delivery to come.', 'Outside the mark, a wide.'];
  if (b.extra_type === 'NB') return ['No-ball! Free hit coming up.', 'A no-ball adds an extra.'];
  const who = b.name;
  return {
    0: ['Dot ball. No addition to the score.', who + ' gets no run here.'],
    1: [who + ' picks up a single.', 'One run and a change of ends.'],
    2: ['Two more for ' + who + '.', 'A pair of runs off the bat.'],
    3: ['Three runs for ' + who + '.', 'They come back for three.'],
    4: ['Four! ' + who + ' finds the boundary.', 'To the rope for four.'],
    6: ['Six! ' + who + ' clears the rope.', 'Over the boundary for six!'],
  }[b.batter_runs];
}

import React from 'react';
export function Card({ card, teams }) {
  if (!card?.innings.length) return <p>Awaiting scorecard…</p>;
  return [...card.innings].reverse().map((i) => (
    <div key={i.innings} className="card">
      <h3>
        {teams?.find((t) => t.id === i.team)?.name || 'Innings ' + i.innings} · {i.score.runs}/
        {i.score.wickets} ({i.score.overs})
      </h3>
      <table>
        <thead>
          <tr>
            {['Batting', 'R', 'B', '4s', '6s', 'SR'].map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {i.batting.map((b) => (
            <tr key={b.id}>
              <td>
                {b.name}
                {!b.dismissed && b.balls > 0 ? ' *' : ''}
              </td>
              <td>{b.runs}</td>
              <td>{b.balls}</td>
              <td>{b.fours}</td>
              <td>{b.sixes}</td>
              <td>{b.strike_rate ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>Extras {i.extras}</p>
      <table>
        <thead>
          <tr>
            {['Bowling', 'O', 'M', 'R', 'W', 'Econ'].map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {i.bowling.map((b) => (
            <tr key={b.player_id}>
              <td>{b.name}</td>
              <td>
                {Math.floor(b.balls / 6)}.{b.balls % 6}
              </td>
              <td>{b.maidens}</td>
              <td>{b.runs}</td>
              <td>{b.wickets}</td>
              <td>{b.economy ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ));
}

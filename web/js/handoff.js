// Replay -> Plan: a Replay game at its step as Plan's URL state, with every pick on the board given to the player who
// really played it (who=), so Plan forecasts each action from the same open players Replay did. No DOM.

// {player name (trimmed): player id} over teams [{players: [{id, name}]}].
export function playerIds(teams) {
  return new Map(teams.flatMap((t) => t.players.map((p) => [p.name.trim(), p.id])));
}

// series: the Replay series doc; game: one of its games; pos: actions landed; team: the opponent's id (Plan's
// "Opponent"); vs: the other team's id, "" when it is Cloud9 Kia; players: playerIds(...).
export function planState({ series, game, pos, team, vs = "", players }) {
  const actions = game.actions.slice(0, pos);
  const who = actions.flatMap((a, k) => {
    const id = a.type === "pick" && a.player ? players.get(a.player.trim()) : undefined;
    return id === undefined ? [] : [[k, id]];
  });
  return {
    team, side: game.blue && game.blue.id === team ? "blue" : "red", vs, series: series.series_id, game: game.number,
    burn: game.burned_before.slice().sort(), draft: actions.map((a) => a.champion), who,
  };
}

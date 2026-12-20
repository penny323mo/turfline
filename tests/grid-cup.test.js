import assert from "node:assert/strict";
import test from "node:test";
import { boardResult, cupPosition, gridPair, gridSuggestion, gridRoutes, planGrid } from "../src/grid-cup.js";
import { newGame, start, next, settle, wager, newBudgetGame, newSeasonGame, gridTurn, defendGrid,
  snapshotAt, leaderTimeAt, changeSpeed, setStraightAssist } from "../src/race.js";
import { courseStart, LENGTH } from "../src/course.js";
import { newChallenge } from "../src/challenge.js";
import { newMatch } from "../src/friend-match.js";
import { enterRelay } from "../src/relay.js";

const seeded = seed => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) + .5) / 4294967296;
function running(n, metres = 1200, number = 1) {
  const game = newGame(seeded(n), number, metres);
  planGrid(game, 4, gridPair(game.race)[0]);
  start(game, 1000, seeded(121 * n));
  return game;
}
const clock = (r, seconds) => r.anchor + seconds * 1000;
const at = (r, left) => leaderTimeAt(r.plan, LENGTH - left);

test("eight lines, corners, defence before forks, and a full board decided by area", () => {
  for (const line of [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]]) {
    for (const team of [1, 2]) {
      const cells = Array(9).fill(0);
      cells[line[0]] = cells[line[2]] = team;
      assert.equal(gridSuggestion(cells, team).cell, line[1]);
      assert.equal(gridSuggestion(cells, 3 - team).cell, line[1]);
      assert.equal(boardResult(cells), null);
      cells[line[1]] = team;
      assert.deepEqual(boardResult(cells), { winner: team, line });
    }
  }
  assert.deepEqual(boardResult([1,2,1,1,2,2,2,1,1]), { winner: 1, line: [] });
  assert.equal(gridSuggestion(Array(9).fill(0)).cell, 4);
  assert.equal(gridSuggestion([1,1,0,2,2,0,0,0,0], 2).cell, 5);
});

test("entry can be changed or cancelled, without spending credit, dealing a race or touching restricted modes", () => {
  const game = newGame(seeded(1)), original = structuredClone(game), [a,b] = gridPair(game.race);
  assert.notEqual(a,b);
  for (const [cell,runner] of [[1,9],[1,undefined],[1,null],[-1,a],[9,b],["1",a],[1.2,b]]) {
    assert.throws(() => planGrid(game, cell, runner));
    assert.deepEqual(game,original);
  }
  planGrid(game, 4, a);
  const alternate = gridPair(game.race,1)[1];
  assert.throws(() => planGrid(game,1,b));
  planGrid(game, 1, alternate);
  assert.deepEqual(game.race.grid, {cell: 1, runner: alternate});
  planGrid(game, null);
  assert.deepEqual(game, original);
  for (const g of [newBudgetGame(),newSeasonGame(),newMatch("v3-123456abcdef"),newChallenge("2026-01-01")]) {
    const before = structuredClone(g);
    assert.throws(() => planGrid(g, 0, gridPair(g.race)[0]));
    assert.deepEqual(g, before);
  }
});

test("all three starts time the attack from the gate and fix the closest two at 600 m, without leaking the result", () => {
  for (const metres of [1000,1200,1400]) {
    const game = running(metres,metres), r = game.race;
    const open = at(r,600), close = at(r,300), first = leaderTimeAt(r.plan,courseStart(r) + 200);
    const attack = gridTurn(game,first - .001);
    assert.equal(attack.phase,"attack");
    assert.equal(attack.attack,undefined);
    assert.equal(attack.pair,undefined);
    assert.throws(() => planGrid(game, null));
    const before = gridTurn(game,open - .001);
    const lead = snapshotAt(r,first).order.find(i=>gridPair(r).includes(i));
    assert.equal(before.attack, lead === r.grid.runner ? 1 : 2);
    assert.equal(before.phase,"claimed");
    assert.equal(before.pair,undefined);
    const state = gridTurn(game,open), frame = snapshotAt(r,open);
    assert.equal(state.phase,"defend");
    assert.equal(state.close,close);
    assert.deepEqual(state.pair,gridTurn(structuredClone(game),close-.001).pair);
    assert.equal(gridTurn(game,close).phase,"locked");
    const [a,b] = state.pair, gap = frame.ds[a] - frame.ds[b];
    assert.ok(a!==b && gap >= 0);
    for (const i of frame.order) for (const j of frame.order)
      if (i!==j) assert.ok(Math.abs(frame.ds[i]-frame.ds[j]) >= gap);
    assert.throws(() => defendGrid(game,b,clock(r,open-.001)));
    assert.throws(() => defendGrid(game,frame.order.find(i=>!state.pair.includes(i)),clock(r,open+.1)));
    defendGrid(game,b,clock(r,open+.01));
    assert.equal(gridTurn(game,close).guard,b);
    defendGrid(game,a,clock(r,close-.001));
    assert.throws(() => defendGrid(game,b,clock(r,close+.001)));
    assert.throws(() => defendGrid(game,"shield",clock(r,close+.001)));
  }
});

test("2x and straight assist use the saved clock, and a shield can only protect one defence in a cup", () => {
  const g = running(11), r = g.race;
  changeSpeed(g,2,r.anchor);
  setStraightAssist(g,true,r.anchor);
  const turn = gridTurn(g,at(r,600));
  const left = (at(r,600)+.01)/2;
  const loser = turn.pair.toSorted((a,b)=>r.plan[b].finish-r.plan[a].finish)[0];
  defendGrid(g,loser,clock(r,left));
  defendGrid(g,"shield",clock(r,left));
  assert.throws(()=>defendGrid(g,"shield",clock(r,left+.1)));
  assert.throws(()=>defendGrid(g,turn.pair[0],clock(r,at(r,300))));
  assert.equal(settle(g,clock(r,200)), true);
  assert.equal(g.gridCup.cells[turn.target],0);
  assert.equal(g.gridCup.shieldUsed,true);
  assert.throws(()=>defendGrid(g,turn.pair[0],clock(r,200)));
  next(g,seeded(17));
  assert.throws(()=>planGrid(g,4,gridPair(g.race)[0]));
  planGrid(g,1,gridPair(g.race,1)[1]);
  start(g,1000,seeded(24));
  assert.throws(()=>defendGrid(g,"shield",clock(g.race,at(g.race,600)+.01)));
});

test("settlement after a suspended tab is identical to live play, with the same wagers, relay and race RNG", () => {
  for (let n=1;n<=9;n++) {
    const g = newGame(seeded(n),n);
    wager(g,{ market:"place", picks:[3], stake:50, id:"ticket" });
    enterRelay(g,true);
    const other = structuredClone(g);
    planGrid(g,4,gridPair(g.race)[1]);
    start(g,1000,seeded(n+100));
    start(other,1000,seeded(n+100));
    assert.deepEqual(g.race.plan, other.race.plan);
    const paused = structuredClone(g), live = gridTurn(g,at(g.race,600));
    assert.equal(live.guard,live.pair[0]);
    assert.equal(settle(g,clock(g.race,live.close)),false);
    assert.equal(g.gridCup,undefined);
    for (const copy of [g,paused,other]) assert.equal(settle(copy,200000),true);
    assert.deepEqual(paused,g);
    assert.equal(g.gridCup.cells.filter(Boolean).length,2);
    assert.equal(settle(g,200001),false);
    assert.deepEqual(paused,g);
    delete g.gridCup;
    delete g.race.grid;
    assert.deepEqual(g,other);
  }
});

test("a line at 200 m ends play immediately and restarts only on the next confirmed game", () => {
  for (let n=1;n<=12;n++) {
    const game = running(n), r = game.race;
    const winner = gridTurn(game,at(r,600)).attack;
    game.gridCup = { ...cupPosition(game), cells:[winner,0,0,0,0,0,0,0,winner], round:1 };
    const turn = gridTurn(game,at(r,300));
    assert.equal(turn.phase,"complete");
    assert.equal(turn.target,undefined);
    assert.throws(()=>defendGrid(game,"shield",clock(r,at(r,600)+1)));
    settle(game,200000);
    assert.deepEqual(boardResult(game.gridCup.cells),{winner,line:[0,4,8]});
    assert.equal(game.gridCup.wins,Number(winner===1));
    assert.equal(game.gridCup.losses,Number(winner===2));
    assert.equal(game.gridCup.best,Number(winner===1));
    const finished = structuredClone(game.gridCup);
    next(game,seeded(13));
    planGrid(game,0,gridPair(game.race,0)[0]);
    assert.deepEqual(cupPosition(game).cells,Array(9).fill(0));
    planGrid(game,null);
    assert.deepEqual(game.gridCup,finished);
  }
});

test("a skipped race across the meeting boundary keeps the position, and a won shield pick still spends it", () => {
  const g = running(52,1200,6), r = g.race, turn = gridTurn(g,at(r,600));
  const first = turn.pair.toSorted((a,b)=>r.plan[a].finish-r.plan[b].finish)[0];
  defendGrid(g,first,clock(r,turn.open+.1));
  defendGrid(g,"shield",clock(r,turn.open+.1));
  settle(g,200000);
  assert.equal(g.gridCup.cells[turn.target],1);
  assert.ok(g.gridCup.shieldUsed);
  const board = structuredClone(g.gridCup);
  next(g,seeded(13)); start(g,1000,seeded(33)); settle(g,200000); next(g,seeded(15));
  assert.deepEqual(cupPosition(g),board);
  assert.equal(g.race.number,8);
});

test("pick any unblocked route without changing a race, and recognise two real lines on the same claim", () => {
  const game = running(31);
  const player = gridTurn(game,100).attack;
  if (player === 2) game.race.grid.runner = gridPair(game.race).find(i=>i!==game.race.grid.runner);
  const cells = [0,1,0,1,0,1,0,1,0];
  game.gridCup = { ...cupPosition(game), cells, round: 3, route: 4 };
  assert.deepEqual(gridRoutes(cupPosition(game)).map(s=>s.id).sort(),[0,1,2,3,4,5,6,7]);
  assert.equal(gridRoutes(cupPosition(game))[0].id,4);
  settle(game,200000);
  assert.deepEqual(game.race.grid.result.earned,[1,4]);
  assert.deepEqual(game.gridCup.collection,[0,1,0,0,1,0,0,0]);
  assert.equal(game.gridCup.quick,0);
  assert.equal(game.gridCup.wins,1);
  assert.equal(settle(game,300000),false);
  next(game,seeded(5));
  const cup = cupPosition(game);
  assert.deepEqual(cup.collection,[0,1,0,0,1,0,0,0]);
  assert.equal(cup.route,undefined);
  for (const {id,line} of gridRoutes(cup)) {
    const cell = line[0];
    planGrid(game,cell,gridPair(game.race,cell)[0],id);
    assert.equal(game.race.grid.route,id);
  }
  planGrid(game,null);
  assert.throws(()=>planGrid(game,4,gridPair(game.race)[0],9));
  game.gridCup = {...cup,cells:[2,0,0,0,1,0,0,0,0],route:6,round:1};
  assert.ok(gridRoutes(game.gridCup).every(r=>!r.line.includes(0)));
  assert.throws(()=>planGrid(game,1,gridPair(game.race,1)[0],6));
});

test("protect previously earned routes and only count a real two-race win as a quick victory", () => {
  for (const [won,full] of [[true,false],[false,false],[true,true]]) {
    const g=running(16),r=g.race;
    if ((gridTurn(g,100).attack===1)!==won) r.grid.runner=gridPair(r).find(i=>i!==r.grid.runner);
    const side=won?1:2;
    const cells=full?[2,1,1,1,0,2,2,2,1]:[side,0,0,0,0,0,0,0,side];
    g.gridCup={...cupPosition(g),cells,round:full?4:1,collection:[0,0,0,0,0,0,3,0],quick:2};
    settle(g,200000);
    assert.equal(g.gridCup.quick,won&&!full?3:2);
    assert.deepEqual(g.gridCup.collection,[0,0,0,0,0,0,won&&!full?4:3,0]);
    assert.deepEqual(g.race.grid.result.earned,[]);
  }
});

function lostOpening(n) {
  const g = running(n), r = g.race;
  // Replay the same draw with the other selection if the first fixture won.
  const turn = gridTurn(g,at(r,600));
  const pick = turn.attack === 1 ? gridPair(r).find(i => i !== r.grid.runner) : r.grid.runner;
  const copy = newGame(seeded(n),1,1200);
  wager(copy,{market:"place",picks:[3],stake:50,id:"counter-test"});
  planGrid(copy,4,pick,6);
  start(copy,1000,seeded(121*n));
  assert.deepEqual(copy.race.plan,r.plan);
  assert.equal(gridTurn(copy,at(r,600)).attack,2);
  return copy;
}

test("counter uses one shield and the original chaser, with a reversible choice until 300 m", () => {
  const g = lostOpening(11), r = g.race, { open, close, pair } = gridTurn(g,at(r,600));
  const now = clock(r,open+.01), end = clock(r,close+.01);
  assert.throws(()=>defendGrid(g,"counter",clock(r,open-.01)));
  assert.throws(()=>defendGrid(g,"withdraw",now));
  for (const old of [null,pair[0],pair[1]]) {
    const game = structuredClone(g);
    if (old != null) defendGrid(game,old,now);
    const before = structuredClone(game);
    defendGrid(game,"counter",now);
    assert.equal(game.race.grid.counter,true);
    assert.equal(gridTurn(game,close-.001).guard,pair[1]);
    assert.equal(gridTurn(game,close).guard,pair[1]);
    assert.equal(game.gridCup,undefined);
    const chosen = structuredClone(game);
    for (const action of ["counter","shield",...pair]) assert.throws(()=>defendGrid(game,action,now));
    assert.throws(()=>defendGrid(game,"withdraw",end));
    assert.deepEqual(game,chosen);
    defendGrid(game,"withdraw",clock(r,close-.001));
    assert.deepEqual(game,before);
    assert.equal(gridTurn(game,close).guard,old ?? pair[0]);
    assert.throws(()=>defendGrid(game,"counter",end));
    defendGrid(game,"shield",now);
    assert.throws(()=>defendGrid(game,"counter",now));
  }
  const used = structuredClone(g);
  used.gridCup = {...cupPosition(g),shieldUsed:true};
  assert.throws(()=>defendGrid(used,"counter",now));
  const held = structuredClone(g);
  held.race.grid.runner = gridPair(r).find(i=>i!==r.grid.runner);
  assert.equal(gridTurn(held,open).attack,1);
  assert.throws(()=>defendGrid(held,"counter",now));
  for (const cells of [[2,0,0,0,0,0,0,0,2],[1,2,1,1,0,2,2,1,1]]) {
    const done = structuredClone(g);
    done.gridCup = {...cupPosition(g),cells};
    assert.equal(gridTurn(done,open).phase,"complete");
    assert.throws(()=>defendGrid(done,"counter",now));
  }
});

test("a live counter settles exactly two squares, preserves the first call and cannot change the ticket or wallet", () => {
  const outcomes = new Set();
  for (let n=1;n<=28;n++) {
    const game = lostOpening(n), r = game.race;
    game.gridCup={...cupPosition(game),cells:[1,0,0,0,0,0,0,0,1],round:1};
    const turn=gridTurn(game,at(r,600)), [leader,chaser]=turn.pair;
    const won=r.plan[chaser].finish<r.plan[leader].finish;
    outcomes.add(won);
    const normal=structuredClone(game);
    delete normal.race.grid;
    settle(normal,200000);
    changeSpeed(game,2,r.anchor);
    defendGrid(game,"counter",clock(r,(turn.open+.2)/2));
    const restored=structuredClone(game);
    assert(settle(restored,200000));
    const {race,gridCup:cup}=restored;
    const team=won?1:2, expected=game.gridCup.cells.slice();
    expected[r.grid.cell]=expected[turn.target]=team;
    assert.deepEqual(cup.cells,expected);
    assert.equal(cup.shieldUsed,true);
    assert.equal(cup.round,2);
    assert.equal(cup.collection[6],Number(won));
    assert.equal(cup.quick,Number(won));
    assert.equal(cup.wins,Number(won));
    assert.equal(race.grid.result.guard,chaser);
    assert.equal(race.grid.result.attack,2);
    assert.equal(race.grid.result.defence,team);
    assert.deepEqual(race.settlement,normal.race.settlement);
    assert.deepEqual(race.tickets,normal.race.tickets);
    assert.deepEqual(race.plan,normal.race.plan);
    assert.equal(restored.balance,normal.balance);
    const once=structuredClone(restored);
    assert.equal(settle(restored,300000),false);
    assert.deepEqual(restored,once);
    next(restored,seeded(23));
    assert.equal(cupPosition(restored).shieldUsed,!won);
    assert.equal(cupPosition(restored).collection[6],Number(won));
  }
  assert.deepEqual(outcomes,new Set([true,false]));
});

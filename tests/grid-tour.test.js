import assert from "node:assert/strict";
import test from "node:test";
import {
  sprint, canSwap, swapRunner, canDouble, forecast, playCell, chooseRunner, tickSprint,
} from "../src/grid-sprint.js";
import { LENGTH, leaderTimeAt } from "../src/race.js";

function attack(match, cell, hit = true) {
  const leg = match.legs[match.index];
  assert.ok(playCell(match,cell));
  assert.equal(match.phase,"run");
  assert.ok(chooseRunner(match,leg.pair.find(i => (i === leg.winner) === hit)));
  return leg;
}

test("Eagle takes a corner over an edge block but never passes up an immediate line",() => {
  const m = sprint(142,0);
  attack(m,4);
  tickSprint(m,100);
  assert.ok([0,2,8].includes(m.last.reply));
  assert.equal(m.cells[1],0);

  // A win on the top edge beats both the corner and blocking the player's line.
  const trap = sprint(34,0);
  attack(trap,8);
  tickSprint(trap,100);
  attack(trap,3);
  assert.equal(forecast(trap).reply,1);
  tickSprint(trap,100);
  assert.deepEqual(trap.result,{winner:2,line:[0,1,2]});
});

test("Wall holds the middle even on a central opening, then blocks an outside line",() => {
  for (let seed=0;seed<9;seed++) {
    const m = sprint(seed,1);
    assert.deepEqual(m.cells.toSorted(),[0,0,0,0,0,0,0,1,2]);
    assert.equal(m.cells[4],2);
    const mine = m.cells.indexOf(1);
    const row = Math.floor(mine/3);
    const line = row === 1 ? [mine-3,mine,mine+3] : [3*row,3*row+1,3*row+2];
    const [target,block] = line.filter(i => i !== mine);
    attack(m,target);
    assert.equal(forecast(m).reply,block);
    tickSprint(m,100);
    assert.equal(m.last.reply,block);
  }
});

test("a clean sweep without a line beats classic but the final rival defends the title",() => {
  for (const stage of [undefined,2]) {
    const m = sprint(142,stage);
    const winner = stage == null ? 1 : 2;
    for (const cell of [4,3,8]) {
      attack(m,cell);
      assert.equal(forecast(m).win,cell === 8 ? winner : 0);
      tickSprint(m,100);
    }
    assert.equal(m.hits,3);
    assert.deepEqual(m.result,{winner,line:[]});
  }
});

test("a missed call can still set up a title-winning line with a single correct pick",() => {
  const m = sprint(1456,2);
  attack(m,4,false);
  tickSprint(m,100);
  assert.equal(m.phase,"reply");
  assert.ok(playCell(m,8));
  attack(m,6);
  assert.equal(forecast(m).win,1);
  tickSprint(m,100);
  assert.equal(m.hits,1);
  assert.deepEqual(m.result,{winner:1,line:[6,7,8]});
});

test("a swap needs a cup pick and a different runner before 25 m, and spends the whole match tactic",() => {
  const classic = sprint(142);
  const normal = attack(classic,4,false);
  assert.equal(canSwap(classic),false);
  assert.equal(swapRunner(classic,normal.winner),false);
  const m = sprint(142,2);
  assert.equal(canSwap(m),false);
  const leg = attack(m,4,false);
  const cutoff = leaderTimeAt(leg.pair.map(i => m.race.plan[i]),LENGTH-leg.left-25);
  const late = structuredClone(m);
  late.t = cutoff+.001;
  assert.equal(canSwap(late),false);
  assert.equal(swapRunner(late,leg.winner),false);
  m.t = cutoff-.001;
  assert.equal(swapRunner(m,leg.pick),false);
  assert.equal(swapRunner(m,999),false);
  assert.ok(canSwap(m));
  assert.ok(swapRunner(m,leg.winner));
  assert.equal(leg.pick,leg.winner);
  assert.equal(swapRunner(m,leg.initial),false);
  tickSprint(m,100);
  assert.equal(m.hits,1);
  attack(m,3);
  assert.equal(canSwap(m),false);
  assert.equal(canDouble(m),false);
  assert.equal(playCell(m,5),false);
});

test("a provisional double can be cancelled for a swap, a settled double cannot",() => {
  const m = sprint(142,2);
  attack(m,4);
  tickSprint(m,100);
  const leg = attack(m,3,false);
  assert.ok(canSwap(m));
  assert.ok(playCell(m,5));
  assert.equal(canSwap(m),false);
  assert.equal(swapRunner(m,leg.winner),false);
  const cancelled = structuredClone(m);
  assert.ok(playCell(cancelled,5));
  assert.ok(swapRunner(cancelled,leg.winner));
  assert.equal(canDouble(cancelled),false);
  tickSprint(m,100);
  attack(m,8,false);
  assert.equal(canSwap(m),false);
  assert.equal(swapRunner(m,m.legs[2].winner),false);
});

test("the board alone predicts both outcomes of the 04 then 02 trap, without mutating it",() => {
  const m = sprint(17);
  attack(m,4);
  tickSprint(m,100);
  for (const double of [false,true]) for (const hit of [false,true]) {
    const turn = structuredClone(m);
    const leg = attack(turn,5,hit);
    if (double) assert.ok(playCell(turn,2));
    const before = structuredClone(turn);
    const preview = forecast(turn);
    assert.deepEqual(turn,before);
    const blind = structuredClone(turn);
    Object.defineProperty(blind.legs[1],"winner",{get:() => assert.fail("read the race outcome")});
    assert.deepEqual(forecast(blind),preview);
    assert.equal(preview.win,double ? 1 : 2);
    assert.equal(preview.lose,double ? 2 : 0);
    assert.equal(preview.reply,double ? undefined : 2);
    tickSprint(turn,100);
    assert.equal(turn.result?.winner ?? 0,hit ? preview.win : preview.lose);
    if (hit) assert.equal(leg.reply,preview.reply);
    if (!hit && !double) assert.equal(turn.phase,"reply");
  }
});

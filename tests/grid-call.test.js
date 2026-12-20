import test from "node:test";
import assert from "node:assert/strict";
import { courseStart, LENGTH } from "../src/course.js";
import { boardResult, callChoices, cupPosition, gridPair, planGrid } from "../src/grid-cup.js";
import { newGame, wager, start, changeSpeed, setStraightAssist, leaderTimeAt, gridTurn,
  callGrid, withdrawGridCall, defendGrid, settle, next } from "../src/race.js";

function gameAt(seed = 142, metres = 1200, speed = 1) {
  const rng = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)+.5)/4294967296;
  const game = newGame(rng,1,metres), r = game.race;
  wager(game,{market:"place",picks:[3],stake:50,id:"ticket"});
  planGrid(game,4,0,6);
  start(game,1000,rng);
  changeSpeed(game,speed,r.anchor);
  if (speed === 2) setStraightAssist(game,true,r.anchor);
  const first = leaderTimeAt(r.plan,courseStart(r)+200);
  const deadline = leaderTimeAt(r.plan,LENGTH-600);
  const time = t => r.anchor + t*1000/speed;
  return { game, r, first, deadline, time, now:time(first+1) };
}

test("calling a square opens at 200 m and replaces, never extends, the 600 m defence", () => {
  for (const metres of [1000,1200,1400]) for (const speed of [1,2]) {
    const {game,r,first,deadline,time} = gameAt(142,metres,speed);
    const pair = gridPair(r,8);
    assert.throws(() => callGrid(game,8,pair[1],time(first-.001)));
    assert.equal(gridTurn(game,first).phase,"claimed");
    assert.equal(gridTurn(game,first).open,deadline);
    assert.throws(() => callGrid(game,8,pair[1],time(deadline+.001)));
    callGrid(game,8,pair[1],time(first+.001));
    assert.deepEqual(r.grid.call,{target:8,runner:pair[1]});
    assert.equal(gridTurn(game,deadline-.001).phase,"called");
    const locked = gridTurn(game,deadline);
    assert.equal(locked.phase,"locked");
    assert.equal(locked.target,8);
    assert.equal(locked.guard,pair[1]);
    assert.deepEqual(locked.pair,pair);
    assert.throws(() => withdrawGridCall(game,r.grid.call,time(deadline+.001)));
    for (const action of [pair[0],"counter","shield","withdraw"])
      assert.throws(() => defendGrid(game,action,time(deadline+1)));
    assert.equal(game.gridCup,undefined);
    assert.equal(r.grid.result,undefined);
  }
});

test("a call needs an alternative empty square, its own pair and an unspent shield", () => {
  const { game,r,now,first } = gameAt();
  const proposed = gridTurn(game,first).target;
  const original = structuredClone(game);
  for (const target of [4, proposed, -1, 9, 2.5, null, "8", undefined]) {
    assert.throws(() => callGrid(game,target,gridPair(r,Number.isInteger(target)&&target>=0?target:4)[0],now));
  }
  for (const runner of [0,3,6,null,undefined,"5"]) assert.throws(() => callGrid(game,8,runner,now));
  assert.deepEqual(game,original);
  game.gridCup = { ...cupPosition(game),cells:[1,0,0,0,0,0,0,0,2],round:1 };
  assert.throws(() => callGrid(game,8,5,now));
  game.gridCup.shieldUsed = true;
  assert.throws(() => callGrid(game,6,1,now));
  delete r.grid;
  assert.throws(() => callGrid(game,8,5,now));
});

test("a stale confirmation or withdrawal cannot overwrite a different call", () => {
  const { game,r,now,deadline,time } = gameAt(), original = structuredClone(game);
  callGrid(game,8,5,now);
  const first = structuredClone(r.grid.call);
  assert.throws(() => callGrid(game,8,1,now));
  assert.throws(() => withdrawGridCall(game,{target:8,runner:1},now));
  withdrawGridCall(game,first,now);
  assert.deepEqual(game,original);
  assert.throws(() => withdrawGridCall(game,first,now));
  callGrid(game,7,5,now);
  assert.throws(() => withdrawGridCall(game,first,now));
  withdrawGridCall(game,r.grid.call,time(deadline-.01));
  assert.deepEqual(game,original);
  assert.equal(gridTurn(game,deadline).phase,"defend");
  defendGrid(game,"counter",time(deadline+1));
  assert.equal(r.grid.counter,true);
});

test("a suspended call settles once, preserves the first square and leaves the original target free", () => {
  for (const seed of [142,1]) {
    const { game,r,now,first } = gameAt(seed);
    const control = structuredClone(game), claim = gridTurn(game,first);
    callGrid(game,8,5,now);
    const resumed = structuredClone(game);
    const won = seed === 142;
    assert.equal(r.plan[5].finish < r.plan[1].finish,won);
    for (const g of [game,resumed,control]) assert.equal(settle(g,200000),true);
    assert.equal(settle(resumed,210000),false);
    assert.deepEqual(resumed,game);
    const { cells } = game.gridCup;
    assert.equal(cells[4],claim.attack);
    assert.equal(cells[claim.target],0);
    assert.equal(cells[8],won?1:2);
    assert.equal(game.gridCup.shieldUsed,true);
    assert.equal(r.grid.result.from,claim.target);
    assert.equal(r.grid.result.target,8);
    assert.equal(r.grid.result.guard,5);
    assert.deepEqual(r.grid.result.pair,[1,5]);
    for (const copy of [resumed,control]) {
      delete copy.gridCup;
      delete copy.race.grid;
    }
    assert.deepEqual(resumed,control);
    next(game,()=>.6);
    assert.equal(cupPosition(game).shieldUsed,true);
  }
});

test("a completed opening or a sole empty square cannot be turned into a second attack", () => {
  const {game,first,now} = gameAt();
  for (const cells of [[2,0,0,0,0,0,0,0,2],[1,2,1,1,0,2,2,1,0]]) {
    game.gridCup = {...cupPosition(game),cells};
    const turn = gridTurn(game,first);
    assert.ok(turn.result || turn.cells.filter(n=>!n).length===1);
    assert.throws(() => callGrid(game,8,1,now));
  }
});

test("a called line can decide the cup for either side without transferring the abandoned square", () => {
  for (const winner of [1,2]) {
    const {game,r,now,first} = gameAt();
    const cup = cupPosition(game);
    game.gridCup = {...cup,cells:[1,1,0,0,0,0,winner,winner,0],round:2};
    const claim = gridTurn(game,first);
    assert.notEqual(claim.target,8);
    assert.equal(claim.result,undefined);
    callGrid(game,8,winner===1?5:1,now);
    settle(game,200000);
    assert.equal(game.gridCup.cells[claim.target],0);
    assert.equal(boardResult(game.gridCup.cells).winner,winner);
    assert.equal(game.gridCup.collection[2],Number(winner===1));
    assert.equal(game.gridCup.losses,Number(winner===2));
    assert.equal(cupPosition(game).shieldUsed,false);
    assert.equal(r.grid.result.defence,winner);
  }
});

test("the suggested call shows both threats and the chosen route without using the draw", () => {
  const cells = [1,1,0,0,0,2,0,0,2];
  const options = callChoices({cells,target:3},6);
  assert.equal(options[0].cell,2);
  assert.equal(options[0].win,true);
  assert.equal(options[0].risk,true);
  assert.deepEqual(options.map(o=>o.cell).sort(),[2,4,6,7]);
  assert.equal(callChoices({cells:[1,0,0,0,1,0,0,0,0],target:8},1)[0].cell,3);
  assert.deepEqual(callChoices({cells:[1,2,1,2,1,2,2,1,0],target:8}),[]);
  assert.deepEqual(cells,[1,1,0,0,0,2,0,0,2]);
});

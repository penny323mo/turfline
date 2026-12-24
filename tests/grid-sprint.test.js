import assert from "node:assert/strict";
import test from "node:test";
import { sprint, threats, canDouble, playCell, chooseRunner, tickSprint } from "../src/grid-sprint.js";
import { boardResult, gridPosition, gridSuggestion } from "../src/grid-cup.js";
import { LENGTH, leaderTimeAt } from "../src/race.js";
import { pairChase } from "../src/broadcast.js";

function call(match, cell, hit) {
  const leg = match.legs[match.index];
  assert.ok(playCell(match,cell));
  assert.equal(match.phase,"run");
  assert.ok(chooseRunner(match,leg.pair.find(i => (i === leg.winner) === hit)));
  assert.equal(chooseRunner(match,leg.winner),false);
  return leg;
}
test("a square takes a race, rejects invalid taps and is not awarded before the actual marker",() => {
  const m = sprint(142), before = structuredClone(m);
  for (const c of [-1,6,7,9,1.5,"4",null]) assert.equal(playCell(m,c),false);
  assert.equal(chooseRunner(m,m.legs[0].winner),false);
  tickSprint(m,100);
  assert.deepEqual(m,before);
  const leg = call(m,4,true);
  assert.equal(canDouble(m),false);
  assert.equal(playCell(m,3),false);
  tickSprint(m,leg.end-leg.open-.001);
  assert.deepEqual(m.cells,before.cells);
  tickSprint(m,50);
  assert.equal(m.t,leg.end);
  assert.equal(m.phase,"plan");
  assert.equal(m.cells[4],1);
  assert.equal(m.cells[1],2);
  assert.equal(leg.tactic,"截擊");
  tickSprint(m,1000);
  assert.equal(m.index,1);
  assert.equal(m.t,leg.end);
});
test("a missed deadline loses the chosen tile, but a human reply can save the match",() => {
  const m = sprint(1456);
  playCell(m,4);
  const l = m.legs[0];
  m.t = l.close;
  assert.equal(chooseRunner(m,l.winner),false);
  tickSprint(m,100);
  assert.equal(m.phase,"reply");
  assert.equal(playCell(m,4),false);
  assert.deepEqual(threats(m.cells,2),[8]);
  assert.ok(playCell(m,8));
  assert.equal(m.hits,0);
  assert.deepEqual(threats(m.cells,1),[6]);
  call(m,6,true);
  tickSprint(m,100);
  assert.deepEqual(m.result,{winner:1,line:[6,7,8]});
  assert.equal(m.legs[1].reply,undefined);
  assert.equal(m.hits,1);
});
test("double replaces the reply, can be cancelled or retargeted up to 25 m, and risks both cells",() => {
  for (const hit of [true,false]) {
    const m = sprint(142);
    call(m,4,true);
    tickSprint(m,30);
    const l = call(m,3,hit);
    assert.equal(playCell(m,3),false);
    assert.equal(playCell(m,1),false);
    assert.ok(playCell(m,8));
    assert.ok(playCell(m,8));
    assert.equal(l.extra,undefined);
    assert.ok(playCell(m,8));
    assert.ok(playCell(m,5));
    m.t = leaderTimeAt(l.pair.map(i => m.race.plan[i]),LENGTH-l.left-25) + .001;
    assert.equal(playCell(m,5),false);
    assert.equal(l.extra,5);
    tickSprint(m,40);
    assert.equal(m.doubled,true);
    assert.equal(m.cells[3],hit ? 1 : 2);
    assert.equal(m.cells[5],m.cells[3]);
    assert.equal(l.reply,undefined);
    if (hit) assert.deepEqual(m.result,{winner:1,line:[3,4,5]});
    else {
      call(m,8,false);
      assert.equal(canDouble(m),false);
      tickSprint(m,40);
      assert.equal(m.phase,"reply");
      assert.ok(playCell(m,0));
      assert.equal(m.result?.winner,2);
    }
  }
});
test("ordinary, counter and shield previews never settle or mutate a position",() => {
  const turn = {cells:[1,1,0,0,2,0,0,0,2],pair:[0,3],target:2};
  const before = structuredClone(turn);
  assert.equal(boardResult(gridPosition({},turn,true)).winner,1);
  assert.equal(gridPosition({shield:true},turn,false)[2],0);
  assert.equal(gridPosition({},turn,false)[2],2);
  assert.equal(gridPosition({counter:true,cell:4},turn,true)[4],1);
  assert.deepEqual(turn,before);
});
test("all three checkpoints end the game, line takes precedence over prediction count, every answer can be reached",() => {
  const ends = new Set();
  for (let n=0;n<48;n++) {
    const seed = sprint(n);
    for (const leg of seed.legs) {
      const times = leg.pair.map(i => leaderTimeAt([seed.race.plan[i]],LENGTH-leg.left));
      assert.equal(leg.winner,leg.pair[times[0]<=times[1] ? 0 : 1]);
    }
    for (let bits=0;bits<8;bits++) {
      const m = structuredClone(seed);
      for (let turn=0;turn<3 && !m.done;turn++) {
        assert.equal(m.index,turn);
        const target = n%2 ? gridSuggestion(m.cells,1).cell : m.cells.indexOf(0);
        call(m,target,!!(bits & (1<<turn)));
        tickSprint(m,100);
        if (m.phase === "reply") playCell(m,gridSuggestion(m.cells,1).cell);
      }
      assert.ok(m.done);
      const line = boardResult(m.cells);
      assert.deepEqual(m.result,line ?? {winner:m.hits>=2 ? 1 : 2,line:[]});
      ends.add(m.result.winner + "/" + !!line);
      const final = structuredClone(m);
      assert.equal(playCell(m,m.cells.indexOf(0)),false);
      tickSprint(m,50);
      assert.deepEqual(m,final);
    }
  }
  assert.equal(ends.size,4);
});
test("pair chase covers the near silhouettes and is independent of who leads",() => {
  for (const aspect of [.55,.8,1,1.6,2.6]) for (const width of [1.3,3,6.2,9]) {
    const pair = [{x:-2,z:1},{x:-2+width,z:-2}];
    const lens = pairChase(pair,0,1,aspect);
    assert.deepEqual(lens,pairChase(pair,1,0,aspect));
    const cover = aspect * (lens.z-lens.eyeZ) * Math.tan(lens.fov*Math.PI/360);
    for (const p of pair) assert.ok(Math.abs(p.x-lens.x)+1 < cover);
  }
});

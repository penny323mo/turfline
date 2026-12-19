import test from "node:test";
import assert from "node:assert/strict";
import { newGame, settle, snapshotAt, start, wager } from "../src/race.js";
import { finishDirector } from "../src/on-air.js";
import { raceTurningPoint, wireReturn } from "../src/wire-recap.js";

function sealed(seed = 142) {
  const rng = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) + .5) / 4294967296;
  const game = newGame(rng,1,1200);
  wager(game,{market:"place",picks:[3],stake:50,id:"04"});
  start(game,0,rng);
  settle(game,100000);
  return game.race;
}

test("the decisive pair crosses for first, never for a minor placing", () => {
  const race = sealed(), copy = structuredClone(race);
  const point = raceTurningPoint(race);
  assert.equal(point.rank,4);
  assert.equal(point.move.runner,3);
  assert.equal(point.move.rival,5);
  assert.ok(Math.abs(point.move.left-29.51) < .01);
  assert.deepEqual(race,copy);
  assert.equal(raceTurningPoint({...race,phase:"running"}),undefined);
  let leads = 0,held = 0,notRunnerUp = 0;
  for (let i=1; i<=160; i++) {
    const r = sealed(i), [winner,second] = r.settlement.order;
    const {rank,move} = raceTurningPoint(r);
    if (!move) { held++; assert.equal(rank,1); continue; }
    leads++;
    if (move.rival !== second) notRunnerUp++;
    assert.ok(move.left <= 200);
    assert.equal(move.runner,winner);
    assert.equal(snapshotAt(r,move.event-.00001).order[0],move.rival);
    assert.equal(snapshotAt(r,move.event+.00001).order[0],winner);
  }
  assert.ok(leads && held && notRunnerUp);
});

test("only the selected market stake and paid returns form the ticket net", () => {
  const r = sealed();
  assert.deepEqual(wireReturn(r,"枚"),{label:"位置淨額",value:"+45 枚",tone:"gain"});
  r.duel = {runner:3,points:10};
  r.latePick = {runner:5,paid:25};
  r.settlement.paid += 200;
  r.tickets.push({market:"win",stake:65,paid:0});
  assert.deepEqual(wireReturn(r,"枚"),{label:"注單淨額",value:"−20 枚",tone:"loss"});
  r.tickets = [];
  assert.equal(wireReturn(r,"分").value,"+25 分");
  assert.equal(wireReturn(r,"枚").value,"+25 枚");
  delete r.latePick;
  assert.equal(wireReturn(r,"枚").value,"+10 分");
  delete r.duel;
  assert.equal(wireReturn(r,"枚"),undefined);
  assert.equal(wireReturn({...r,phase:"running"},"枚"),undefined);
});

test("a double-speed race leaves the same reading time for the photo and the result", () => {
  const r = sealed(), director = finishDirector();
  const last = Math.max(...r.plan.map(h => h.finish));
  const draw = (t,age,live=false) => director.update(live ? {...r,phase:"running"} : r,t,
    {display:true,motion:true,selected:3,canDirect:true,now:100+age});
  draw(last-.1,-.05,true);
  assert.equal(draw(last,0).photo,true);
  assert.equal(draw(last+5,2.5).photo,true);
  assert.equal(draw(last+7,3.5).recap,true);
  assert.equal(draw(last+8,5).photo,false);
  assert.equal(draw(last+8,5.8),null);
});

import test from "node:test";
import assert from "node:assert/strict";
import { cancel, newGame, start, settle, wager } from "../src/race.js";
import { duplicateIds, postReviewed, ticketGoal } from "../src/ticket-watch.js";

const ticket = (market, picks, id=market, stake=50) => ({market,picks,id,stake});
test("only unordered tickets treat swapped selections as repeats, without modifying either slip", () => {
  for (const market of ["trio","trifecta","pair","exacta","win","place"]) {
    const picks = market.startsWith("tri") ? [4,1,2] : ["win","place"].includes(market) ? [4] : [4,1];
    const a = ticket(market,picks), b = ticket(market,[...picks].reverse(),"b");
    const race = {tickets:[a]}, original = structuredClone([a,b]);
    assert.deepEqual(duplicateIds(race,b),["trifecta","exacta"].includes(market) ? [] : [market]);
    assert.deepEqual(duplicateIds(race,{...a,stake:100}),[]);
    assert.deepEqual(duplicateIds(race,{...a,market:"other"}),[]);
    assert.deepEqual([a,b],original);
  }
});
test("the save transaction rejects stale repeats, including cancellation and replacement in a peer", () => {
  const game = newGame(()=>.43), first=ticket("pair",[3,1]), second=ticket("pair",[1,3],"b");
  postReviewed(game,first,[]);
  assert.throws(()=>postReviewed(game,second,[]),/注單/);
  const review = duplicateIds(game.race,second);
  cancel(game,first.id);
  assert.throws(()=>postReviewed(game,second,review),/注單/);
  wager(game,{...first,id:"c"});
  assert.throws(()=>postReviewed(game,second,review),/注單/);
  assert.equal(game.balance,950);
  postReviewed(game,second,duplicateIds(game.race,second));
  assert.equal(game.balance,900);
  assert.equal(game.race.tickets.length,2);
});

function* orders(ids) {
  if (!ids.length) yield [];
  for (const i of ids)
    for (const rest of orders(ids.filter(j=>j!==i))) yield [i,...rest];
}
test("live target and deciding pair agree with official settlement for all 720 orders × six markets", () => {
  const seed = newGame(()=>.47);
  for (const t of [ticket("win",[3]),ticket("place",[2]),ticket("pair",[4,1]),
    ticket("exacta",[4,1]),ticket("trio",[2,4,1]),ticket("trifecta",[2,4,1])]) wager(seed,t);
  start(seed,0,()=>.36);
  let count=0;
  for (const order of orders([0,1,2,3,4,5])) {
    const game = structuredClone(seed);
    const race = game.race;
    race.plan.forEach((plan,i)=>plan.finish = 65+order.indexOf(i)*.08);
    settle(game,90000);
    assert.deepEqual(race.settlement.order,order);
    for (const t of race.tickets) {
      const {won,runner,rival,rank,cutoff} = ticketGoal({market:t.market,picks:t.picks},order);
      assert.equal(won,t.paid>0);
      assert.ok(t.picks.includes(runner) && order.includes(rival) && runner!==rival);
      assert.equal(order[rank-1],runner);
      if (!won) assert.ok(order.indexOf(rival)<cutoff);
      else assert.equal(order[cutoff],rival);
      count++;
    }
  }
  assert.equal(count,4320);
});
test("decisions distinguish an outsider, a reversed order and defending the final place", () => {
  const order=[4,0,1,3,2,5];
  for (const [t,pair] of [[ticket("place",[4]),[4,1]],[ticket("place",[2]),[2,0]],
    [ticket("pair",[0,3]),[3,4]],[ticket("trio",[0,3,5]),[5,4]],
    [ticket("trifecta",[4,1,0]),[1,0]],[ticket("exacta",[0,4]),[0,4]]]) {
    const goal=ticketGoal(t,order);
    assert.deepEqual([goal.runner,goal.rival],pair);
  }
});

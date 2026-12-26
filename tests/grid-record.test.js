import test from "node:test";
import assert from "node:assert/strict";
import { decodeTour, tourKey, tourRecord, rivals } from "../src/grid-tour.js";

function store(raw = null) {
  return {
    raw,
    getItem(key) { assert.equal(key,tourKey); return this.raw; },
    setItem(key,next) {
      assert.equal(key,tourKey);
      if (this.full) throw new Error("quota");
      this.raw = next;
    },
  };
}

test("Only completed cup matches earn progress and an undefeated crown",() => {
  const storage = store();
  const r = tourRecord(storage);
  assert.equal(storage.raw,null);
  for (const won of [true,true,true,false,true,true,true]) assert.equal(r.settle(won),"saved");
  assert.deepEqual(tourRecord(storage).current,{stage:0,defeats:0,crowns:2,perfect:1,revision:7});
});

test("A stale result, even on retry after a quota failure, can't undo a newer round",() => {
  const storage = store(), a = tourRecord(storage), b = tourRecord(storage);
  storage.full = true;
  assert.equal(a.settle(true),"memory");
  assert.equal(a.current.stage,1);
  assert.equal(a.saved,false);
  storage.full = false;
  assert.equal(b.settle(false),"saved");
  assert.equal(a.settle(true),"stale");
  assert.deepEqual(a.current,b.current);
  assert.deepEqual(tourRecord(storage).current,b.current);
  assert.equal(a.settle(true),"saved");
  assert.equal(a.current.defeats,1);
  assert.equal(b.settle(false),"stale");
  assert.equal(b.current.stage,1);
});

test("Recover a failed save without dropping a stage, and keep blocked storage playable",() => {
  const storage = store(), a = tourRecord(storage);
  storage.full = true;
  a.settle(true);
  storage.full = false;
  a.settle(true);
  assert.equal(a.saved,true);
  assert.equal(tourRecord(storage).current.stage,2);
  const blocked = tourRecord({getItem() { throw new Error("unavailable"); }});
  assert.equal(blocked.saved,false);
  assert.equal(blocked.settle(false),"memory");
  assert.equal(blocked.settle(true),"memory");
  assert.equal(blocked.current.stage,1);
  assert.equal(blocked.current.defeats,1);
});

test("Reject damaged, out-of-range and inconsistent records without writing on load",() => {
  const clean = decodeTour(null);
  for (const raw of ["bad","{}", ...[{stage:3},{crowns:-1},{defeats:1.5},{revision:"2"},{perfect:2}]
    .map(data => JSON.stringify({...clean,...data}))]) {
    const storage = store(raw);
    const r = tourRecord(storage);
    assert.deepEqual(r.current,clean);
    assert.equal(storage.raw,raw);
    assert.equal(r.settle(true),"saved");
    assert.equal(tourRecord(storage).current.stage,1);
  }
});

test("A first read failure can recover to an empty store but never replace an existing tour",() => {
  for (const exists of [false,true]) {
    const storage = store();
    if (exists) tourRecord(storage).settle(false);
    const read = storage.getItem;
    storage.getItem = () => { throw new Error("locked"); };
    const record = tourRecord(storage);
    assert.equal(record.saved,false);
    storage.getItem = read;
    assert.equal(record.settle(true),exists ? "stale" : "saved");
    assert.equal(record.current.stage,exists ? 0 : 1);
    assert.equal(record.saved,true);
  }
});

test("Eagle's opening advice matches the owner of the centre",() => {
  for (const [owner,expected] of [[0,/搶中間/],[1,/你守住/],[2,/飛鷹佔中/]]) {
    const cells = Array(9).fill(0);
    cells[4] = owner;
    assert.match(rivals[0].tactic(cells),expected);
  }
});

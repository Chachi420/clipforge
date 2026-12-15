import { test } from "node:test";
import assert from "node:assert/strict";
import { formatMoney, formatMoneyExact, formatShort } from "../lib/format.ts";

test("money shows both cents digits or none", () => {
  assert.equal(formatMoney(25.4), "$25.40");
  assert.equal(formatMoney(2.06), "$2.06");
  assert.equal(formatMoney(10), "$10");
  assert.equal(formatMoney(1250), "$1,250");
  assert.equal(formatMoney(9.999), "$10");
  assert.equal(formatMoney(0.004), "$0");
});

test("a balance always shows its cents", () => {
  assert.equal(formatMoneyExact(0), "$0.00");
  assert.equal(formatMoneyExact(10), "$10.00");
  assert.equal(formatMoneyExact(1250.4), "$1,250.40");
});

test("a count short of its target never rounds up to it", () => {
  assert.equal(formatShort(99_960), "99.9K");
  assert.equal(formatShort(999_999), "999.9K");
  assert.equal(formatShort(4_990), "4.9K");
  assert.equal(formatShort(60_800), "60.8K");
  assert.equal(formatShort(5_000), "5K");
  assert.equal(formatShort(860), "860");
});

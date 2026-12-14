import { test } from "node:test";
import assert from "node:assert/strict";
import { formatMoney, formatMoneyExact } from "../lib/format.ts";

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

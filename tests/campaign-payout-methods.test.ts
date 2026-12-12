import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  cleanPayoutMethods,
  formatPayoutMethods,
  payoutMethodColumns,
  payoutMethodsOf,
} from "../lib/campaign-payout-methods.ts";

describe("cleanPayoutMethods", () => {
  it("keeps valid methods in the canonical order and drops duplicates", () => {
    assert.deepEqual(cleanPayoutMethods(["upi", "paypal", "upi"]), ["paypal", "upi"]);
  });

  it("rejects an empty list", () => {
    assert.throws(() => cleanPayoutMethods([]), /at least one payout method/);
  });

  it("rejects a method the platform does not pay with", () => {
    assert.throws(() => cleanPayoutMethods(["paypal", "bitcoin"]), /Unknown payout method/);
  });

  it("rejects a non-array", () => {
    assert.throws(() => cleanPayoutMethods("paypal"), /at least one payout method/);
  });
});

describe("payoutMethodColumns", () => {
  it("writes the list and mirrors its first method into the old column", () => {
    assert.deepEqual(payoutMethodColumns(["usdt_eth", "upi"]), {
      payout_method: "usdt_eth",
      payout_methods: ["usdt_eth", "upi"],
    });
  });
});

describe("payoutMethodsOf", () => {
  it("reads the array column", () => {
    assert.deepEqual(payoutMethodsOf({ payout_methods: ["paypal", "upi"], payout_method: "paypal" }), ["paypal", "upi"]);
  });

  it("falls back to the single column on a row from before migration 035", () => {
    assert.deepEqual(payoutMethodsOf({ payout_method: "usdt_eth" }), ["usdt_eth"]);
    assert.deepEqual(payoutMethodsOf({ payout_methods: [], payout_method: "upi" }), ["upi"]);
  });
});

describe("formatPayoutMethods", () => {
  it("joins the labels", () => {
    assert.equal(formatPayoutMethods(["paypal", "upi"]), "PayPal, UPI");
  });
});

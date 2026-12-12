import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  cleanPayoutMethods,
  isPayoutMethod,
  formatPayoutMethods,
  payoutMethodsOf,
} from "../lib/campaign-payout-methods.ts";

describe("cleanPayoutMethods", () => {
  it("keeps valid methods in the canonical order and drops duplicates", () => {
    assert.deepEqual(cleanPayoutMethods(["usdc_eth", "upi", "usdc_eth"]), ["upi", "usdc_eth"]);
  });

  it("rejects an empty list", () => {
    assert.throws(() => cleanPayoutMethods([]), /at least one payout method/);
  });

  it("rejects PayPal, which Wondeed no longer pays with", () => {
    assert.throws(() => cleanPayoutMethods(["upi", "paypal" as any]), /Unknown payout method/);
  });

  it("rejects a non-array", () => {
    assert.throws(() => cleanPayoutMethods("upi" as any), /at least one payout method/);
  });
});

describe("isPayoutMethod", () => {
  it("accepts the methods Wondeed pays with and refuses PayPal", () => {
    assert.equal(isPayoutMethod("upi"), true);
    assert.equal(isPayoutMethod("usdc_eth"), true);
    assert.equal(isPayoutMethod("paypal"), false);
  });
});

describe("payoutMethodsOf", () => {
  it("reads the array column", () => {
    assert.deepEqual(payoutMethodsOf({ payout_methods: ["upi", "usdt_eth"], payout_method: "upi" }), ["upi", "usdt_eth"]);
  });

  it("falls back to the single column on a row from before migration 035", () => {
    assert.deepEqual(payoutMethodsOf({ payout_method: "usdt_eth" }), ["usdt_eth"]);
    assert.deepEqual(payoutMethodsOf({ payout_methods: [], payout_method: "upi" }), ["upi"]);
  });

  it("drops a stored PayPal", () => {
    assert.deepEqual(payoutMethodsOf({ payout_methods: ["paypal", "upi"], payout_method: "paypal" }), ["upi"]);
  });

  it("offers every method when a campaign only had PayPal", () => {
    assert.deepEqual(payoutMethodsOf({ payout_method: "paypal" }), ["upi", "usdt_eth", "usdc_eth"]);
  });
});

describe("formatPayoutMethods", () => {
  it("joins the labels", () => {
    assert.equal(formatPayoutMethods(["upi", "usdt_eth"]), "UPI, USDT (ETH)");
  });
});

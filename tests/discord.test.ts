/**
 * Discord bot security primitives: request signature check and the
 * short-lived user JWT the bot uses to act as a linked clipper.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign, createHmac } from "node:crypto";
import { verifyDiscordRequest } from "../lib/discord/verify.ts";
import { mintUserJwt } from "../lib/jwt.ts";

function keypair() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const raw = publicKey.export({ format: "der", type: "spki" }).subarray(12); // strip SPKI prefix
  return { pubHex: Buffer.from(raw).toString("hex"), privateKey };
}

describe("verifyDiscordRequest", () => {
  const { pubHex, privateKey } = keypair();
  const ts = "1700000000";
  const body = '{"type":1}';
  const sig = sign(null, Buffer.from(ts + body), privateKey).toString("hex");

  it("accepts a correctly signed request", () => {
    assert.equal(verifyDiscordRequest(pubHex, sig, ts, body), true);
  });
  it("rejects a tampered body", () => {
    assert.equal(verifyDiscordRequest(pubHex, sig, ts, '{"type":2}'), false);
  });
  it("rejects a tampered timestamp", () => {
    assert.equal(verifyDiscordRequest(pubHex, sig, "1700000001", body), false);
  });
  it("rejects missing or malformed headers", () => {
    assert.equal(verifyDiscordRequest(pubHex, null, ts, body), false);
    assert.equal(verifyDiscordRequest(pubHex, sig, null, body), false);
    assert.equal(verifyDiscordRequest(pubHex, "zz", ts, body), false);
    assert.equal(verifyDiscordRequest("", sig, ts, body), false);
  });
  it("rejects a signature from another key", () => {
    const other = keypair();
    const bad = sign(null, Buffer.from(ts + body), other.privateKey).toString("hex");
    assert.equal(verifyDiscordRequest(pubHex, bad, ts, body), false);
  });
});

describe("mintUserJwt", () => {
  it("signs an authenticated-role HS256 token for the user", () => {
    const secret = "test-secret";
    const jwt = mintUserJwt({ id: "u1", email: "a@b.c", app_metadata: {}, user_metadata: {} } as any, secret, 60);
    const [h, p, s] = jwt.split(".");
    const expected = createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url");
    assert.equal(s, expected);
    const payload = JSON.parse(Buffer.from(p, "base64url").toString());
    assert.equal(payload.sub, "u1");
    assert.equal(payload.role, "authenticated");
    assert.equal(payload.aud, "authenticated");
    assert.ok(payload.exp - payload.iat === 60);
  });
});

/** JSON-LD serialisation (lib/json-ld.ts): brand-written text must not break out of the <script> tag. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { serializeJsonLd } from "../lib/json-ld.ts";

describe("serializeJsonLd", () => {
  it("escapes < so a campaign name can't close the script tag", () => {
    const name = "</script><script>alert(1)</script>";
    const out = serializeJsonLd({ name });
    assert.ok(!out.includes("<"), out);
    assert.equal(JSON.parse(out).name, name, "round-trips to the original text");
  });
});

/**
 * The plain-text files for AI assistants (/pricing.md, /llms-full.txt) must
 * be linked from llms.txt, state the same numbers as the code, and convert
 * article JSX faithfully.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement as h, Fragment } from "react";
import { MIN_PAYOUT_USD, PLATFORM_TAKE_RATE } from "../lib/payout-math.ts";
import { nodeToMarkdown } from "../lib/node-to-markdown.ts";

const read = (path: string) => readFileSync(path, "utf8");

describe("llms.txt", () => {
  it("links the plain-text pricing and full docs", () => {
    const llms = read("public/llms.txt");
    assert.match(llms, /https:\/\/wondeed\.com\/pricing\.md/);
    assert.match(llms, /https:\/\/wondeed\.com\/llms-full\.txt/);
  });
});

describe("pricing.md", () => {
  const md = read("public/pricing.md");
  it("states the payout minimum from the code", () => {
    assert.match(md, new RegExp(`Payout minimum: \\$${MIN_PAYOUT_USD}\\.`));
  });
  it("states the standard fee from the code", () => {
    assert.match(md, new RegExp(`Platform fee: ${Math.round(PLATFORM_TAKE_RATE * 100)}% `));
  });
});

describe("nodeToMarkdown", () => {
  const base = "https://wondeed.com";

  it("converts headings, paragraphs, emphasis and relative links", () => {
    const body = h(
      Fragment,
      null,
      h("h2", null, "Getting paid"),
      h("p", null, "Press ", h("strong", null, "Request payout"), " — see ", h("a", { href: "/faq" }, "the FAQ"), ".")
    );
    assert.equal(
      nodeToMarkdown(body, base),
      "## Getting paid\n\nPress **Request payout** — see [the FAQ](https://wondeed.com/faq)."
    );
  });

  it("converts bullet and numbered lists", () => {
    const body = h(
      Fragment,
      null,
      h("ul", null, h("li", null, "UPI"), h("li", null, "PayPal")),
      h("ol", null, h("li", null, "Earn $10"), h("li", null, "Request"))
    );
    assert.equal(nodeToMarkdown(body, base), "- UPI\n- PayPal\n\n1. Earn $10\n1. Request");
  });

  it("converts a table with a header rule", () => {
    const body = h(
      "table",
      null,
      h("thead", null, h("tr", null, h("th", null, ""), h("th", null, "Wondeed"))),
      h("tbody", null, h("tr", null, h("td", null, "Fee"), h("td", null, "20%")))
    );
    assert.equal(nodeToMarkdown(body, base), "|  | Wondeed |\n| --- | --- |\n| Fee | 20% |");
  });

  it("collapses JSX line-wrapping whitespace", () => {
    assert.equal(nodeToMarkdown(h("p", null, "one\n          two"), base), "one two");
  });
});

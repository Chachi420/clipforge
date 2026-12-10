/**
 * Campaign resource links (lib/resource-links.ts): brands paste Drive /
 * Dropbox / YouTube links for clippers. These are rendered as hrefs, so only
 * http(s) may ever get through.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { allCampaignLinks, cleanResourceLinks, defaultLabel, parseResourceLinks } from "../lib/resource-links.ts";

describe("cleanResourceLinks (writes)", () => {
  it("keeps valid links and fills a label from the host", () => {
    assert.deepEqual(
      cleanResourceLinks([
        { label: "  Raw footage ", url: " https://drive.google.com/drive/folders/x " },
        { label: "", url: "https://www.dropbox.com/sh/y" },
      ]),
      [
        { label: "Raw footage", url: "https://drive.google.com/drive/folders/x" },
        { label: "Dropbox", url: "https://www.dropbox.com/sh/y" },
      ]
    );
  });

  it("drops fully empty rows", () => {
    assert.deepEqual(cleanResourceLinks([{ label: "", url: "" }]), []);
    assert.deepEqual(cleanResourceLinks(undefined), []);
  });

  it("rejects non-http links, missing URLs, duplicates and too many links", () => {
    assert.throws(() => cleanResourceLinks([{ label: "x", url: "javascript:alert(1)" }]), /https:\/\//);
    assert.throws(() => cleanResourceLinks([{ label: "Brand kit", url: "" }]), /needs a URL/);
    assert.throws(
      () => cleanResourceLinks([{ label: "a", url: "https://a.com" }, { label: "b", url: "https://a.com" }]),
      /twice/
    );
    const eleven = Array.from({ length: 11 }, (_, i) => ({ label: "", url: `https://e.com/${i}` }));
    assert.throws(() => cleanResourceLinks(eleven), /at most 10/);
  });
});

describe("parseResourceLinks (reads)", () => {
  it("tolerates junk from the database", () => {
    assert.deepEqual(parseResourceLinks(null), []);
    assert.deepEqual(parseResourceLinks("nope"), []);
    assert.deepEqual(
      parseResourceLinks([{ url: "javascript:x" }, { url: "https://youtu.be/a" }, 5]),
      [{ label: "YouTube", url: "https://youtu.be/a" }]
    );
  });
});

describe("allCampaignLinks", () => {
  it("puts the legacy source-material link first, without duplicating it", () => {
    const links = [{ label: "Kit", url: "https://k.com" }];
    assert.deepEqual(allCampaignLinks({ sourceMaterialUrl: "https://drive.google.com/f", resourceLinks: links }), [
      { label: "Source material", url: "https://drive.google.com/f" },
      ...links,
    ]);
    assert.deepEqual(allCampaignLinks({ sourceMaterialUrl: "https://k.com", resourceLinks: links }), links);
    assert.deepEqual(allCampaignLinks({ sourceMaterialUrl: "javascript:x" }), []);
  });

  it("labels unknown hosts by hostname", () => {
    assert.equal(defaultLabel("https://www.example.com/a"), "example.com");
  });
});

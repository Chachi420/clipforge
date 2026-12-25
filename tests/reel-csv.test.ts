import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseReelCsv, isDriveLink, MAX_REEL_ROWS } from "../lib/reel-csv.ts";

const D = (n: number) => `https://drive.google.com/file/d/id${n}/view`;

describe("parseReelCsv", () => {
  it("reads rows without a header, link first and title second", () => {
    const r = parseReelCsv(`${D(1)},First\n${D(2)}`);
    assert.deepEqual(r.rows, [{ driveUrl: D(1), title: "First" }, { driveUrl: D(2), title: null }]);
    assert.deepEqual(r.errors, []);
  });

  it("uses the header to find drive_link and title in any order", () => {
    const r = parseReelCsv(`title,drive_link\r\n"Hello, world",${D(1)}\r\n`);
    assert.deepEqual(r.rows, [{ driveUrl: D(1), title: "Hello, world" }]);
  });

  it("trims cells, skips blank lines and counts duplicates in the file", () => {
    const r = parseReelCsv(`drive_link\n  ${D(1)}  \n\n${D(1)}\n`);
    assert.equal(r.rows.length, 1);
    assert.equal(r.duplicates, 1);
  });

  it("names the row of every link that isn't Google Drive", () => {
    const r = parseReelCsv(`drive_link,title\n${D(1)}\nhttps://example.com/x\nhttp://drive.google.com/a\n,only title`);
    assert.deepEqual(r.errors, ["Row 3: not a Google Drive link", "Row 4: not a Google Drive link", "Row 5: no drive_link"]);
    assert.equal(r.rows.length, 1);
  });

  it(`stops after ${MAX_REEL_ROWS} rows and says so`, () => {
    const text = Array.from({ length: MAX_REEL_ROWS + 5 }, (_, i) => D(i)).join("\n");
    const r = parseReelCsv(text);
    assert.equal(r.rows.length, MAX_REEL_ROWS);
    assert.equal(r.errors.length, 1);
  });

  it("accepts only https drive.google.com and docs.google.com", () => {
    assert.equal(isDriveLink("https://docs.google.com/x"), true);
    assert.equal(isDriveLink("https://drive.google.com.evil.com/x"), false);
    assert.equal(isDriveLink("not a link"), false);
  });
});

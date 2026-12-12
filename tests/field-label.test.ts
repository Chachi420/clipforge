// <Field> renders a <label>. A label activates its first focusable child, so
// a <Field> whose first control is a button makes a tap on the heading press
// that button, and gives it the heading as its accessible name (#47).
// Groups of buttons belong in <FieldGroup> (fieldset + legend) instead.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : path.endsWith(".tsx") ? [path] : [];
  });
}

/** Elements that render a <button>. Add a component here when it wraps one
 *  (ContentRequirementsSection's Chip does). */
const BUTTONS = ["button", "Button", "Chip"];

/** <Field> blocks whose first focusable control is a button. */
function buttonFields(source: string): number[] {
  const lines: number[] = [];
  for (const m of source.matchAll(/<Field\b[^>]*>([\s\S]*?)<\/Field>/g)) {
    const first = m[1].match(new RegExp(`<(${[...BUTTONS, "input", "select", "textarea"].join("|")})\\b`));
    if (first && BUTTONS.includes(first[1])) {
      lines.push(source.slice(0, m.index).split("\n").length);
    }
  }
  return lines;
}

describe("<Field> never wraps a button group", () => {
  it("finds the pattern it guards against", () => {
    assert.deepEqual(buttonFields(`<Field label="x">\n<div>{a.map(() => <button />)}</div></Field>`), [1]);
    assert.deepEqual(buttonFields(`<Field label="x"><div>{a.map(() => <Chip />)}</div></Field>`), [1]);
    assert.deepEqual(buttonFields(`<Field label="x"><input /><Button>Go</Button></Field>`), []);
  });

  it("holds in app/ and components/", () => {
    const offenders = [...walk("app"), ...walk("components")].flatMap((file) =>
      buttonFields(readFileSync(file, "utf8")).map((line) => `${file}:${line}`)
    );
    assert.deepEqual(offenders, []);
  });
});

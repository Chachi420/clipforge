/**
 * Turns the plain-HTML JSX used by docs and blog articles into Markdown, so
 * /llms-full.txt is generated from the same source as the pages and can't
 * drift. Handles only the intrinsic elements those files use; anything else
 * falls back to its text. No framework imports, so tests can run it directly.
 */

type El = { type: unknown; props: { children?: unknown; href?: string } };

const isElement = (n: unknown): n is El =>
  typeof n === "object" && n !== null && "type" in n && "props" in n;

const BLOCK = new Set(["p", "div", "ul", "ol", "table", "thead", "tbody"]);

function inline(node: unknown, base: string): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node).replace(/\s+/g, " ");
  if (Array.isArray(node)) return node.map((n) => inline(n, base)).join("");
  if (!isElement(node)) return "";
  const text = inline(node.props.children, base);
  switch (node.type) {
    case "strong":
      return `**${text.trim()}**`;
    case "em":
      return `*${text.trim()}*`;
    case "code":
      return `\`${text}\``;
    case "a": {
      const href = node.props.href ?? "";
      return `[${text.trim()}](${href.startsWith("/") ? base + href : href})`;
    }
    default:
      return text;
  }
}

function block(node: unknown, base: string, list?: "ul" | "ol"): string {
  if (Array.isArray(node)) return node.map((n) => block(n, base, list)).join("");
  if (!isElement(node)) return inline(node, base);
  const kids = node.props.children;
  switch (node.type) {
    case "h2":
    case "h3":
      return `\n\n${node.type === "h2" ? "##" : "###"} ${inline(kids, base).trim()}\n\n`;
    case "p":
      return `\n\n${inline(kids, base).trim()}\n\n`;
    case "ul":
    case "ol":
      return `\n\n${block(kids, base, node.type)}\n`;
    case "li":
      return `${list === "ol" ? "1." : "-"} ${inline(kids, base).trim()}\n`;
    case "thead":
      return block(kids, base) + headerRule(kids);
    case "tr":
      return `| ${cells(kids, base).join(" | ")} |\n`;
    default:
      return BLOCK.has(node.type as string) || typeof node.type !== "string"
        ? block(kids, base, list)
        : inline(node, base);
  }
}

/** A table's header row is followed by |---| per column. */
function headerRule(theadKids: unknown): string {
  const row = (Array.isArray(theadKids) ? theadKids : [theadKids]).find(isElement);
  const n = row ? toArray(row.props.children).filter(isElement).length : 0;
  return n ? `|${" --- |".repeat(n)}\n` : "";
}

function cells(rowKids: unknown, base: string): string[] {
  return toArray(rowKids)
    .filter(isElement)
    .map((c) => inline(c.props.children, base).trim());
}

const toArray = (n: unknown): unknown[] => (Array.isArray(n) ? n.flat(Infinity) : [n]);

/** Markdown for one article body. `base` makes relative links absolute. */
export function nodeToMarkdown(node: unknown, base: string): string {
  return block(node, base).replace(/\n{3,}/g, "\n\n").trim();
}

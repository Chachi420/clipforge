/**
 * JSON for a <script type="application/ld+json"> block. `<` is escaped so
 * user-written text (e.g. a brand's campaign name containing "</script>")
 * can't close the tag and inject HTML. JSON parsers read < back as "<".
 */
export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

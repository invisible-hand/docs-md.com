/**
 * JSON-LD for a <script type="application/ld+json"> element.
 *
 * JSON.stringify leaves `<` as it is, so text written by a third party (a listing title) could
 * close the element with `</script>` and open one of its own. Written as \u003c it is the same
 * JSON to a parser and plain text to the HTML parser.
 */
export function jsonLdHtml(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

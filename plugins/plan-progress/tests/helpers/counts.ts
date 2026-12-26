/** The texts of a card with the count at a task line's right edge joined to that line: `▶ 6a` and `1/3` as `▶ 6a 1/3`. */
export function joinCounts(texts: readonly string[]): string[] {
  const joined: string[] = []
  let line = -1
  for (const text of texts) {
    if (/^\d+\/\d+$/.test(text) && line >= 0) {
      joined[line] += ` ${text}`
      // A line has one count: another stays apart, for the test to see.
      line = -1
    }
    else if (/^[▶▷] /.test(text)) line = joined.push(text) - 1
    else joined.push(text)
  }
  return joined
}

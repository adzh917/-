const tableBreakPattern = /<br\s*\/?\s*>/gi

function splitTextToken(state, token) {
  const parts = token.content.split(tableBreakPattern)
  if (parts.length === 1) return [token]

  const tokens = []
  parts.forEach((part, index) => {
    if (part) {
      const textToken = new state.Token('text', '', 0)
      textToken.content = part
      tokens.push(textToken)
    }
    if (index < parts.length - 1) {
      tokens.push(new state.Token('hardbreak', 'br', 0))
    }
  })
  return tokens
}

export function enableTableCellBreaks(markdown) {
  markdown.core.ruler.after('inline', 'table_cell_breaks', (state) => {
    let inTableCell = false

    state.tokens.forEach((token) => {
      if (token.type === 'td_open' || token.type === 'th_open') {
        inTableCell = true
        return
      }
      if (token.type === 'td_close' || token.type === 'th_close') {
        inTableCell = false
        return
      }
      if (!inTableCell || token.type !== 'inline' || !token.children) return

      token.children = token.children.flatMap((child) => (
        child.type === 'text' ? splitTextToken(state, child) : [child]
      ))
    })
  })
}

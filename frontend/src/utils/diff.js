function splitLines(value) {
  const text = String(value ?? '')
  if (!text) return []
  return text.replace(/\r\n?/g, '\n').split('\n')
}

export function diffLines(before, after) {
  const oldLines = splitLines(before)
  const newLines = splitLines(after)
  const rows = oldLines.length + 1
  const columns = newLines.length + 1

  if (oldLines.length * newLines.length > 2_500_000) {
    return [
      ...oldLines.map((text, index) => ({ type: 'remove', text, oldLine: index + 1 })),
      ...newLines.map((text, index) => ({ type: 'add', text, newLine: index + 1 }))
    ]
  }

  const table = Array.from({ length: rows }, () => new Uint32Array(columns))
  for (let i = oldLines.length - 1; i >= 0; i -= 1) {
    for (let j = newLines.length - 1; j >= 0; j -= 1) {
      table[i][j] = oldLines[i] === newLines[j]
        ? table[i + 1][j + 1] + 1
        : Math.max(table[i + 1][j], table[i][j + 1])
    }
  }

  const result = []
  let i = 0
  let j = 0
  let oldLine = 1
  let newLine = 1

  while (i < oldLines.length && j < newLines.length) {
    if (oldLines[i] === newLines[j]) {
      result.push({ type: 'context', text: oldLines[i], oldLine, newLine })
      i += 1
      j += 1
      oldLine += 1
      newLine += 1
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      result.push({ type: 'remove', text: oldLines[i], oldLine })
      i += 1
      oldLine += 1
    } else {
      result.push({ type: 'add', text: newLines[j], newLine })
      j += 1
      newLine += 1
    }
  }

  while (i < oldLines.length) {
    result.push({ type: 'remove', text: oldLines[i], oldLine })
    i += 1
    oldLine += 1
  }
  while (j < newLines.length) {
    result.push({ type: 'add', text: newLines[j], newLine })
    j += 1
    newLine += 1
  }

  return result
}

export function compactDiff(lines, context = 3) {
  const result = []
  let index = 0
  while (index < lines.length) {
    const line = lines[index]
    if (line.type !== 'context') {
      result.push(line)
      index += 1
      continue
    }

    let end = index
    while (end < lines.length && lines[end].type === 'context') end += 1
    const runLength = end - index
    if (runLength <= context * 2 + 1) {
      result.push(...lines.slice(index, end))
    } else {
      result.push(...lines.slice(index, index + context))
      result.push({ type: 'skip', count: runLength - context * 2 })
      result.push(...lines.slice(end - context, end))
    }
    index = end
  }
  return result
}

export function diffStats(before, after) {
  const lines = diffLines(before, after)
  return {
    added: lines.filter((line) => line.type === 'add').length,
    removed: lines.filter((line) => line.type === 'remove').length
  }
}

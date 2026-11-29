export function moveItem(items, index, offset) {
  const targetIndex = index + offset
  if (index < 0 || index >= items.length || targetIndex < 0 || targetIndex >= items.length) {
    return items
  }

  const reordered = [...items]
  const [item] = reordered.splice(index, 1)
  reordered.splice(targetIndex, 0, item)
  return reordered
}

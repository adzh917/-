export function generateSlug(text) {
  let slug = text
    .toLowerCase()
    .trim()
    .replace(/[\s]+/g, '-')
    .replace(/[^\w\u4e00-\u9fff-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  if (!slug) slug = `item-${Date.now()}`
  return slug
}

export function generateId() {
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function extractNumberFromContent(html) {
  const match = html.match(/([A-Z]{3}-[A-Z]{2}-\d{3,}\.\d+)/)
  return match ? match[0] : null
}

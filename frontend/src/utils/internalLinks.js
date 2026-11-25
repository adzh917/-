const INTERNAL_LINK_PROTOCOL = 'kb-page:'

export function createInternalPageHref(pageId) {
  return `${INTERNAL_LINK_PROTOCOL}${encodeURIComponent(pageId)}`
}

function pageIdFromPath(pathname) {
  const match = pathname.match(/^\/?(?:readonly\/)?content\/([^/?#]+)/)
  return match ? decodeURIComponent(match[1]) : ''
}

function pageIdFromLegacyUrl(url) {
  if (url.pathname !== '/content.html' && url.pathname !== '/readonly/content.html') return ''
  return url.searchParams.get('id') || ''
}

function pageIdFromHash(hash) {
  if (!hash) return ''
  const hashPath = hash.startsWith('#') ? hash.slice(1) : hash
  return pageIdFromPath(hashPath)
}

export function getInternalPageId(href) {
  if (!href) return ''
  if (href.startsWith(INTERNAL_LINK_PROTOCOL)) {
    return decodeURIComponent(href.slice(INTERNAL_LINK_PROTOCOL.length))
  }

  try {
    const url = new URL(href, window.location.origin)
    return pageIdFromHash(url.hash) || pageIdFromPath(url.pathname) || pageIdFromLegacyUrl(url)
  } catch {
    return ''
  }
}

export function normalizeInternalLinks(html) {
  const template = document.createElement('template')
  template.innerHTML = html
  template.content.querySelectorAll('a[href]').forEach((link) => {
    const pageId = getInternalPageId(link.getAttribute('href'))
    if (pageId) link.setAttribute('href', createInternalPageHref(pageId))
  })
  return template.innerHTML
}

export async function navigateInternalPageLink(event, router, mode) {
  const link = event.target?.closest?.('a[href]')
  if (!link) return false

  const pageId = getInternalPageId(link.getAttribute('href'))
  if (!pageId) return false

  event.preventDefault()
  const routeName = mode === 'readonly' ? 'readonly-content' : 'admin-content'
  await router.push({ name: routeName, params: { pageId } })
  return true
}

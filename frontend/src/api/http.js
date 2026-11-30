import { getCurrentMode, getRequestDataGroupId } from '../utils/dataGroups'

function withDataGroup(path, view) {
  if (!path.startsWith('/api/')) {
    return { url: path, dataGroupId: '' }
  }

  const url = new URL(path, window.location.origin)
  const explicitDataGroup = url.searchParams.get('dataGroup') || ''
  const dataGroupId = explicitDataGroup || getRequestDataGroupId()
  if (dataGroupId && !explicitDataGroup) {
    url.searchParams.set('dataGroup', dataGroupId)
  }
  const fallbackView = getCurrentMode() === 'readonly' ? 'readonly' : 'draft'
  url.searchParams.set('view', view || fallbackView)
  return {
    url: `${url.pathname}${url.search}${url.hash}`,
    dataGroupId
  }
}

function requestHeaders(scope, fetchOptions) {
  return {
    ...(fetchOptions.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(scope.dataGroupId ? { 'X-Data-Group': scope.dataGroupId } : {}),
    ...(fetchOptions.headers || {})
  }
}

function notifyVersionChange(method) {
  if (typeof window === 'undefined') return
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(String(method || 'GET').toUpperCase())) return
  window.dispatchEvent(new CustomEvent('kb-version-changed'))
}

async function request(path, options = {}) {
  const { view, ...fetchOptions } = options
  const method = String(fetchOptions.method || 'GET').toUpperCase()
  const scope = withDataGroup(path, view)
  const response = await fetch(scope.url, {
    ...fetchOptions,
    headers: requestHeaders(scope, fetchOptions)
  })

  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const error = new Error(data?.error || `请求失败 (${response.status})`)
    if (data?.code) error.code = data.code
    throw error
  }
  notifyVersionChange(method)
  return data
}

export function get(path, options = {}) {
  return request(path, { ...options, method: 'GET' })
}

export function post(path, body, options = {}) {
  return request(path, {
    ...options,
    method: 'POST',
    body: body instanceof FormData ? body : JSON.stringify(body)
  })
}

export function put(path, body, options = {}) {
  return request(path, {
    ...options,
    method: 'PUT',
    body: JSON.stringify(body)
  })
}

export function del(path, options = {}) {
  return request(path, { ...options, method: 'DELETE' })
}

export async function download(path, options = {}) {
  const { view, ...fetchOptions } = options
  const scope = withDataGroup(path, view)
  const response = await fetch(scope.url, {
    ...fetchOptions,
    headers: requestHeaders(scope, fetchOptions)
  })

  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new Error(data?.error || `请求失败 (${response.status})`)
  }

  return {
    blob: await response.blob(),
    filename: getFilename(response.headers.get('Content-Disposition'))
  }
}

function getFilename(contentDisposition) {
  if (!contentDisposition) return ''
  const encoded = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i)
  if (encoded) return decodeURIComponent(encoded[1])
  const plain = contentDisposition.match(/filename="?([^";]+)"?/i)
  return plain?.[1] || ''
}

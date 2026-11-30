import { getCurrentMode, getRequestDataGroupId } from '../utils/dataGroups'

function withDataGroup(path) {
  const dataGroupId = getRequestDataGroupId()
  if (!dataGroupId || !path.startsWith('/api/')) return path

  const url = new URL(path, window.location.origin)
  if (!url.searchParams.has('dataGroup')) url.searchParams.set('dataGroup', dataGroupId)
  if (getCurrentMode() === 'readonly') url.searchParams.set('view', 'readonly')
  return `${url.pathname}${url.search}${url.hash}`
}

async function request(path, options = {}) {
  const response = await fetch(withDataGroup(path), {
    headers: options.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
    ...options
  })

  const data = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(data?.error || `请求失败 (${response.status})`)
  }
  return data
}

export function get(path) {
  return request(path)
}

export function post(path, body) {
  return request(path, {
    method: 'POST',
    body: body instanceof FormData ? body : JSON.stringify(body)
  })
}

export function put(path, body) {
  return request(path, {
    method: 'PUT',
    body: JSON.stringify(body)
  })
}

export function del(path) {
  return request(path, { method: 'DELETE' })
}

export async function download(path, options = {}) {
  const response = await fetch(withDataGroup(path), {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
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

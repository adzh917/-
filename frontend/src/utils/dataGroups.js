export const DATA_GROUP_CHANGED_EVENT = 'knowledge-data-group-changed'

const STORAGE_KEYS = {
  admin: 'knowledge-data-group:admin',
  readonly: 'knowledge-data-group:readonly'
}

function readStorage(storage, key) {
  try {
    return storage.getItem(key) || ''
  } catch {
    return ''
  }
}

function writeStorage(storage, key, value) {
  try {
    if (value) storage.setItem(key, value)
    else storage.removeItem(key)
  } catch {
    // Storage can be unavailable in hardened/private browser modes.
  }
}

function hashDataGroupId() {
  if (typeof window === 'undefined') return ''
  const hash = String(window.location.hash || '')
  const queryIndex = hash.indexOf('?')
  if (queryIndex < 0) return ''
  try {
    return new URLSearchParams(hash.slice(queryIndex + 1)).get('dataGroup') || ''
  } catch {
    return ''
  }
}

export function getCurrentMode() {
  if (typeof window === 'undefined') return 'admin'
  return window.location.hash.startsWith('#/readonly') ? 'readonly' : 'admin'
}

export function getActiveDataGroupId(mode = getCurrentMode()) {
  if (typeof window === 'undefined') return ''
  // Prefer the route's own group. This keeps callers such as the version
  // store and export dialog aligned with the tab's visible URL.
  const routeGroup = hashDataGroupId()
  if (routeGroup) return routeGroup
  // sessionStorage is per tab. localStorage is only a seed for a new tab and
  // must never determine the scope of an already-open tab.
  return readStorage(window.sessionStorage, STORAGE_KEYS[mode])
    || readStorage(window.localStorage, STORAGE_KEYS[mode])
}

export function setActiveDataGroupId(mode, dataGroupId) {
  if (typeof window === 'undefined') return
  writeStorage(window.sessionStorage, STORAGE_KEYS[mode], dataGroupId)
  // Keep the last choice for newly opened tabs, but existing tabs already
  // have their own session value and will not be affected by this write.
  writeStorage(window.localStorage, STORAGE_KEYS[mode], dataGroupId)
}

export function activateDataGroup(mode, dataGroupId) {
  setActiveDataGroupId(mode, dataGroupId)
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(DATA_GROUP_CHANGED_EVENT, {
    detail: { mode, dataGroupId }
  }))
}

export function getRequestDataGroupId() {
  // The route query is the strongest per-tab source: it is visible in the URL
  // and cannot be changed by another tab. Home routes fall back to the tab's
  // own session value.
  return hashDataGroupId() || getActiveDataGroupId(getCurrentMode())
}

export const DATA_GROUP_CHANGED_EVENT = 'knowledge-data-group-changed'

const STORAGE_KEYS = {
  admin: 'knowledge-data-group:admin',
  readonly: 'knowledge-data-group:readonly'
}

export function getCurrentMode() {
  if (typeof window === 'undefined') return 'admin'
  return window.location.hash.startsWith('#/readonly') ? 'readonly' : 'admin'
}

export function getActiveDataGroupId(mode = getCurrentMode()) {
  if (typeof window === 'undefined') return ''
  return window.localStorage.getItem(STORAGE_KEYS[mode]) || ''
}

export function setActiveDataGroupId(mode, dataGroupId) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEYS[mode], dataGroupId)
}

export function activateDataGroup(mode, dataGroupId) {
  setActiveDataGroupId(mode, dataGroupId)
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(DATA_GROUP_CHANGED_EVENT, {
    detail: { mode, dataGroupId }
  }))
}

export function getRequestDataGroupId() {
  return getActiveDataGroupId(getCurrentMode())
}

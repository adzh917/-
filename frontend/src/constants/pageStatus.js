export const PAGE_STATUS_OPTIONS = [
  { value: 'draft', label: '未定稿' },
  { value: 'final', label: '定稿' },
  { value: 'incomplete', label: '未完成' },
  { value: 'private', label: '私密' }
]

export const PAGE_STATUS_LABELS = Object.fromEntries(PAGE_STATUS_OPTIONS.map((item) => [item.value, item.label]))

export function normalizePageStatus(status) {
  return PAGE_STATUS_LABELS[status] ? status : 'draft'
}

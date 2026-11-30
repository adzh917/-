import { get, post } from './http'

export const versionsApi = {
  getStatus: () => get('/api/versions/status'),
  getCommits: (limit = 100) => get(`/api/versions/commits?limit=${encodeURIComponent(limit)}`),
  getCommit: (commitId, against = 'parent') => get(`/api/versions/commits/${encodeURIComponent(commitId)}?against=${encodeURIComponent(against)}`),
  approve: (commitId, payload = {}) => post(`/api/versions/commits/${encodeURIComponent(commitId)}/approve`, payload),
  reject: (commitId, payload = {}) => post(`/api/versions/commits/${encodeURIComponent(commitId)}/reject`, payload),
  checkout: (commitId, payload = {}) => post(`/api/versions/commits/${encodeURIComponent(commitId)}/checkout`, payload),
  rollback: (commitId, payload = {}) => post(`/api/versions/commits/${encodeURIComponent(commitId)}/rollback`, payload),
  restorePage: (commitId, payload) => post(`/api/versions/commits/${encodeURIComponent(commitId)}/restore-page`, payload),
  discardExternal: (payload = {}) => post('/api/versions/discard-external', payload)
}

import { del, download, get, post, put } from './http'

export const knowledgeApi = {
  getDataGroups: () => get('/api/dataGroups'),
  createDataGroup: (payload) => post('/api/dataGroups', payload),
  deleteDataGroup: (dataGroupId) => del(`/api/dataGroups/${encodeURIComponent(dataGroupId)}`),

  getSiteTitle: () => get('/api/siteTitle'),
  updateSiteTitle: (title) => put('/api/siteTitle', { title }),
  getSiteAppearance: () => get('/api/siteAppearance'),
  updateSiteAppearance: (payload) => put('/api/siteAppearance', payload),
  getIntro: () => get('/api/intro'),
  updateIntro: (content) => put('/api/intro', { content }),

  getNav: () => get('/api/nav'),
  createTab: (payload) => post('/api/nav', payload),
  reorderTabs: (ids) => put('/api/nav/order', { ids }),
  renameTab: (tabId, name) => put(`/api/nav/${encodeURIComponent(tabId)}`, { name }),
  deleteTab: (tabId) => del(`/api/nav/${encodeURIComponent(tabId)}`),

  getSections: (tabId) => get(`/api/sections/${encodeURIComponent(tabId)}`),
  createSection: (tabId, payload) => post(`/api/sections/${encodeURIComponent(tabId)}`, payload),
  reorderSections: (tabId, ids) => put(`/api/sections/${encodeURIComponent(tabId)}/order`, { ids }),
  renameSection: (tabId, groupId, name) => put(`/api/sections/${encodeURIComponent(tabId)}/${encodeURIComponent(groupId)}`, { name }),
  deleteSection: (tabId, groupId) => del(`/api/sections/${encodeURIComponent(tabId)}/${encodeURIComponent(groupId)}`),

  getPages: (groupId) => get(`/api/pages/${encodeURIComponent(groupId)}`),
  createPage: (groupId, payload) => post(`/api/pages/${encodeURIComponent(groupId)}`, payload),
  reorderPages: (groupId, ids) => put(`/api/pages/${encodeURIComponent(groupId)}/order`, { ids }),
  renamePage: (groupId, pageId, title) => put(`/api/pages/${encodeURIComponent(groupId)}/${encodeURIComponent(pageId)}`, { title }),
  updatePageStatus: (groupId, pageId, status) => put(`/api/pages/${encodeURIComponent(groupId)}/${encodeURIComponent(pageId)}/status`, { status }),
  deletePage: (groupId, pageId) => del(`/api/pages/${encodeURIComponent(groupId)}/${encodeURIComponent(pageId)}`),

  getPageContent: (pageId) => get(`/api/pageContent/${encodeURIComponent(pageId)}`),
  updatePageContent: (pageId, content, options = {}) => put(`/api/pageContent/${encodeURIComponent(pageId)}`, { content, ...options }),
  getAllPages: () => get('/api/allPages'),
  getContextSnapshot: () => get('/api/contextSnapshot'),
  buildContextPack: (payload) => post('/api/contextPack', payload),
  exportContext: (payload) => download('/api/contextExport', {
    method: 'POST',
    body: JSON.stringify(payload)
  }),
  getRecycleBin: () => get('/api/recycleBin'),
  restoreRecycleItem: (itemId) => post(`/api/recycleBin/${encodeURIComponent(itemId)}/restore`, {}),
  purgeRecycleItem: (itemId) => del(`/api/recycleBin/${encodeURIComponent(itemId)}`),
  emptyRecycleBin: () => del('/api/recycleBin'),
  createShareExport: (payload = {}, dataGroupId = '') => post(`/api/shareExport${dataGroupId ? `?dataGroup=${encodeURIComponent(dataGroupId)}` : ''}`, payload),
  getNumbers: () => get('/api/numbers'),
  cleanupImages: () => post('/api/cleanup-images', {}),
  uploadImage: (file) => {
    const form = new FormData()
    form.append('image', file)
    return post('/api/upload', form)
  }
}

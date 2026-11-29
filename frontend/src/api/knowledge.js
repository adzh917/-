import { del, get, post, put } from './http'

export const knowledgeApi = {
  getDataGroups: () => get('/api/dataGroups'),
  createDataGroup: (payload) => post('/api/dataGroups', payload),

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
  deletePage: (groupId, pageId) => del(`/api/pages/${encodeURIComponent(groupId)}/${encodeURIComponent(pageId)}`),

  getPageContent: (pageId) => get(`/api/pageContent/${encodeURIComponent(pageId)}`),
  updatePageContent: (pageId, content, options = {}) => put(`/api/pageContent/${encodeURIComponent(pageId)}`, { content, ...options }),
  getAllPages: () => get('/api/allPages'),
  getNumbers: () => get('/api/numbers'),
  cleanupImages: () => post('/api/cleanup-images', {}),
  uploadImage: (file) => {
    const form = new FormData()
    form.append('image', file)
    return post('/api/upload', form)
  }
}

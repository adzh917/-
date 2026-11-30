import { defineStore } from 'pinia'
import { knowledgeApi } from '../api/knowledge'

export const useKnowledgeStore = defineStore('knowledge', {
  state: () => ({
    siteTitle: '知识库',
    nav: [],
    dataGroups: [],
    activeDataGroupId: '',
    allPages: [],
    loading: false
  }),
  getters: {
    activeGroup: (state) => state.dataGroups.find((group) => group.id === state.activeDataGroupId)
  },
  actions: {
    applyDataGroupUpdate(group) {
      const current = this.dataGroups.find((item) => item.id === group.id)
      if (current) Object.assign(current, group)
    },
    async loadDataGroups() {
      const result = await knowledgeApi.getDataGroups()
      this.dataGroups = result.groups || []
      return result
    },
    async loadShellData() {
      this.loading = true
      try {
        const [titleData, navData, pagesData] = await Promise.all([
          knowledgeApi.getSiteTitle(),
          knowledgeApi.getNav(),
          knowledgeApi.getAllPages()
        ])
        this.siteTitle = titleData.title || '知识库'
        this.nav = navData
        this.allPages = pagesData
      } finally {
        this.loading = false
      }
    },
    async refreshNav() {
      this.nav = await knowledgeApi.getNav()
    },
    async refreshSiteTitle() {
      const titleData = await knowledgeApi.getSiteTitle()
      this.siteTitle = titleData.title || '知识库'
    }
  }
})

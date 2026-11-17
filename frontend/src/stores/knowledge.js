import { defineStore } from 'pinia'
import { knowledgeApi } from '../api/knowledge'

export const useKnowledgeStore = defineStore('knowledge', {
  state: () => ({
    siteTitle: '知识库',
    nav: [],
    loading: false
  }),
  actions: {
    async loadShellData() {
      this.loading = true
      try {
        const [titleData, navData] = await Promise.all([
          knowledgeApi.getSiteTitle(),
          knowledgeApi.getNav()
        ])
        this.siteTitle = titleData.title || '知识库'
        this.nav = navData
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

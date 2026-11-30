import { defineStore } from 'pinia'
import { versionsApi } from '../api/versions'
import { getActiveDataGroupId, getCurrentMode } from '../utils/dataGroups'

let requestVersion = 0

export const useVersionStore = defineStore('versions', {
  state: () => ({
    status: null,
    loading: false,
    error: ''
  }),
  getters: {
    pendingCount: (state) => state.status?.pendingCount || 0,
    changedPages: (state) => state.status?.changedPages || [],
    draftId: (state) => state.status?.draft?.id || '',
    approvedId: (state) => state.status?.approved?.id || ''
  },
  actions: {
    isPagePending(pageId) {
      return (this.status?.changedPages || []).some((page) => page.pageId === pageId)
    },
    clear() {
      this.status = null
      this.error = ''
    },
    async loadStatus() {
      if (getCurrentMode() === 'readonly') {
        this.clear()
        return null
      }
      const dataGroupId = getActiveDataGroupId('admin')
      if (!dataGroupId) {
        this.clear()
        return null
      }
      const version = ++requestVersion
      this.loading = true
      try {
        const status = await versionsApi.getStatus()
        if (version !== requestVersion) return this.status
        this.status = status
        this.error = ''
        return status
      } catch (error) {
        if (version === requestVersion) this.error = error.message || '无法读取版本状态'
        return null
      } finally {
        if (version === requestVersion) this.loading = false
      }
    }
  }
})

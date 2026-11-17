import { defineStore } from 'pinia'

export const useSectionActionsStore = defineStore('sectionActions', {
  state: () => ({
    addGroup: null
  }),
  actions: {
    setAddGroup(handler) {
      this.addGroup = handler
    },
    clearAddGroup(handler) {
      if (this.addGroup === handler) this.addGroup = null
    }
  }
})

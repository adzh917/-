import { defineStore } from 'pinia'

let toastId = 0

export const useUiStore = defineStore('ui', {
  state: () => ({
    toasts: [],
    dialog: null,
    contextExportOpen: false,
    recycleBinOpen: false,
    shareExportOpen: false
  }),
  actions: {
    toast(message) {
      const id = ++toastId
      this.toasts.push({ id, message })
      window.setTimeout(() => {
        this.toasts = this.toasts.filter((toast) => toast.id !== id)
      }, 2200)
    },
    prompt({ title, placeholder, defaultValue = '', confirmText = '确定', allowEmpty = false }) {
      return new Promise((resolve) => {
        this.dialog = {
          type: 'prompt',
          title,
          placeholder,
          defaultValue,
          confirmText,
          allowEmpty,
          resolve
        }
      })
    },
    confirm({ title, message, confirmText = '确认删除' }) {
      return new Promise((resolve) => {
        this.dialog = {
          type: 'confirm',
          title,
          message,
          confirmText,
          resolve
        }
      })
    },
    closeDialog(value) {
      const dialog = this.dialog
      this.dialog = null
      dialog?.resolve(value)
    }
  }
})

import { defineStore } from 'pinia'
import { api } from '@/services/api'

export const useFoundationStore = defineStore('foundation', {
  state: () => ({ loading: false, health: null, error: '', checkedAt: null }),
  actions: {
    async checkConnection() {
      if (this.loading) return
      this.loading = true
      this.error = ''
      this.health = null
      try {
        const result = await api.get('health')
        this.health = result.data
      } catch (error) {
        this.error = error.message
        this.health = error.data ?? null
      } finally {
        this.loading = false
        this.checkedAt = new Date()
      }
    },
  },
})

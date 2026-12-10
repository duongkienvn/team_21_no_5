import { defineStore } from 'pinia'
import { api } from '../services/api.js'

export const useAuthStore = defineStore('auth', {
  // Memory only. Issue #3 will restore identity using the PHP session endpoint.
  state: () => ({ identity: null, company: null, loading: false, error: '', fieldErrors: {} }),
  actions: {
    async login(credentials) {
      if (this.loading) return null
      this.loading = true
      this.error = ''
      this.fieldErrors = {}
      try {
        const { data } = await api.post('login', credentials)
        this.identity = data.identity
        this.company = data.company
        return data
      } catch (error) {
        this.error = error.message
        this.fieldErrors = error.errors ?? {}
        throw error
      } finally {
        this.loading = false
      }
    },
  },
})

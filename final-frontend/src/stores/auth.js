import { defineStore } from 'pinia'
import { api, ApiError, configureApiAuth, isSessionError } from '../services/api.js'

// Per-Pinia-store request ownership. Promises and credentials never enter serializable state.
const requests = new WeakMap()
function runtime(store) {
  if (!requests.has(store)) requests.set(store, { version: 0, restore: null })
  return requests.get(store)
}

export const useAuthStore = defineStore('auth', {
  // Memory only: the HttpOnly PHP cookie remains the authentication source.
  state: () => ({
    identity: null,
    company: null,
    avatar: null,
    csrfToken: null,
    initialized: false,
    initializing: false,
    loading: false,
    error: '',
    fieldErrors: {},
    invalidationVersion: 0,
  }),
  getters: {
    authenticated: (state) => state.identity !== null,
    role: (state) => state.identity?.role ?? null,
    status() {
      return this.initializing
        ? 'initializing'
        : !this.initialized
          ? 'unknown'
          : this.authenticated
            ? 'authenticated'
            : 'unauthenticated'
    },
  },
  actions: {
    connect() {
      configureApiAuth({
        getCsrfToken: () => this.csrfToken,
        getAuthVersion: () => runtime(this).version,
        onUnauthorized: (error, context) => {
          // Login credentials errors do not revoke an existing account. Restore handles its own result.
          if (
            !['login', 'session'].includes(context.route) &&
            context.authVersion === runtime(this).version
          ) {
            this.invalidate(error.message || 'Phiên đăng nhập không còn hợp lệ.')
          }
        },
      })
    },
    applySession(data) {
      if (
        typeof data?.authenticated !== 'boolean' ||
        typeof data.csrf_token !== 'string' ||
        !/^[a-f0-9]{64}$/.test(data.csrf_token ?? '') ||
        (data.authenticated &&
          (!Number.isInteger(data.identity?.id) ||
            data.identity.id < 1 ||
            !['admin', 'hr', 'employee'].includes(data.identity.role))) ||
        (!data.authenticated && data.identity !== null)
      ) {
        throw new ApiError('Phản hồi phiên đăng nhập không hợp lệ. Hãy thử lại.', 502)
      }
      const expired = this.authenticated && !data.authenticated
      if (
        this.authenticated &&
        (expired ||
          this.csrfToken !== data.csrf_token ||
          this.role !== data.identity.role ||
          this.identity.id !== data.identity.id)
      ) {
        runtime(this).version++
      }
      this.identity = data.authenticated ? data.identity : null
      this.company = data.authenticated ? data.company : null
      this.avatar = data.authenticated ? (data.avatar ?? data.identity.avatar ?? null) : null
      this.csrfToken = data.csrf_token
      this.initialized = true
      this.error = ''
      if (expired) {
        this.error = 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.'
        this.invalidationVersion++
      }
    },
    invalidate(message = '') {
      const state = runtime(this)
      state.version++
      state.restore = null
      // Remove authority first: synchronous profile watchers must not start a GET with a cleared nonce.
      this.identity = null
      this.company = this.avatar = this.csrfToken = null
      this.initialized = true
      this.initializing = false
      this.fieldErrors = {}
      this.error = message
      if (message) this.invalidationVersion++
    },
    applyProfileSession(data) {
      // Supersede older bootstrap responses after accepting a canonical profile response.
      const state = runtime(this)
      state.version++
      state.restore = null
      this.initializing = false
      this.applySession(data)
    },
    async initialize({ force = false } = {}) {
      const state = runtime(this)
      if (state.restore) return state.restore
      if (this.initialized && !force) return
      const version = state.version
      this.initializing = true
      this.error = ''
      const promise = api
        .get('session')
        .then(({ data }) => {
          if (state.version === version) this.applySession(data)
          return data
        })
        .catch((error) => {
          if (state.version !== version) return null
          if (isSessionError(error)) {
            this.invalidate(error.message)
            return null
          }
          // Network/DB errors leave the last known identity intact and permit a retry.
          this.initialized = false
          this.error = error.message
          throw error
        })
        .finally(() => {
          if (state.restore === promise) {
            state.restore = null
            this.initializing = false
          }
        })
      state.restore = promise
      return promise
    },
    async ensureCsrf() {
      await this.initialize()
      if (!this.csrfToken) await this.initialize({ force: true })
    },
    mutationError(error) {
      this.error = error.message
      this.fieldErrors = error.errors ?? {}
      if (this.authenticated) this.initialized = false
      if (error.errors?.auth === 'csrf') {
        this.csrfToken = null
        this.initialized = false
      }
    },
    async login(credentials) {
      if (this.loading) return null
      this.loading = true
      this.error = ''
      this.fieldErrors = {}
      try {
        await this.ensureCsrf()
        const state = runtime(this)
        const version = ++state.version
        const { data } = await api.post('login', credentials)
        if (state.version !== version) return null
        this.applySession(data)
        return data
      } catch (error) {
        this.mutationError(error)
        throw error
      } finally {
        this.loading = false
      }
    },
    async logout() {
      if (this.loading) return false
      const state = runtime(this)
      state.version++
      state.restore = null
      this.initializing = false
      this.loading = true
      this.error = ''
      try {
        if (!this.csrfToken) await this.ensureCsrf()
        await api.post('logout', {})
        this.invalidate()
        return true
      } catch (error) {
        if (isSessionError(error)) {
          this.invalidate()
          return true
        }
        this.mutationError(error)
        throw error
      } finally {
        this.loading = false
      }
    },
  },
})

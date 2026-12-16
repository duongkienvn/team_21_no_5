import { homeForRole } from '../navigation/workspace.js'

export function safeAuthRedirect(value, fallback = '/login') {
  return typeof value === 'string' &&
    /^\/(?!\/)/.test(value) &&
    !value.includes('\\') &&
    [...value].every((char) => char.charCodeAt(0) > 31) &&
    !value.startsWith('/auth/unavailable')
    ? value
    : fallback
}

export function createAuthGuard(auth) {
  return async (to) => {
    if (!to.meta.requiresAuth && !to.meta.roles && !to.meta.entry && !to.meta.guestOnly) return true
    try {
      await auth.initialize()
    } catch {
      return { name: 'auth-unavailable', query: { redirect: to.fullPath } }
    }
    const home = homeForRole(auth.role)
    if (to.meta.entry) return auth.authenticated && home ? home : { name: 'login' }
    if (to.meta.guestOnly) {
      // Preserve No1's forbidden -> login notice instead of creating a guest/Home redirect loop.
      const forbiddenLoginNotice = to.name === 'login' && to.query.reason === 'forbidden'
      return auth.authenticated && home && !forbiddenLoginNotice ? home : true
    }
    if (!auth.authenticated || !home) return { name: 'login', query: { redirect: to.fullPath } }
    const roles = to.meta.roles
    if (
      (roles && (!Array.isArray(roles) || !roles.includes(auth.role))) ||
      (to.meta.roleParam && to.params[to.meta.roleParam] !== auth.role)
    ) {
      return { name: 'login', query: { reason: 'forbidden' } }
    }
    return true
  }
}

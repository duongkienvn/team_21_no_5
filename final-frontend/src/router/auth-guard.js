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
    if (!to.meta.requiresAuth && !to.meta.roles) return true
    try {
      await auth.initialize()
    } catch {
      return { name: 'auth-unavailable', query: { redirect: to.fullPath } }
    }
    if (!auth.authenticated) return { name: 'login', query: { redirect: to.fullPath } }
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

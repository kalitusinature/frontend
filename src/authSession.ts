const TOKEN_KEY = 'kalitusi-admin-token'
const USER_KEY = 'kalitusi-admin-user'
const TOKEN_EXPIRY_KEY = 'kalitusi-admin-token-expires-at'
const SESSION_DURATION_MS = 90 * 24 * 60 * 60 * 1000

export interface StoredStaffSession {
  token: string
  username: string
}

export function readStoredStaffSession(): StoredStaffSession {
  let token = window.localStorage.getItem(TOKEN_KEY) ?? ''
  let username = window.localStorage.getItem(USER_KEY) ?? ''
  const expiresAt = Number(window.localStorage.getItem(TOKEN_EXPIRY_KEY))

  if (!token) {
    token = window.sessionStorage.getItem(TOKEN_KEY) ?? ''
    username = window.sessionStorage.getItem(USER_KEY) ?? ''
    if (token) {
      saveStaffSession(token, username)
    }
    window.sessionStorage.removeItem(TOKEN_KEY)
    window.sessionStorage.removeItem(USER_KEY)
  } else if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    clearStoredStaffSession()
    return { token: '', username: '' }
  }

  return { token, username }
}

export function saveStaffSession(token: string, username: string): void {
  window.localStorage.setItem(TOKEN_KEY, token)
  window.localStorage.setItem(USER_KEY, username)
  window.localStorage.setItem(
    TOKEN_EXPIRY_KEY,
    String(Date.now() + SESSION_DURATION_MS),
  )
  window.sessionStorage.removeItem(TOKEN_KEY)
  window.sessionStorage.removeItem(USER_KEY)
}

export function updateStoredStaffToken(token: string): void {
  window.localStorage.setItem(TOKEN_KEY, token)
  window.localStorage.setItem(
    TOKEN_EXPIRY_KEY,
    String(Date.now() + SESSION_DURATION_MS),
  )
  window.sessionStorage.removeItem(TOKEN_KEY)
}

export function clearStoredStaffSession(): void {
  window.localStorage.removeItem(TOKEN_KEY)
  window.localStorage.removeItem(USER_KEY)
  window.localStorage.removeItem(TOKEN_EXPIRY_KEY)
  window.sessionStorage.removeItem(TOKEN_KEY)
  window.sessionStorage.removeItem(USER_KEY)
}

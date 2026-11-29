const GOOGLE_SIGN_IN_TIMEOUT_MS = 90_000

export function hasGoogleProvider(user) {
  return Boolean(user?.providerData?.some(provider => provider.providerId === 'google.com'))
}

function authError(code) {
  return Object.assign(new Error(code), { code: `auth/${code}` })
}

export function startGooglePopup(session, link, timeoutMs = GOOGLE_SIGN_IN_TIMEOUT_MS) {
  const previous = session.user()
  let accept, reject
  const confirmed = new Promise((resolve, fail) => { accept = resolve; reject = fail })
  const confirm = (user = session.user()) => {
    if (!hasGoogleProvider(user)) return false
    if (link ? user.uid !== previous?.uid : user === previous) return false
    accept(user)
    return true
  }

  // Open while the click is active. The Auth observer can finish the attempt
  // if a browser confirms sign-in without settling the popup response.
  const popup = link ? session.linkGoogle() : session.signIn()
  const timer = setTimeout(() => {
    if (!confirm()) reject(authError('sign-in-timeout'))
  }, timeoutMs)
  const resume = () => { if (document.visibilityState !== 'hidden') confirm() }
  window.addEventListener('focus', resume)
  document.addEventListener('visibilitychange', resume)

  const result = Promise.race([popup.then(({ user }) => user), confirmed]).finally(() => {
    clearTimeout(timer)
    window.removeEventListener('focus', resume)
    document.removeEventListener('visibilitychange', resume)
  })
  return { result, confirm, stop: () => reject(authError('sign-in-stopped')) }
}

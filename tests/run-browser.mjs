import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

async function firebaseFixture() {
  const projectId = 'demo-money-sync'
  const emulator = { host: '127.0.0.1', authPort: 9099, firestorePort: 8080 }
  const origin = `http://${emulator.host}:${emulator.authPort}`
  const owner = { email: `money-${crypto.randomUUID()}@example.com` }
  const stranger = { email: `stranger-${crypto.randomUUID()}@example.com` }
  for (const user of [owner, stranger]) {
    user.googleToken = JSON.stringify({ sub: crypto.randomUUID(), email: user.email, email_verified: true, iss: 'https://accounts.google.com' })
    const postBody = new URLSearchParams({ providerId: 'google.com', id_token: user.googleToken }).toString()
    const response = await fetch(`${origin}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=emulator`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ postBody, requestUri: 'http://127.0.0.1:5298', returnSecureToken: true }),
    })
    if (!response.ok) throw new Error(`Could not create a fixture in the Auth emulator (${response.status}).`)
    user.uid = (await response.json()).localId
  }
  const rules = (await readFile('firestore.rules', 'utf8')).replace('OWNER_UID', owner.uid)
  const response = await fetch(`http://${emulator.host}:${emulator.firestorePort}/emulator/v1/projects/${projectId}:securityRules`, {
    method: 'PUT', body: JSON.stringify({ rules: { files: [{ content: rules }] } }),
  })
  if (!response.ok) throw new Error(`Could not load the Firestore rules in the emulator: ${await response.text()}`)
  return { emulator, owner, stranger, config: { projectId, apiKey: 'money-test-key', authDomain: `${projectId}.firebaseapp.com`, appId: '1:123456:web:abc123' } }
}

// Uses a fresh Chrome profile and an isolated Vite origin; never opens user data.
const profile = await mkdtemp(join(tmpdir(), 'money-tests-'))
const candidates = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'].filter(Boolean)
let chromePath
for (const candidate of candidates) {
  try { await access(candidate); chromePath = candidate; break } catch { /* try next installed browser */ }
}
if (!chromePath) throw new Error('No Chromium browser found. Set CHROME_PATH to the browser executable.')
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5298', '--strictPort'], { stdio: 'pipe' })
const serverReady = new Promise((resolve, reject) => {
  let output = ''
  server.stdout.on('data', chunk => { output += chunk; if (output.includes('http://127.0.0.1:5298/')) resolve() })
  server.stderr.on('data', chunk => { output += chunk })
  server.on('error', reject)
  server.on('exit', code => { if (code) reject(new Error(output || `Vite exited with ${code}`)) })
})
let chrome
let socket
const pending = new Map()
let sequence = 0
async function waitFor(read) {
  let lastError
  for (let i = 0; i < 100; i++) {
    try { return await read() } catch (error) { lastError = error; await delay(100) }
  }
  throw new Error(`Timed out waiting for browser or server: ${lastError?.message || 'No result'}`)
}
function send(method, params = {}) {
  const id = ++sequence
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timed out: ${method}`)) }, 60000)
    pending.set(id, { resolve: result => { clearTimeout(timer); resolve(result) }, reject })
    socket.send(JSON.stringify({ id, method, params }))
  })
}

async function evaluatePopup(target, expression) {
  const popup = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    popup.addEventListener('open', resolve, { once: true })
    popup.addEventListener('error', reject, { once: true })
  })
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The Google emulator popup did not respond.')), 5000)
      popup.addEventListener('message', event => {
        const reply = JSON.parse(event.data)
        if (reply.id !== 1) return
        clearTimeout(timer)
        if (reply.error || reply.result.exceptionDetails) reject(new Error(reply.error?.message || reply.result.exceptionDetails.text))
        else resolve(reply.result.result.value)
      })
      popup.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, userGesture: true } }))
    })
  } finally { popup.close() }
}

async function verifyGooglePopup(port, fixture) {
  const setup = await send('Runtime.evaluate', { expression: `import('/tests/firebase-sync.js').then(module => module.mountGoogleSettings(${JSON.stringify(fixture)}))`, awaitPromise: true, returnByValue: true })
  if (setup.exceptionDetails) throw new Error(setup.exceptionDetails.exception?.description || setup.exceptionDetails.text)
  const click = name => send('Runtime.evaluate', { expression: `window.moneyGoogleSettings.click(${JSON.stringify(name)})`, userGesture: true })
  const waitForText = text => waitFor(async () => {
    const result = await send('Runtime.evaluate', { expression: `({ shown: document.body.textContent.includes(${JSON.stringify(text)}), alert: document.querySelector('[role=alert]')?.textContent })`, returnByValue: true })
    if (!result.result.value?.shown) throw new Error(`Missing Google settings text: ${text}. ${result.result.value?.alert || ''}`)
  })
  const findPopup = (exclude = '') => waitFor(async () => {
    const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
    const popup = pages.find(page => page.id !== exclude && page.url.startsWith(`http://${fixture.emulator.host}:${fixture.emulator.authPort}/emulator/auth/handler`))
    if (!popup) throw new Error('Google popup missing.')
    return popup
  })
  try {
    await click('Sign in with Google')
    await waitForText('Waiting for Google.')
    const stopped = await findPopup()
    await click('Stop waiting')
    await waitForText('Stopped waiting for Google.')
    await click('Sign in with Google')
    const retried = await findPopup(stopped.id)
    await waitFor(async () => {
      const selected = await evaluatePopup(retried, `(() => {
        if (document.readyState !== 'complete' || typeof finishWithUser !== 'function') return false;
        const account = [...document.querySelectorAll('.js-reuse-account')].find(item => item.textContent.includes(${JSON.stringify(fixture.owner.email)}));
        account?.click(); return Boolean(account);
      })()`)
      if (!selected) throw new Error('Google emulator account missing.')
    })
    await waitForText(fixture.owner.email)
    console.log('PASS Google popup opens from Settings, can stop waiting, and signs in after retry')
  } finally {
    await send('Runtime.evaluate', { expression: 'window.moneyGoogleSettings.finish()', awaitPromise: true })
  }
}
try {
  await serverReady
  await waitFor(async () => { const r = await fetch('http://127.0.0.1:5298/tests/data-flows.html'); if (!r.ok) throw Error(); return r })
  chrome = spawn(chromePath, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'http://127.0.0.1:5298/tests/data-flows.html'], { stdio: 'ignore' })
  const port = await waitFor(async () => Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]))
  const tabs = await waitFor(async () => { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (!pages.find(p => p.type === 'page')) throw Error(); return pages })
  socket = new WebSocket(tabs.find(p => p.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data)
    if (message.method === 'Runtime.bindingCalled' && message.params.name === '__moneyKeyboard') {
      const request = JSON.parse(message.params.payload)
      const code = { Tab: 9, Enter: 13, Escape: 27, ' ': 32, Home: 36, End: 35, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39 }[request.key]
      const params = { key: request.key, code: request.key === ' ' ? 'Space' : request.key, windowsVirtualKeyCode: code, modifiers: request.shift ? 8 : 0 }
      ;(async () => {
        await send('Input.dispatchKeyEvent', { ...params, type: 'keyDown', text: request.key === 'Enter' ? '\r' : request.key === ' ' ? ' ' : undefined })
        await send('Input.dispatchKeyEvent', { ...params, type: 'keyUp' })
        await send('Runtime.evaluate', { expression: `window.__moneyResolveKey(${request.id})` })
      })().catch(error => {
        for (const entry of pending.values()) entry.reject(error)
        pending.clear()
      })
      return
    }
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id)
    if (message.error) entry.reject(new Error(message.error.message))
    else entry.resolve(message.result)
  })
  await waitFor(async () => {
    const state = await send('Runtime.evaluate', { expression: "document.readyState === 'complete' && location.pathname === '/tests/data-flows.html'", returnByValue: true })
    if (!state.result?.value) throw new Error('Page still loading')
    return true
  })
  await send('Runtime.addBinding', { name: '__moneyKeyboard' })
  await send('Runtime.evaluate', { expression: `(() => {
    let sequence = 0;
    const keys = new Map();
    window.moneyPressKey = (key, shift = false) => new Promise(resolve => {
      const id = ++sequence; keys.set(id, resolve); window.__moneyKeyboard(JSON.stringify({ id, key, shift }));
    });
    window.__moneyResolveKey = id => { keys.get(id)?.(); keys.delete(id); };
  })()` })
  const result = await send('Runtime.evaluate', { expression: "import('/tests/data-flows.js').then(module => module.runDataTests())", awaitPromise: true, returnByValue: true })
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
  for (const name of result.result.value) console.log(`PASS ${name}`)
  if (process.env.MONEY_FIREBASE_EMULATOR_TEST === '1') {
    const fixture = await firebaseFixture()
    await verifyGooglePopup(port, fixture)
    const firebase = await send('Runtime.evaluate', { expression: `import('/tests/firebase-sync.js').then(module => module.runFirebaseTests(${JSON.stringify(fixture)}))`, awaitPromise: true, returnByValue: true })
    if (firebase.exceptionDetails) throw new Error(firebase.exceptionDetails.exception?.description || firebase.exceptionDetails.text)
    for (const name of firebase.result.value) console.log(`PASS ${name}`)
  }
} finally {
  socket?.close()
  chrome?.kill()
  server.kill()
  await delay(500)
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

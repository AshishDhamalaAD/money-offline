import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { createApp, nextTick } from 'vue'
import { getApps, initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential } from 'firebase/auth'
import { connectFirestoreEmulator, doc, deleteDoc, getDocFromServer, getFirestore, serverTimestamp, updateDoc } from 'firebase/firestore'
import { db } from '@/db/dexie'
import { openFirebase } from '@/db/firebase/cloud'
import { startGooglePopup } from '@/db/firebase/google'
import { addRow, readBinding, runLocalRecovery, updateRow } from '@/db/firebase/local'
import { migrateLedger } from '@/db/firebase/migration'
import { recordKey } from '@/db/firebase/records'
import { syncOutbox } from '@/db/firebase/sync'
import { SYNC_TABLES } from '@/db/sync/protocol'
import { restoreTrashedTransactions, trashTransactions } from '@/services/trash'
import { useBookStore } from '@/store/bookStore'
import { useLoanStore } from '/src/store/loanStore.js'
import { useShareTradeStore } from '/src/store/shareTradeStore.js'
import { sheetTerm } from './share-loan.js'
import { useBudgetStore } from '@/store/budgetStore'
import { useFirebaseStore } from '@/store/firebaseStore'
import { useProductStore } from '@/store/productStore'
import { useTransactionStore } from '@/store/transactionStore'
import { attachmentUrl } from '@/utils/imageUtils'
import FirebaseSync from '@/pages/settings/FirebaseSync.vue'

function check(value, message) {
  if (!value) throw new Error(message)
}

async function rejects(action, message) {
  try { await action() } catch (error) {
    if (`${error.code || ''} ${error.message}`.includes(message)) return
    throw error
  }
  throw new Error(`Expected an error containing ${message}`)
}

async function waitFor(read) {
  for (let i = 0; i < 80; i++) {
    const value = await read()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error('Timed out waiting for Firebase replication.')
}

function googleSignIn(auth, user) {
  return signInWithCredential(auth, GoogleAuthProvider.credential(user.googleToken))
}

function moneyAuth(projectId) {
  return getAuth(getApps().find(app => app.name.startsWith('money:') && app.options.projectId === projectId))
}

export async function mountGoogleSettings(fixture) {
  await db.delete()
  await db.open()
  const pinia = createPinia()
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp(FirebaseSync, { loginOnly: true }).use(pinia)
  const firebase = useFirebaseStore(pinia)
  const session = await openFirebase(fixture.config, fixture.emulator)
  await session.signOut()
  await firebase.start()
  await firebase.saveConfig(fixture.config)
  app.mount(host)
  await nextTick()
  window.moneyGoogleSettings = {
    click(name) {
      const button = [...host.querySelectorAll('button')].find(item => item.textContent.trim() === name)
      if (!button || button.disabled) throw new Error(`Could not click ${name}`)
      button.click()
    },
    async finish() {
      await firebase.signOut()
      app.unmount()
      firebase.stop()
      disposePinia(pinia)
      host.remove()
      delete window.moneyGoogleSettings
    },
  }
}

async function device(fixture) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const firebase = useFirebaseStore(pinia)
  const session = await openFirebase(fixture.config, fixture.emulator)
  await firebase.start()
  await firebase.saveConfig(fixture.config)
  await googleSignIn(moneyAuth(fixture.config.projectId), fixture.owner)
  await waitFor(() => firebase.identity?.uid === fixture.owner.uid)
  return {
    firebase, pinia, cloud: session.ledger(fixture.owner.uid),
    async drain() { return syncOutbox(this.cloud, await readBinding()) },
    close() { firebase.stop(); disposePinia(pinia) },
  }
}

function setOffline(offline) {
  if (offline) Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
  else Reflect.deleteProperty(navigator, 'onLine')
}

async function browserPeer(fixture) {
  const iframe = document.createElement('iframe')
  const origin = `http://localhost:${location.port}`
  iframe.hidden = true
  iframe.src = `${origin}/tests/data-flows.html?firebase-peer`
  const { port1, port2 } = new MessageChannel()
  const pending = new Map()
  let id = 0
  port1.onmessage = ({ data }) => {
    const request = pending.get(data.id)
    if (!request) return
    pending.delete(data.id)
    if (data.error) request.reject(new Error(data.error))
    else request.resolve(data.result)
  }
  const request = (action, ...args) => new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject })
    port1.postMessage({ id, action, args })
  })
  const ready = new Promise(resolve => {
    const receive = event => {
      if (event.origin !== origin || event.source !== iframe.contentWindow || event.data !== 'money-firebase-peer-ready') return
      window.removeEventListener('message', receive)
      iframe.contentWindow.postMessage('money-firebase-peer', origin, [port2])
      resolve()
    }
    window.addEventListener('message', receive)
  })
  document.body.append(iframe)
  await ready
  await request('start', fixture)
  return { request, close() { port1.close(); iframe.remove() } }
}

export function installFirebasePeer() {
  const origin = `http://127.0.0.1:${location.port}`
  let connected
  const actions = {
    async start(fixture) { await db.delete(); await db.open(); connected = await device(fixture) },
    join: () => connected.firebase.setupLedger('join'),
    offline: setOffline,
    seed: () => db.books.put({ id: 99, name: 'Unrelated local ledger' }),
    clear: () => db.books.delete(99),
    get: (table, id) => db[table].get(id),
    add: addRow,
    update: updateRow,
    drain: async () => connected.drain(),
    binding: readBinding,
    photo: attachmentUrl,
    budget: (...args) => useBudgetStore(connected.pinia).addBudget(...args),
    occurrence: (row, occurrence) => useTransactionStore(connected.pinia).createTransaction(row, occurrence),
  }
  window.addEventListener('message', event => {
    if (event.origin !== origin || event.data !== 'money-firebase-peer' || !event.ports[0]) return
    const port = event.ports[0]
    port.onmessage = async ({ data }) => {
      try { port.postMessage({ id: data.id, result: await actions[data.action](...data.args) }) }
      catch (error) { port.postMessage({ id: data.id, error: error.message }) }
    }
  })
  parent.postMessage('money-firebase-peer-ready', origin)
}

async function verifyRules(fixture) {
  const app = initializeApp(fixture.config, 'money-rules-test')
  const auth = getAuth(app)
  connectAuthEmulator(auth, `http://${fixture.emulator.host}:${fixture.emulator.authPort}`, { disableWarnings: true })
  const firestore = getFirestore(app)
  connectFirestoreEmulator(firestore, fixture.emulator.host, fixture.emulator.firestorePort)
  const ledger = doc(firestore, 'users', fixture.owner.uid, 'sync', 'ledger')
  await rejects(() => getDocFromServer(ledger), 'permission-denied')
  await googleSignIn(auth, fixture.stranger)
  await rejects(() => getDocFromServer(ledger), 'permission-denied')
  await rejects(() => getDocFromServer(doc(firestore, 'users', fixture.stranger.uid, 'sync', 'ledger')), 'permission-denied')
  await googleSignIn(auth, fixture.owner)
  check((await getDocFromServer(ledger)).data().status === 'ready', 'Owner could not read the ledger.')
  const book = doc(firestore, 'users', fixture.owner.uid, 'records', 'books~1')
  await rejects(() => updateDoc(book, { updatedAt: serverTimestamp(), revision: 25 }), 'permission-denied')
  await rejects(() => deleteDoc(book), 'permission-denied')
}

async function seedLedger() {
  const fixture = {
    books: [{ id: 1, name: 'Household' }],
    categories: [{ id: 2, book_id: 1, name: 'Shopping' }, { id: 11, book_id: 1, name: 'Bills' }],
    contacts: [{ id: 3, name: 'Shop', phone: '0123456' }],
    payment_modes: [{ id: 4, book_id: 1, name: 'Cash' }],
    products: [{ id: 5, book_id: 1, category_id: 2, name: 'Paper', rate: 3 }],
    product_rates: [{ id: 6, product_id: 5, rate: 3 }],
    transactions: [{ id: 7, book_id: 1, category_ids: [2], contact_id: 3, payment_mode_id: 4, description: 'Receipt',
      amount: 6, date: '2026-11-01 10:15:00', products: [{ product_id: 5, quantity: 2, rate: 3, amount: 6 }], attachments: ['local:fixture'] }],
    recurring_transactions: [{ id: 8, book_id: 1, active: 1, frequency: 'monthly', next_due_date: '2026-12-01', amount: 10 }],
    budgets: [{ id: 9, book_id: 1, category_id: 2, amount: 40 }],
  }
  for (const table of SYNC_TABLES) await db[table].bulkAdd(fixture[table].map(row => ({ ...row, sync_status: 'synced' })))
  await db.settings.put({ key: 'apiEndpoint', value: 'https://receipts.example' })
  await db.upload_queue.add({ ref: 'local:fixture', status: 'done', url: 'receipts/paper.jpg', resolved_at: Date.now() })
  return fixture
}

export async function runFirebaseTests(fixture) {
  await db.delete()
  await db.open()
  const legacy = await seedLedger()
  const primary = await device(fixture)
  const { firebase, cloud, pinia } = primary
  const passed = []
  let peer
  try {
    const neverSettles = () => new Promise(() => {})
    let popupUser = null
    const testSession = { user: () => popupUser, signIn: neverSettles, linkGoogle: neverSettles }
    const stalled = startGooglePopup(testSession, false, 100)
    popupUser = { uid: 'google', providerData: [{ providerId: 'google.com' }] }
    stalled.confirm()
    check(await stalled.result === popupUser, 'Confirmed Google auth did not unblock a stalled popup.')
    popupUser = { uid: 'existing-owner', providerData: [{ providerId: 'password' }] }
    const link = startGooglePopup(testSession, true, 100)
    check(!link.confirm(), 'The existing session ended account linking before Google was attached.')
    popupUser.providerData.push({ providerId: 'google.com' })
    link.confirm()
    check((await link.result).uid === 'existing-owner', 'Linking lost the existing account UID.')
    const expired = startGooglePopup(testSession, false, 0)
    await rejects(() => expired.result, 'auth/sign-in-timeout')
    passed.push('Google popup recovery handles confirmed sessions, account linking and timeouts')
    const preview = await firebase.preview(false)
    check(Object.keys(preview.counts).length === 9 && preview.waiting[0] === 'transactions~7', 'Preview lost legacy data or the queued photo.')
    const interrupt = { ...cloud, async copyBatch(...args) { await cloud.copyBatch(...args); throw new Error('Simulated lost response after import batch') } }
    await rejects(() => migrateLedger(interrupt, firebase.identity, () => {}), 'Simulated lost response')
    check((await cloud.readState()).status === 'importing' && (await cloud.readAll()).length === 8, 'Checkpoint was not retained.')
    await rejects(() => updateRow('books', 1, { name: 'Unexpected edit' }), 'Resume or pause')
    peer = await browserPeer(fixture)
    await rejects(() => peer.request('join'), 'Finish migrating')
    const beforeActivation = { ...cloud, async registerDevice() { throw new Error('Simulated interruption before local activation') } }
    await rejects(() => migrateLedger(beforeActivation, firebase.identity, () => {}), 'Simulated interruption before local activation')
    check((await cloud.readState()).status === 'ready' && !(await readBinding()), 'Cloud verification unexpectedly activated the local ledger.')
    check((await firebase.setupLedger('migrate')).total === 10, 'Resuming activation lost the verified migration count.')
    const remote = await cloud.readAll()
    check(remote.length === 10 && SYNC_TABLES.every(table => remote.filter(record => record.table === table).length === legacy[table].length), 'Migration did not preserve every table.')
    const migrated = remote.find(record => record.key === 'transactions~7').payload
    check(migrated.products[0].product_id === 5 && migrated.attachments[0] === 'https://receipts.example/storage/receipts/paper.jpg', 'Migration changed relations or lost the photo URL.')
    passed.push('resumable verified migration keeps all nine tables and normalizes legacy photo links')

    await peer.request('seed')
    await rejects(() => peer.request('join'), 'already has data')
    check((await peer.request('get', 'books', 99)).name === 'Unrelated local ledger', 'Joining altered an existing local ledger.')
    await peer.request('clear')
    await peer.request('join')
    check((await readBinding()).endId <= (await peer.request('binding')).nextId, 'Devices received overlapping offline IDs.')
    const downloaded = await peer.request('get', 'transactions', 7)
    check(await peer.request('photo', downloaded.attachments[0]) === migrated.attachments[0], 'Receipt URL failed in browser with no legacy host configuration.')
    setOffline(true)
    await peer.request('offline', true)

    const waiting = await addRow('transactions', { book_id: 1, amount: 2, attachments: ['local:blocked'], sync_status: 'pending' })
    const contact = await addRow('contacts', { name: 'Added offline', sync_status: 'pending' })
    await rejects(() => runLocalRecovery('reset', () => {}), 'sync pending records')
    await rejects(() => runLocalRecovery('import', () => {}), 'unconnected Money browser profile')
    await primary.drain()
    check(await db.firebase_outbox.count() === 1 && !(await cloud.readRecords([recordKey('transactions', waiting)]))[0], 'A blocked photo leaked or stopped an unrelated edit.')
    await waitFor(async () => (await peer.request('get', 'contacts', contact))?.name === 'Added offline')
    await trashTransactions([waiting])
    await restoreTrashedTransactions([waiting])
    check(await db.transactions.get(waiting), 'Undo of an unsent deletion changed its ID.')
    passed.push('independent local ledgers receive live changes and a blocked photo does not stop unrelated data')

    let release
    let committed
    const sent = new Promise(resolve => { committed = resolve })
    const hold = new Promise(resolve => { release = resolve })
    await updateRow('contacts', contact, { name: 'First in-flight edit' })
    const delayed = { ...cloud, async push(operation) {
      const answer = await cloud.push(operation)
      committed()
      await hold
      return answer
    } }
    const processing = syncOutbox(delayed, await readBinding())
    await Promise.race([sent, processing])
    await updateRow('contacts', contact, { name: 'Newer queued edit' })
    release()
    await processing
    check((await db.contacts.get(contact)).name === 'Newer queued edit', 'Acknowledgement overwrote a newer local edit.')
    check(await db.firebase_outbox.where('keys').equals(recordKey('contacts', contact)).count() === 1, 'Acknowledgement cleared the newer outbox record.')

    const lost = { ...cloud, async push(operation) { await cloud.push(operation); throw new Error('Simulated lost push response') } }
    await rejects(async () => syncOutbox(lost, await readBinding()), 'Simulated lost push response')
    await waitFor(async () => (await peer.request('get', 'contacts', contact))?.name === 'Newer queued edit')
    await peer.request('update', 'contacts', contact, { name: 'Edit after lost response' })
    await peer.request('drain')
    await primary.drain()
    check((await db.contacts.get(contact)).name === 'Edit after lost response', 'The receipt did not reconcile the committed operation after a later edit.')
    check(await db.firebase_outbox.where('keys').equals(recordKey('contacts', contact)).count() === 0, 'The recovered acknowledgement left work queued.')

    setOffline(false)
    const automatic = await addRow('contacts', { name: 'Automatically uploaded', sync_status: 'pending' })
    await waitFor(async () => (await peer.request('get', 'contacts', automatic))?.name === 'Automatically uploaded')
    setOffline(true)
    passed.push('automatic debounced sync, in-flight edits and lost acknowledgements preserve the latest data')

    await updateRow('contacts', 3, { name: 'Primary edit' })
    await peer.request('update', 'contacts', 3, { name: 'Secondary edit' })
    await peer.request('drain')
    await primary.drain()
    const conflict = (await db.firebase_conflicts.toArray()).find(item => item.records.some(record => record.key === 'contacts~3'))
    check(conflict.records[0].local.row.name === 'Primary edit' && conflict.records[0].remote.payload.name === 'Secondary edit', 'Concurrent edits were not kept for review.')
    await peer.request('update', 'contacts', 3, { name: 'Newer secondary edit' })
    await peer.request('drain')
    check(!(await firebase.resolveConflict(conflict.id, 'local')), 'A stale conflict resolution was accepted.')
    check(await firebase.resolveConflict(conflict.id, 'local'), 'The refreshed resolution was rejected.')
    await primary.drain()
    await waitFor(async () => (await peer.request('get', 'contacts', 3))?.name === 'Primary edit')
    passed.push('two-device conflicts preserve both drafts and recheck before applying the owner choice')

    const loans = useLoanStore(pinia)
    const { id: sheetId, ...loanTerm } = sheetTerm()
    const loanBook = await loans.createLoan({ name: 'Share loan', bank: 'Global IME Bank', term: loanTerm })
    await primary.drain()
    await waitFor(async () => (await peer.request('get', 'books', loanBook))?.loan?.terms.length === 1)
    const loanTermId = (await db.books.get(loanBook)).loan.terms[0].id
    await loans.setRate(loanBook, loanTermId, '2083-09', { value: 5, typed: 'base' })
    const shares = useShareTradeStore(pinia)
    await shares.saveTrade(loanBook, { type: 'buy', symbol: 'NABIL', quantity: 200, amount: 100000, date: '2026-02-01' })
    await shares.saveTrade(loanBook, { type: 'sell', symbol: 'NABIL', quantity: 100, amount: 54000, date: '2026-06-01' })
    await shares.setPrice(loanBook, 'NABIL', 530)
    await loans.savePayment(loanBook, loanTermId, '2083-09', { date: '2027-01-13', amount: 8550 })
    await primary.drain()
    await waitFor(async () => (await peer.request('get', 'books', loanBook))?.loan.terms[0].payments['2083-09']?.amount === 8550)
    const received = (await peer.request('get', 'books', loanBook)).loan
    const sorted = value => JSON.stringify(value, (key, item) => item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : 1)) : item)
    check(received.trades.length === 2 && received.prices.NABIL.price === 530, 'Share entries did not reach the other device.')
    check(sorted(received) === sorted((await db.books.get(loanBook)).loan), 'The share loan changed while syncing.')
    passed.push('share loans sync to another device under the existing Firestore rules')

    const first = await useBudgetStore(pinia).addBudget(11, 12, 1)
    const competing = await peer.request('budget', 11, 20, 1)
    check(first !== competing, 'Offline IDs collided.')
    await primary.drain()
    await peer.request('drain')
    check((await cloud.readAll()).filter(record => record.table === 'budgets' && record.payload?.category_id === 11).length === 1, 'Duplicate budget reached Firebase.')

    const recurrence = { ruleId: 8, dueDate: '2026-12-01' }
    const row = { book_id: 1, amount: 10, type: 'out', description: 'Recurring fixture', date: '2026-12-01T10:00' }
    await useTransactionStore(pinia).createTransaction(row, recurrence)
    await peer.request('occurrence', row, recurrence)
    await primary.drain()
    await peer.request('drain')
    check((await cloud.readAll()).filter(record => record.payload?.description === 'Recurring fixture').length === 1, 'A recurring occurrence was posted twice.')
    check((await cloud.readRecords(['recurring_transactions~8']))[0].payload.next_due_date === '2027-01-01', 'The recurring schedule did not advance with the posting.')
    await useProductStore(pinia).updateProduct(5, { rate: 8 })
    await primary.drain()
    const products = await cloud.readAll()
    check(products.some(record => record.table === 'product_rates' && record.payload?.product_id === 5 && record.payload.rate === 8), 'Product rate history did not sync with its product.')
    passed.push('multi-device recurring posting, budget uniqueness and product price history preserve their invariants')

    await verifyRules(fixture)
    await rejects(() => firebase.saveConfig({ ...fixture.config, projectId: 'demo-other' }), 'project already connected')
    await firebase.signOut()
    check(!firebase.canOpenLedger, 'Signing out exposed the local ledger.')
    await rejects(() => addRow('books', { name: 'Unauthorized' }), 'Sign in')
    await googleSignIn(moneyAuth(fixture.config.projectId), fixture.stranger)
    check(!firebase.canOpenLedger, 'The wrong Google account could open the bound ledger.')
    await googleSignIn(moneyAuth(fixture.config.projectId), fixture.owner)
    await waitFor(() => firebase.identity?.uid === fixture.owner.uid)
    check(firebase.canOpenLedger, 'Reauthentication did not restore the local ledger.')
    await useBookStore(pinia).deleteBook(1)
    await primary.drain()
    check((await cloud.readAll()).every(record => record.bookId !== 1 || record.deleted), 'Book deletion left active descendants.')
    check((await cloud.readRecords(['books~1']))[0].deleted, 'The book deletion marker was missing.')
    check(!(await db.firebase_outbox.count()), 'Deleting a book left locally superseded edits waiting to sync.')
    await runLocalRecovery('reset', () => db.delete())
    check((await cloud.readRecords(['books~1']))[0].deleted && (await cloud.readRecords([recordKey('contacts', contact)]))[0].payload.name === 'Edit after lost response', 'Local reset changed Firestore records.')
    passed.push('owner rules reject signed-out and other users, and cascading deletes reach Firestore')
    return passed
  } finally {
    peer?.close()
    primary.close()
    setOffline(false)
  }
}

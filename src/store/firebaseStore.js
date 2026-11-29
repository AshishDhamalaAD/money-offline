import { computed, ref, shallowRef, watch } from 'vue'
import { liveQuery } from 'dexie'
import { defineStore } from 'pinia'
import { db } from '@/db/dexie'
import { applyCloudRecords, matchesIdentity, readBinding, readMigration, setFirebaseIdentity } from '@/db/firebase/local'
import { firebaseMessage, resolveFirebaseConflict, retryableFirebaseError, syncOutbox } from '@/db/firebase/sync'
import { processQueue } from '@/services/uploadQueue'

const CONFIG_FIELDS = ['apiKey', 'authDomain', 'projectId', 'appId']
const RETRY_DELAYS = [2000, 10000, 30000, 120000, 300000]

function validateConfig(input) {
  const config = Object.fromEntries(CONFIG_FIELDS.map(key => [key, String(input[key] ?? '').trim()]))
  if (Object.values(config).some(value => !value) || !/^[a-z\d][a-z\d-]+$/.test(config.projectId)
    || !/^[a-z\d.-]+$/i.test(config.authDomain) || !/^\d+:\d+:web:[a-z\d]+$/i.test(config.appId)
    || !/^[a-z\d_-]+$/i.test(config.apiKey)) {
    throw new Error('Enter the four Web App configuration fields from Firebase Project Settings.')
  }
  return config
}

export const useFirebaseStore = defineStore('firebase', () => {
  const config = shallowRef(null)
  const identity = shallowRef(null)
  const binding = shallowRef(null)
  const migration = shallowRef(null)
  const pending = ref(0)
  const conflicts = shallowRef([])
  const issues = shallowRef([])
  const progress = ref('')
  const connectionError = ref('')
  const listenerError = ref('')
  const lastConfirmed = ref(0)
  const retryAt = ref(0)
  const isSyncing = ref(false)
  const canOpenLedger = computed(() => !binding.value || matchesIdentity(binding.value, identity.value))
  const mode = computed(() => binding.value ? 'firebase' : migration.value ? 'migration' : 'legacy')
  const hasConfirmedListener = ref(false)

  let session
  let stopAuth
  let stopRecords
  let localSubscription
  let initPromise
  let syncPromise
  let retryTimer
  let photoTimer
  let photoJob
  let photoAttempts = 0
  let scheduled
  let listenerGeneration = 0
  let sessionGeneration = 0

  async function refresh() {
    const [nextBinding, nextMigration, nextPending, nextConflicts, stamp, retry] = await Promise.all([
      readBinding(), readMigration(), db.firebase_outbox.count(), db.firebase_conflicts.toArray(),
      db.firebase_state.get('lastConfirmed'), db.firebase_state.get('retry'),
    ])
    binding.value = nextBinding ?? null
    migration.value = nextMigration ?? null
    pending.value = nextPending
    conflicts.value = nextConflicts
    lastConfirmed.value = stamp?.value ?? 0
    retryAt.value = retry?.at ?? 0
  }

  function changeIdentity(user) {
    identity.value = user ? { projectId: session.config.projectId, uid: user.uid, email: user.email } : null
    setFirebaseIdentity(identity.value)
  }

  async function connectSession(next) {
    const generation = ++sessionGeneration
    stopAuth?.()
    stopAuth = null
    changeIdentity(null)
    const { openFirebase } = await import('@/db/firebase/cloud')
    const connected = await openFirebase(next)
    await connected.ready()
    if (generation !== sessionGeneration) return
    session = connected
    changeIdentity(session.user())
    stopAuth = session.watchAuth(user => {
      if (generation === sessionGeneration) changeIdentity(user)
    })
  }

  function stopListener() {
    listenerGeneration++
    stopRecords?.()
    stopRecords = null
    hasConfirmedListener.value = false
  }

  function listen() {
    if (stopRecords || !binding.value || !canOpenLedger.value || !session) return
    const connected = binding.value
    const generation = ++listenerGeneration
    stopRecords = session.ledger(connected.uid).listen(async records => {
      if (generation !== listenerGeneration) return
      try {
        await applyCloudRecords(connected, records)
        if (generation !== listenerGeneration) return
        if (records.length || !hasConfirmedListener.value) await saveConfirmedTime()
        hasConfirmedListener.value = true
        listenerError.value = ''
        if (records.some(record => record.cascadePending)) schedule()
      } catch (error) { listenerError.value = firebaseMessage(error) }
    }, error => {
      if (generation !== listenerGeneration) return
      stopListener()
      listenerError.value = firebaseMessage(error)
      if (retryableFirebaseError(error)) schedule()
    })
  }

  async function saveConfirmedTime() {
    const now = Date.now()
    await db.firebase_state.put({ key: 'lastConfirmed', value: now })
    lastConfirmed.value = now
  }

  watch(() => binding.value && matchesIdentity(binding.value, identity.value) ? `${binding.value.projectId}/${binding.value.uid}` : '', key => {
    stopListener()
    if (key) {
      listen()
      if (retryAt.value > Date.now()) armRetry(retryAt.value)
      else schedule()
    } else {
      clearTimeout(retryTimer)
      clearTimeout(scheduled)
      clearTimeout(photoTimer)
      photoTimer = null
      photoAttempts = 0
    }
  })

  function start() {
    if (initPromise) return initPromise
    initPromise = (async () => {
      await refresh()
      config.value = (await db.firebase_state.get('config'))?.value ?? null
      localSubscription = liveQuery(async () => {
        const [nextBinding, nextMigration, outbox, nextConflicts] = await Promise.all([
          readBinding(), readMigration(), db.firebase_outbox.orderBy('sequence').toArray(), db.firebase_conflicts.toArray(),
        ])
        return { nextBinding, nextMigration, outbox, nextConflicts }
      }).subscribe({ next({ nextBinding, nextMigration, outbox, nextConflicts }) {
        binding.value = nextBinding ?? null
        migration.value = nextMigration ?? null
        pending.value = outbox.length
        conflicts.value = nextConflicts
        if (outbox.length > nextConflicts.length) schedule()
      }, error: error => { connectionError.value = firebaseMessage(error) } })
      if (config.value) {
        try { await connectSession(config.value) } catch (error) { connectionError.value = firebaseMessage(error) }
      }
    })()
    return initPromise
  }

  function stop() {
    sessionGeneration++
    localSubscription?.unsubscribe()
    stopAuth?.()
    stopListener()
    clearTimeout(retryTimer)
    clearTimeout(scheduled)
    clearTimeout(photoTimer)
    photoTimer = null
    changeIdentity(null)
    initPromise = null
  }

  async function saveConfig(input) {
    const next = validateConfig(input)
    const restricted = (await readBinding()) || (await readMigration())
    if (restricted && restricted.projectId !== next.projectId) throw new Error('Use the Firebase project already connected to this browser.')
    if (JSON.stringify(config.value) === JSON.stringify(next) && session) return
    stopListener()
    await connectSession(next)
    await db.firebase_state.put({ key: 'config', value: next })
    config.value = next
    connectionError.value = ''
  }

  async function signIn(email, password) {
    if (!session && config.value) await connectSession(config.value)
    if (!session) throw new Error('Save the Firebase Web App configuration first.')
    const result = await session.signIn(email.trim(), password)
    const restricted = (await readBinding()) || (await readMigration())
    if (restricted && !matchesIdentity(restricted, { projectId: session.config.projectId, uid: result.user.uid })) {
      await session.signOut()
      changeIdentity(null)
      throw new Error('Use the Firebase account already connected to this browser.')
    }
    changeIdentity(result.user)
  }

  async function signOut() {
    if (progress.value) throw new Error('Wait for the current Firebase operation to finish.')
    stopListener()
    changeIdentity(null)
    await session?.signOut()
  }

  function ledger() {
    if (!session || !identity.value) throw new Error('Sign in to Firebase first.')
    return session.ledger(identity.value.uid)
  }

  async function setupLedger(action) {
    if (progress.value) return
    progress.value = 'Connecting to Firestore'
    try {
      const { migrateLedger, joinLedger } = await import('@/db/firebase/migration')
      const task = action === 'migrate' ? migrateLedger : joinLedger
      const result = await task(ledger(), identity.value, message => { progress.value = message })
      await refresh()
      await saveConfirmedTime()
      return result
    } finally {
      progress.value = ''
    }
  }

  async function preview(checkPhotos) {
    const { previewMigration } = await import('@/db/firebase/migration')
    if (!identity.value) throw new Error('Sign in to Firebase first.')
    await ledger().readState()
    return previewMigration(checkPhotos)
  }

  async function pauseMigration() {
    const module = await import('@/db/firebase/migration')
    await module.pauseMigration()
    await refresh()
  }

  function armRetry(at) {
    clearTimeout(retryTimer)
    retryTimer = setTimeout(() => sync(), Math.max(0, at - Date.now()))
  }

  function schedule() {
    if (!binding.value || !canOpenLedger.value || retryAt.value > Date.now()) return
    clearTimeout(scheduled)
    scheduled = setTimeout(() => sync(), 2500)
  }

  function drainPhotos() {
    if (photoJob || photoTimer || !binding.value || !canOpenLedger.value || !navigator.onLine) return
    const connected = binding.value
    photoJob = processQueue().then(result => {
      if (!matchesIdentity(binding.value, connected) || !canOpenLedger.value) return
      if (result.uploaded) schedule()
      if (!result.queued) {
        photoAttempts = 0
        return
      }
      const delay = RETRY_DELAYS[Math.min(++photoAttempts, RETRY_DELAYS.length - 1)]
      clearTimeout(photoTimer)
      photoTimer = setTimeout(() => {
        photoTimer = null
        drainPhotos()
      }, delay)
    }).catch(() => {}).finally(() => { photoJob = null })
  }

  function sync(manual = false) {
    if (syncPromise) return syncPromise
    if (!binding.value || !canOpenLedger.value) return Promise.resolve({ success: false, message: 'Sign in to the connected Firebase account.' })
    if (!navigator.onLine) return Promise.resolve({ success: false, message: 'Offline. Local changes will sync when you reconnect.' })
    if (!manual && retryAt.value > Date.now()) {
      armRetry(retryAt.value)
      return Promise.resolve({ success: false, message: 'Waiting to retry.' })
    }

    syncPromise = (async () => {
      const connected = binding.value
      isSyncing.value = true
      try {
        listen()
        drainPhotos()
        const cloud = ledger()
        const result = await syncOutbox(cloud, connected)
        if (manual && !result.pushed) await cloud.readState()
        if (result.pushed || manual) await saveConfirmedTime()
        await db.firebase_state.delete('retry')
        await refresh()
        issues.value = result.issues
        connectionError.value = ''
        if (result.cascading) schedule()
        return { success: true, ...result, pending: pending.value }
      } catch (error) {
        const message = firebaseMessage(error)
        connectionError.value = message
        if (retryableFirebaseError(error)) {
          const attempt = Math.min(((await db.firebase_state.get('retry'))?.attempt || 0) + 1, RETRY_DELAYS.length)
          retryAt.value = Date.now() + RETRY_DELAYS[attempt - 1]
          await db.firebase_state.put({ key: 'retry', at: retryAt.value, attempt })
          armRetry(retryAt.value)
        }
        return { success: false, message }
      } finally {
        syncPromise = null
        isSyncing.value = false
      }
    })()
    return syncPromise
  }

  async function resolveConflict(id, choice) {
    const resolved = await resolveFirebaseConflict(ledger(), binding.value, id, choice)
    await refresh()
    if (resolved) schedule()
    return resolved
  }

  return { config, identity, binding, migration, canOpenLedger, mode, pending, conflicts, issues, progress,
    connectionError, listenerError, lastConfirmed, isSyncing, start, stop, saveConfig, signIn, signOut,
    setupLedger, preview, pauseMigration, sync, schedule, resolveConflict }
})

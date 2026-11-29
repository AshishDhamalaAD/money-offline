import { db } from '@/db/dexie'
import { withSyncLock } from '@/db/sync/lock'
import { SYNC_TABLES } from '@/db/sync/protocol'
import { withTrackingSuspended } from '@/db/sync/tracking'
import { processQueue } from '@/services/uploadQueue'
import { sameManifest } from './cloud'
import { applyRecords, assertRecoveryIdle, localTransaction, matchesIdentity, readBinding, readMigration } from './local'
import { budgetKey, hasLocalPhotos, manifestOf, recordKey, recordPayload, validId, WRITE_BATCH_SIZE } from './records'

async function readSource() {
  return localTransaction(async () => {
    const entries = await Promise.all(SYNC_TABLES.map(async table => [table, await db[table].toArray()]))
    return { rows: Object.fromEntries(entries), endpoint: (await db.settings.get('apiEndpoint'))?.value }
  }, 'r')
}

async function prepareSource() {
  const { rows, endpoint } = await readSource()
  const ids = Object.fromEntries(SYNC_TABLES.map(table => [table, new Set(rows[table].map(row => row.id))]))
  const productBooks = new Map(rows.products.map(row => [row.id, row.book_id]))
  const seenBudgets = new Set()
  const records = []
  const errors = []
  const warnings = []
  const waiting = []
  const photos = new Map()
  let highestId = 0

  const checkReference = (table, id, source) => {
    if (id == null || id === '' || id === 0) return
    if (validId(Number(id))) highestId = Math.max(highestId, Number(id))
    if (!ids[table].has(id)) warnings.push(`${source} refers to missing ${table} #${id}.`)
  }

  for (const [table, values] of Object.entries(rows)) {
    for (const row of values) {
      const key = recordKey(table, row.id)
      if (validId(row.id)) highestId = Math.max(highestId, row.id)
      checkReference('books', row.book_id, key)
      checkReference('contacts', row.contact_id, key)
      checkReference('payment_modes', row.payment_mode_id, key)
      for (const id of [row.category_id, ...(Array.isArray(row.category_ids) ? row.category_ids : [])]) checkReference('categories', id, key)
      checkReference('products', row.product_id, key)
      for (const product of Array.isArray(row.products) ? row.products : []) checkReference('products', product?.product_id, key)
      if (table === 'budgets') {
        const budget = budgetKey(row)
        if (budget && seenBudgets.has(budget)) warnings.push(`${key} shares a category with another legacy budget.`)
        if (budget) seenBudgets.add(budget)
      }

      try {
        const payload = recordPayload(table, row, endpoint)
        const bookId = table === 'product_rates' ? productBooks.get(row.product_id) : row.book_id
        records.push({ key, table, id: row.id, payload, deleted: false, bookId: validId(bookId) ? bookId : null })
        if (hasLocalPhotos(payload)) waiting.push(key)
        for (const link of Array.isArray(payload.attachments) ? payload.attachments : []) {
          if (typeof link === 'string' && /^https?:\/\//i.test(link) && !photos.has(link)) photos.set(link, key)
        }
      } catch (error) { errors.push(error.message) }
    }
  }
  return { records, errors, warnings, waiting, photos, firstId: Math.max(1_000_000_000, highestId + 1),
    counts: Object.fromEntries(SYNC_TABLES.map(table => [table, rows[table].length])) }
}

function checkPhoto(url) {
  return new Promise(resolve => {
    const image = new Image()
    const finish = ok => {
      clearTimeout(timer)
      image.onload = image.onerror = null
      if (!ok) image.removeAttribute('src')
      resolve(ok)
    }
    const timer = setTimeout(() => finish(false), 4000)
    image.onload = () => finish(true)
    image.onerror = () => finish(false)
    image.src = url
  })
}

export async function previewMigration(checkPhotos = false) {
  const { counts, errors, warnings, waiting, photos, records } = await prepareSource()
  const unavailable = []
  if (checkPhotos) {
    const links = [...photos.entries()]
    for (let i = 0; i < links.length; i += 12) {
      await Promise.all(links.slice(i, i + 12).map(async ([link, key]) => {
        if (!(await checkPhoto(link))) unavailable.push({ link, key })
      }))
    }
  }
  const waitingKeys = new Set(waiting)
  const waitingEntries = records.filter(record => waitingKeys.has(record.key)).map(({ key, table, id, bookId }) => ({ key, table, id, bookId }))
  return { counts, errors, warnings, waiting, waitingEntries, unavailable }
}

export async function pauseMigration() {
  return withMigrationLock(() => localTransaction(async () => {
    const migration = await readMigration()
    if (migration) await db.firebase_state.put({ ...migration, frozen: false })
  }))
}

function withMigrationLock(work) {
  return globalThis.navigator?.locks ? navigator.locks.request('money-firebase-migration', work) : work()
}

async function activate(identity, installationId, allocation, records, migrationId = null) {
  await withTrackingSuspended(() => localTransaction(async () => {
    await assertRecoveryIdle()
    if (!matchesIdentity(identity)) throw new Error('Your Firebase session changed. Sign in again to continue.')
    const existing = await readBinding()
    if (matchesIdentity(existing, identity)) return
    if (existing) throw new Error('This browser is already bound to another Firebase ledger.')
    if (migrationId && (await readMigration())?.id !== migrationId) throw new Error('The local migration changed.')
    if (!migrationId && ((await readMigration()) || (await localHasLedger()))) throw new Error('This browser already has data. Export it and use a fresh profile to connect.')

    await applyRecords(records)
    await db.firebase_state.put({ ...identity, key: 'binding', installationId, nextId: allocation.start, endId: allocation.end })
    await db.firebase_state.delete('migration')
  }))
}

async function localHasLedger() {
  const counts = await Promise.all([...SYNC_TABLES, 'upload_queue', 'trash', 'sync_tombstones'].map(table => db[table].count()))
  return counts.some(Boolean)
}

function installation() {
  return localTransaction(async () => {
    const previous = await db.firebase_state.get('installation')
    if (previous) return previous.id
    const id = crypto.randomUUID()
    await db.firebase_state.put({ key: 'installation', id })
    return id
  })
}

export function migrateLedger(cloud, identity, onProgress) {
  return withMigrationLock(async () => {
    onProgress('Checking the destination')
    const existing = await readMigration()
    let remote = await cloud.readState()
    if (remote && remote.importId !== existing?.id) throw new Error('This Firebase account already has a ledger or another import.')
    const migration = await withSyncLock(() => localTransaction(async () => {
      await assertRecoveryIdle()
      if (await readBinding()) throw new Error('This browser is already connected to a ledger.')
      const current = await readMigration()
      if (current && !matchesIdentity(current, identity)) throw new Error('Resume with the Firebase account and project that started this migration.')
      const next = { ...(current ?? { key: 'migration', id: crypto.randomUUID(), ...identity }), frozen: true }
      await db.firebase_state.put(next)
      return next
    }))

    if (remote?.status !== 'ready') {
      onProgress('Resolving queued photos')
      await processQueue({ migration: true })
      const source = await prepareSource()
      if (source.waiting.length) throw new Error(`Resolve the queued photos for ${source.waiting.slice(0, 5).join(', ')} before continuing.`)
      if (source.errors.length) throw new Error(source.errors[0])
      const manifest = await manifestOf(source.records)
      const next = { ...migration, manifest, total: source.records.length, firstId: source.firstId }
      await db.firebase_state.put(next)
      remote = await cloud.beginImport(next)

      for (let offset = remote.copied; offset < source.records.length; offset += WRITE_BATCH_SIZE) {
        const copied = await cloud.copyBatch(next, offset, source.records.slice(offset, offset + WRITE_BATCH_SIZE))
        onProgress(`Copied ${copied} of ${source.records.length} records`)
      }
      onProgress('Verifying the Firestore copy')
      if (!sameManifest(manifest, await manifestOf(await cloud.readAll()))) throw new Error('The Firestore copy does not match the source. The local data is still available.')
      await cloud.markReady(next)
    } else {
      const source = await prepareSource()
      if (source.errors.length || source.waiting.length || !sameManifest(remote.manifest, await manifestOf(source.records))) {
        throw new Error('The local ledger changed after Firebase verification. Export the local records before connecting to the verified ledger in a fresh profile.')
      }
    }

    onProgress('Connecting this device')
    const installationId = await installation()
    const allocation = await cloud.registerDevice(installationId)
    await activate(identity, installationId, allocation, await cloud.readAll(), migration.id)
    return { total: remote.total }
  })
}

export function joinLedger(cloud, identity, onProgress) {
  return withMigrationLock(async () => {
    if ((await readMigration()) || (await localHasLedger())) throw new Error('This browser already has data. Export it and use a fresh profile to connect.')
    if ((await cloud.readState())?.status !== 'ready') throw new Error('Finish migrating on the primary device before connecting here.')
    onProgress('Downloading the Firebase ledger')
    const installationId = await installation()
    const allocation = await cloud.registerDevice(installationId)
    const records = await cloud.readAll()
    await withSyncLock(() => activate(identity, installationId, allocation, records))
  })
}

import Dexie from 'dexie'
import { db } from '@/db/dexie'
import { recordDeletions } from '@/db/sync/dirty'
import { withSyncLock } from '@/db/sync/lock'
import { SYNC_TABLES } from '@/db/sync/protocol'
import { withTrackingSuspended } from '@/db/sync/tracking'
import { absolutePhotoLink, recordKey, validId, WRITE_BATCH_SIZE } from './records'

const transactions = new WeakMap()
let identity = null

export function setFirebaseIdentity(next) {
  identity = next
}

export function matchesIdentity(binding, current = identity) {
  return Boolean(binding && current && binding.projectId === current.projectId && binding.uid === current.uid)
}

export const readBinding = () => db.firebase_state.get('binding')
export const readMigration = () => db.firebase_state.get('migration')

export async function assertRecoveryIdle() {
  const recovery = await db.firebase_state.get('recovery')
  if (recovery?.until > Date.now()) throw new Error('Wait for the local backup restore or reset to finish.')
}

function tables() {
  return [...SYNC_TABLES.map(name => db[name]), db.settings, db.upload_queue, db.trash, db.sync_tombstones,
    db.firebase_state, db.firebase_records, db.firebase_outbox, db.firebase_conflicts]
}

export function localTransaction(work, mode = 'rw') {
  return db.transaction(mode, tables(), work)
}

export function ledgerWrite(work, options = {}) {
  const existing = transactions.get(Dexie.currentTransaction)
  if (existing) return work(existing)

  return localTransaction(async () => {
    const binding = await readBinding()
    const migration = await readMigration()
    await assertRecoveryIdle()
    if (binding && !matchesIdentity(binding)) throw new Error('Sign in to the Firebase account connected to this device.')
    if (migration?.frozen && !options.photoWork) throw new Error('Resume or pause the Firebase migration before editing records.')

    const context = { binding, changes: new Map(), cascade: options.cascade, guard: options.guard }
    const transaction = Dexie.currentTransaction
    transactions.set(transaction, context)
    try {
      const result = await work(context)
      if (binding) {
        let changes = [...context.changes.values()]
        if (context.cascade) changes = changes.filter(change => change.table === 'books' && change.deleted)
        if (context.guard || options.atomic) {
          await enqueueOperation(changes, context.guard)
        } else {
          for (let start = 0; start < changes.length; start += WRITE_BATCH_SIZE) {
            await enqueueOperation(changes.slice(start, start + WRITE_BATCH_SIZE))
          }
        }
      }
      return result
    } finally {
      transactions.delete(transaction)
    }
  })
}

async function capture(context, table, id, row, previous) {
  if (!context.binding) return
  const source = row || previous
  let bookId = source?.book_id ?? null
  if (table === 'product_rates') bookId = (await db.products.get(source.product_id))?.book_id ?? null
  const key = recordKey(table, id)
  context.changes.set(key, { key, table, id, bookId: validId(bookId) ? bookId : null,
    deleted: !row, row: row ?? null })
}

export function addRow(table, row) {
  return ledgerWrite(async context => {
    if (context.binding && row.id == null) {
      const next = context.binding.nextId
      if (!validId(next) || next >= context.binding.endId) throw new Error('This device has used its available Firebase record IDs.')
      context.binding = { ...context.binding, nextId: next + 1 }
      await db.firebase_state.put(context.binding)
      row = { ...row, id: next }
    }
    const id = await db[table].add(row)
    await capture(context, table, id, await db[table].get(id), null)
    return id
  })
}

export function updateRow(table, id, updates) {
  return ledgerWrite(async context => {
    const previous = context.binding ? await db[table].get(id) : null
    const updated = await db[table].update(id, updates)
    if (updated && context.binding) await capture(context, table, id, await db[table].get(id), previous)
    return updated
  })
}

export function deleteRows(table, ids) {
  return ledgerWrite(async context => {
    if (!ids.length) return
    if (context.binding) {
      for (const row of (await db[table].bulkGet(ids)).filter(Boolean)) await capture(context, table, row.id, null, row)
    } else {
      await recordDeletions(table, ids)
    }
    await db[table].bulkDelete(ids)
  })
}

export async function enqueueOperation(changes, guard, bases) {
  if (!changes.length) return
  const operation = { id: crypto.randomUUID(), guard: guard ?? null, keys: changes.map(change => change.key), changes: [] }
  for (const change of changes) {
    const pending = (await db.firebase_outbox.where('keys').equals(change.key).toArray()).at(-1)
    if (pending && changes.length === 1 && pending.changes.length === 1 && !pending.attempted
      && !guard && !pending.guard && !bases && !(await db.firebase_conflicts.get(pending.id))) {
      // Superseding an unsent change also lets a delete proceed when its old photo cannot upload.
      await db.firebase_outbox.put({ ...pending, changes: [{ ...change, base: pending.changes[0].base }] })
      return
    }
    const base = bases?.get(change.key) ?? (pending
      ? pending.changes.find(item => item.key === change.key).base + 1
      : (await db.firebase_records.get(change.key))?.revision ?? 0)
    operation.changes.push({ ...change, base })
  }
  await db.firebase_outbox.add(operation)
}

export async function removePendingBookChanges(bookId) {
  for (const operation of await db.firebase_outbox.toArray()) {
    if (!operation.changes.every(change => change.bookId === bookId)) continue
    await db.firebase_outbox.delete(operation.sequence)
    await db.firebase_conflicts.delete(operation.id)
  }
}

export async function rewritePendingPhotos(ref, link) {
  const endpoint = (await db.settings.get('apiEndpoint'))?.value
  const replacement = link && absolutePhotoLink(link, endpoint)
  for (const operation of await db.firebase_outbox.toArray()) {
    let changed = false
    for (const change of operation.changes) {
      if (!change.row?.attachments?.includes(ref)) continue
      change.row.attachments = change.row.attachments.map(item => item === ref ? replacement : item).filter(Boolean)
      changed = true
    }
    if (changed) await db.firebase_outbox.put(operation)
  }
}

export async function materialize(record) {
  const bookDeleted = record.bookId && (await db.firebase_records.get(recordKey('books', record.bookId)))?.deleted
  if (record.deleted || bookDeleted) await db[record.table].delete(record.id)
  else await db[record.table].put({ ...record.payload, id: record.id, sync_status: 'synced' })
}

export async function applyRecords(records) {
  // Book markers are visible before any descendant is materialized.
  const ordered = [...records].sort((a, b) => Number(b.table === 'books') - Number(a.table === 'books'))
  for (const record of ordered) {
    const previous = await db.firebase_records.get(record.key)
    if ((previous?.revision ?? 0) >= record.revision) continue
    await db.firebase_records.put({ ...record, cascadePending: record.cascadePending ? 1 : 0 })
    if (!(await db.firebase_outbox.where('keys').equals(record.key).count())) await materialize(record)
    if (record.table === 'books' && record.deleted) {
      const productIds = await db.products.where('book_id').equals(record.id).primaryKeys()
      if (productIds.length) await db.product_rates.where('product_id').anyOf(productIds).delete()
      for (const table of ['transactions', 'categories', 'payment_modes', 'products', 'recurring_transactions', 'budgets']) {
        await db[table].where('book_id').equals(record.id).delete()
      }
    }
  }
}

export function applyCloudRecords(binding, records) {
  return withTrackingSuspended(() => localTransaction(async () => {
    if (!matchesIdentity(await readBinding(), binding) || !matchesIdentity(binding)) return
    await applyRecords(records)
  }))
}

export function runLocalRecovery(kind, work) {
  return withSyncLock(async () => {
    await localTransaction(async () => {
      await assertRecoveryIdle()
      const binding = await readBinding()
      const migration = await readMigration()
      if (kind === 'import' && (binding || migration)) throw new Error('Restore this backup in an unconnected Money browser profile.')
      if (kind === 'reset' && (migration || (await db.firebase_outbox.count()) || (await db.upload_queue.where('status').noneOf('done').count()))) {
        throw new Error('Finish the migration and sync pending records or photos before resetting this device.')
      }
      if (binding && !matchesIdentity(binding)) throw new Error('Sign in before resetting this device.')
      await db.firebase_state.put({ key: 'recovery', until: Date.now() + 120_000 })
    })

    try { await work() } catch (error) {
      await db.firebase_state.delete('recovery')
      throw error
    }
    if (kind === 'import') await db.firebase_state.delete('recovery')
  })
}

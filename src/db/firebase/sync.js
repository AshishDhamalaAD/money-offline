import { db } from '@/db/dexie'
import { withTrackingSuspended } from '@/db/sync/tracking'
import { applyRecords, enqueueOperation, localTransaction, matchesIdentity, materialize, readBinding } from './local'
import { budgetKey, hasLocalPhotos, recordKey, recordPayload } from './records'

function withDrainLock(work) {
  return globalThis.navigator?.locks ? navigator.locks.request('money-firebase-outbox', work) : work()
}

function recordReferences(change) {
  if (change.deleted) return []
  const row = change.row
  const references = [
    ['books', change.bookId], ['contacts', row.contact_id], ['payment_modes', row.payment_mode_id],
    ['products', row.product_id], ['categories', row.category_id],
    ...(Array.isArray(row.category_ids) ? row.category_ids : []).map(id => ['categories', id]),
    ...(Array.isArray(row.products) ? row.products : []).map(product => ['products', product?.product_id]),
  ]
  return references.filter(([, id]) => id).map(([table, id]) => recordKey(table, id))
}

const GOOGLE_AUTH_MESSAGES = {
  'auth/popup-blocked': 'Allow pop-ups for Money, then select Sign in with Google again.',
  'auth/popup-closed-by-user': 'The Google window closed before sign-in finished. Try again.',
  'auth/cancelled-popup-request': 'A newer Google sign-in attempt replaced this one. Finish in the open Google window.',
  'auth/unauthorized-domain': 'Add this hostname in Firebase Console > Authentication > Settings > Authorized domains, then retry.',
  'auth/operation-not-allowed': 'Enable Google in Firebase Console > Authentication > Sign-in method, then retry.',
  'auth/network-request-failed': 'Google sign-in could not connect. Check your connection and try again.',
  'auth/web-storage-unsupported': 'Allow browser storage for Money, then retry Google sign-in.',
  'auth/sign-in-stopped': 'Stopped waiting for Google. You can retry or finish in the Google window if it is still open.',
  'auth/sign-in-timeout': 'Google sign-in is taking too long. Finish in the Google window, or select Sign in with Google again.',
  'auth/account-exists-with-different-credential': 'Open the existing Firebase session on this account, then choose Link Google account.',
  'auth/credential-already-in-use': 'This Google account is linked to a different Firebase user. Choose another account or recover the original account in Firebase.',
  'auth/requires-recent-login': 'Reauthenticate the existing Firebase account before linking Google.',
}

export function firebaseMessage(error) {
  if (Object.hasOwn(GOOGLE_AUTH_MESSAGES, error?.code)) return GOOGLE_AUTH_MESSAGES[error.code]
  const code = error?.code?.split('/').at(-1)
  if (code === 'permission-denied') return 'Firebase denied access. Check the project, owner account, and published Firestore rules.'
  if (code === 'unauthenticated' || code === 'user-token-expired') return 'Your Firebase session expired. Sign in again.'
  if (code === 'resource-exhausted') return 'Firestore reached a quota. Check Firebase usage, then retry.'
  if (retryableFirebaseError(error)) return 'Could not reach Firebase. Local changes are saved and will retry.'
  if (error?.code?.startsWith('auth/')) return 'Firebase sign-in could not complete. Check your web configuration and authentication settings.'
  return error?.message || 'Firebase sync could not complete.'
}

export function retryableFirebaseError(error) {
  return ['unavailable', 'deadline-exceeded', 'aborted', 'internal', 'unknown', 'network-request-failed'].includes(error?.code?.split('/').at(-1))
}

async function sessionStillMatches(binding) {
  return matchesIdentity(await readBinding(), binding) && matchesIdentity(binding)
}

async function finishOperation(binding, operation, records) {
  return withTrackingSuspended(() => localTransaction(async () => {
    if (!(await sessionStillMatches(binding))) return
    await applyRecords(records)
    await db.firebase_outbox.delete(operation.sequence)
    await db.firebase_conflicts.delete(operation.id)
    for (const key of operation.keys) {
      const latest = await db.firebase_records.get(key)
      if (latest && !(await db.firebase_outbox.where('keys').equals(key).count())) await materialize(latest)
    }
  }))
}

async function relatedOperations(operation) {
  const keys = new Set(operation.keys)
  const related = []
  for (const candidate of await db.firebase_outbox.where('sequence').aboveOrEqual(operation.sequence).toArray()) {
    if (!candidate.keys.some(key => keys.has(key))) continue
    related.push(candidate)
    for (const key of candidate.keys) keys.add(key)
  }
  return { keys: [...keys], related }
}

async function conflictDetails(cloud, operation, result) {
  const { keys, related } = await relatedOperations(operation)
  const extra = [...(result.related || []), ...(result.budgetWinner ? [result.budgetWinner] : [])]
  const allKeys = [...new Set([...keys, ...extra])]
  const remote = await cloud.readRecords(allKeys)
  const local = new Map()
  for (const entry of related) for (const change of entry.changes) local.set(change.key, change)
  const canApply = !remote.some(record => record?.table === 'books' && record.deleted
    && ([...local.values()].some(change => !change.deleted && (record.key === change.key || record.id === change.bookId))))
    && (!operation.guard || remote.some(record => record?.key === operation.guard.key && record.payload?.active
      && record.payload?.next_due_date === operation.guard.dueDate))
  return { id: operation.id, message: result.conflict, reason: result, canApply,
    records: allKeys.map((key, i) => ({ key, local: local.get(key) ?? null, remote: remote[i] ?? null })) }
}

export function syncOutbox(cloud, binding) {
  return withDrainLock(async () => {
    const endpoint = (await db.settings.get('apiEndpoint'))?.value
    const operations = await db.firebase_outbox.orderBy('sequence').toArray()
    const conflicts = new Set(await db.firebase_conflicts.toCollection().primaryKeys())
    const blocked = new Set()
    const issues = []
    let pushed = 0

    for (const operation of operations) {
      if (!(await sessionStillMatches(binding))) break
      const blockedByAnother = operation.keys.some(key => blocked.has(key))
        || operation.changes.some(change => recordReferences(change).some(key => blocked.has(key)))
      if (conflicts.has(operation.id) || blockedByAnother) {
        for (const key of operation.keys) blocked.add(key)
        continue
      }
      if (operation.changes.some(change => hasLocalPhotos(change.row))) {
        for (const key of operation.keys) blocked.add(key)
        const books = await db.firebase_records.bulkGet(operation.changes.map(change => recordKey('books', change.bookId)))
        const deletedBook = books.find(book => book?.deleted)
        if (deletedBook) {
          const conflict = await conflictDetails(cloud, operation, { conflict: 'The book for this record was deleted.', related: [deletedBook.key] })
          await localTransaction(async () => {
            if (await sessionStillMatches(binding) && await db.firebase_outbox.get(operation.sequence)) await db.firebase_conflicts.put(conflict)
          })
        } else {
          for (const change of operation.changes.filter(change => hasLocalPhotos(change.row))) {
            const refs = change.row.attachments.filter(link => typeof link === 'string' && link.startsWith('local:'))
            const uploads = await db.upload_queue.where('ref').anyOf(refs).toArray()
            if (refs.some(ref => !uploads.some(upload => upload.ref === ref && upload.status !== 'failed'))) {
              issues.push({ key: change.key, change, message: 'A saved photo is missing or could not upload. Retry the photo or replace it on the record.' })
            }
          }
        }
        continue
      }
      const changes = []
      try {
        for (const change of operation.changes) {
          changes.push({ ...change, payload: change.deleted ? null : recordPayload(change.table, change.row, endpoint) })
        }
      } catch (error) {
        issues.push({ key: operation.keys[0], change: operation.changes[0], message: error.message })
        for (const key of operation.keys) blocked.add(key)
        continue
      }
      const current = await localTransaction(async () => {
        if (!(await sessionStillMatches(binding))) return null
        const current = await db.firebase_outbox.get(operation.sequence)
        if (JSON.stringify(current?.changes) !== JSON.stringify(operation.changes)) return null
        const deletions = changes.filter(change => change.table === 'transactions' && change.deleted).map(change => change.id)
        if (!current.attempted) await db.firebase_outbox.update(operation.sequence, { attempted: true })
        if (deletions.length) {
          await db.trash.where('[table+record_id]').anyOf(deletions.map(id => ['transactions', id])).modify({ delete_attempted: true })
        }
        return current
      })
      if (!current) continue
      const result = await cloud.push({ ...operation, changes })
      if (result.conflict) {
        const conflict = await conflictDetails(cloud, operation, result)
        await localTransaction(async () => {
          if (await sessionStillMatches(binding) && await db.firebase_outbox.get(operation.sequence)) await db.firebase_conflicts.put(conflict)
        })
        for (const key of operation.keys) blocked.add(key)
        continue
      }

      const confirmed = (await cloud.readRecords(operation.keys)).filter(Boolean)
      await finishOperation(binding, operation, confirmed)
      pushed += changes.length
    }

    const pendingCascades = await db.firebase_records.where('cascadePending').equals(1).toArray()
    let cascading = false
    for (const book of pendingCascades) {
      if (!(await sessionStillMatches(binding))) break
      let more = false
      for (let batch = 0; batch < 10; batch++) {
        more = await cloud.cascade(book)
        if (!more) break
      }
      cascading ||= more
    }
    return { pushed, issues, cascading }
  })
}

export function resolveFirebaseConflict(cloud, binding, id, choice) {
  return withDrainLock(async () => {
    const operation = await db.firebase_outbox.where('id').equals(id).first()
    const previous = await db.firebase_conflicts.get(id)
    if (!operation || !previous || !(await sessionStillMatches(binding))) return false
    const latest = await conflictDetails(cloud, operation, previous.reason)
    const signature = conflict => JSON.stringify(conflict.records.map(record => [record.key, record.remote?.revision, record.local?.row, record.local?.deleted]))
    if (signature(previous) !== signature(latest)) {
      await db.firebase_conflicts.put(latest)
      return false
    }
    if (choice === 'local' && !latest.canApply) return false

    const applied = await withTrackingSuspended(() => localTransaction(async () => {
      if (!(await sessionStillMatches(binding))) return false
      const { keys, related } = await relatedOperations(operation)
      const localDrafts = new Map()
      for (const entry of related) for (const change of entry.changes) localDrafts.set(change.key, change)
      if (keys.length !== latest.records.filter(record => record.local).length || keys.some(key =>
        JSON.stringify(localDrafts.get(key)) !== JSON.stringify(latest.records.find(record => record.key === key)?.local))) return false
      const cached = await db.firebase_records.bulkGet(latest.records.map(record => record.key))
      if (cached.some((record, index) => (record?.revision ?? 0) > (latest.records[index].remote?.revision ?? 0))) return false
      const remotes = latest.records.map(record => record.remote).filter(Boolean)
      await applyRecords(remotes)
      await db.firebase_outbox.bulkDelete(related.map(entry => entry.sequence))
      await db.firebase_conflicts.bulkDelete(related.map(entry => entry.id))

      if (choice === 'remote') {
        for (const key of keys) {
          const remote = await db.firebase_records.get(key)
          if (remote) await materialize(remote)
          else {
            const change = localDrafts.get(key)
            await db[change.table].delete(change.id)
          }
        }
        return true
      }

      const bases = new Map(latest.records.map(record => [record.key, record.remote?.revision ?? 0]))
      const competing = operation.changes.find(change => change.table === 'budgets' && !change.deleted)
      const contender = latest.records.find(record => record.key === previous.reason.budgetWinner)?.remote
      const winner = contender && !contender.deleted && competing && budgetKey(contender.payload) === budgetKey(competing.row) ? contender : null
      if (winner) await db.budgets.delete(competing.id)
      for (const entry of related) {
        const changes = entry.changes.map(change => {
          if (!winner || change.key !== competing.key) return change
          return { ...change, key: winner.key, id: winner.id, row: change.row && { ...change.row, id: winner.id } }
        })
        await enqueueOperation(changes, entry.guard, bases)
        for (const change of changes) {
          bases.set(change.key, (bases.get(change.key) ?? 0) + 1)
          if (change.deleted) await db[change.table].delete(change.id)
          else await db[change.table].put(change.row)
        }
      }
      return true
    }))
    if (!applied && await sessionStillMatches(binding)) await db.firebase_conflicts.put(await conflictDetails(cloud, operation, previous.reason))
    return applied
  })
}

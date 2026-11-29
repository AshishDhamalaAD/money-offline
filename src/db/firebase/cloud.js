import { initializeApp, getApps } from 'firebase/app'
import {
  collection, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer, getFirestore, limit,
  onSnapshot, query, runTransaction, serverTimestamp, where,
} from 'firebase/firestore'
import { budgetKey, ID_BLOCK_SIZE, recordKey, SCHEMA_VERSION, validateRemote, validId, WRITE_BATCH_SIZE } from './records'

export async function openFirebase(config, emulator) {
  const { connectAuthEmulator, getAuth, GoogleAuthProvider, linkWithPopup, onAuthStateChanged, signInWithPopup, signOut } = await import('firebase/auth')
  const name = `money:${[config.projectId, config.appId, config.authDomain, config.apiKey].join('|')}`
  const existing = getApps().find(app => app.name === name)
  const app = existing || initializeApp(config, name)
  const auth = getAuth(app)
  const firestore = getFirestore(app)
  if (emulator && !existing) {
    connectAuthEmulator(auth, `http://${emulator.host}:${emulator.authPort}`, { disableWarnings: true })
    connectFirestoreEmulator(firestore, emulator.host, emulator.firestorePort)
  }
  const googleProvider = () => {
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account' })
    return provider
  }
  return {
    config,
    ready: () => auth.authStateReady(),
    user: () => auth.currentUser,
    watchAuth: callback => onAuthStateChanged(auth, callback),
    signIn: () => signInWithPopup(auth, googleProvider()),
    linkGoogle: () => linkWithPopup(auth.currentUser, googleProvider()),
    signOut: () => signOut(auth),
    ledger(uid) {
      if (auth.currentUser?.uid !== uid) throw new Error('Sign in to the Firebase account for this ledger.')
      return createLedger(firestore, uid)
    },
  }
}

function createLedger(firestore, uid) {
  const root = doc(firestore, 'users', uid)
  const marker = doc(root, 'sync', 'ledger')
  const records = collection(root, 'records')
  const row = key => doc(records, key)
  const budgets = key => doc(root, 'budgetKeys', key)

  function decode(snapshot) {
    return snapshot.exists() ? validateRemote(snapshot.id, snapshot.data()) : null
  }

  function document(change, revision, operationId) {
    const envelope = { schemaVersion: SCHEMA_VERSION, table: change.table, id: change.id, bookId: change.bookId,
      revision, operationId, updatedAt: serverTimestamp(), deleted: change.deleted }
    if (change.deleted && change.table === 'books') envelope.cascadePending = true
    if (!change.deleted) envelope.payload = change.payload
    return envelope
  }

  const readState = async () => (await getDocFromServer(marker)).data() ?? null
  const readRecords = async keys => (await Promise.all([...new Set(keys)].map(key => getDocFromServer(row(key))))).map(decode)

  async function beginImport(migration) {
    if (!(await readState()) && !(await getDocsFromServer(query(records, limit(1)))).empty) {
      throw new Error('Firebase contains records without a migration marker. Use an empty Firebase project.')
    }
    return runTransaction(firestore, async tx => {
      const current = (await tx.get(marker)).data()
      if (current) {
        if (current.importId !== migration.id || !sameManifest(current.manifest, migration.manifest)) {
          throw new Error('This Firebase account already has a different ledger or an unfinished import on another device.')
        }
        return current
      }
      const next = { status: 'importing', importId: migration.id, manifest: migration.manifest,
        copied: 0, total: migration.total, nextId: migration.firstId }
      tx.set(marker, next)
      return next
    })
  }

  function copyBatch(migration, offset, batch) {
    return runTransaction(firestore, async tx => {
      const current = (await tx.get(marker)).data()
      if (current?.importId !== migration.id) throw new Error('The Firebase migration marker changed.')
      if (current.copied >= offset + batch.length) return current.copied
      if (current.status !== 'importing' || current.copied !== offset) throw new Error('Firebase migration progress changed. Resume the migration.')

      const index = new Map()
      const stored = await Promise.all(batch.map(change => tx.get(row(change.key))))
      const keys = [...new Set(batch.flatMap(change => change.table === 'budgets' ? budgetKey(change.payload) || [] : []))]
      const budgetEntries = await Promise.all(keys.map(key => tx.get(budgets(key))))
      keys.forEach((key, position) => index.set(key, budgetEntries[position].data()?.recordId ?? null))

      for (const [position, change] of batch.entries()) {
        if (stored[position].exists()) throw new Error(`Firebase already contains ${change.key} outside the import checkpoint.`)
        tx.set(row(change.key), document(change, 1, migration.id))
        const key = change.table === 'budgets' && budgetKey(change.payload)
        if (key && !index.get(key)) {
          tx.set(budgets(key), { recordId: change.id })
          index.set(key, change.id)
        }
      }
      const copied = offset + batch.length
      tx.update(marker, { copied })
      return copied
    })
  }

  function markReady(migration) {
    return runTransaction(firestore, async tx => {
      const current = (await tx.get(marker)).data()
      if (current?.importId !== migration.id || current.copied !== migration.total) {
        throw new Error('The Firebase copy is incomplete. Resume the migration.')
      }
      if (current.status !== 'ready') tx.update(marker, { status: 'ready' })
    })
  }

  function registerDevice(id) {
    const device = doc(root, 'devices', id)
    return runTransaction(firestore, async tx => {
      const current = (await tx.get(marker)).data()
      if (current?.status !== 'ready') throw new Error('The Firebase ledger has not finished migrating.')
      const previous = (await tx.get(device)).data()
      if (previous) return previous
      const start = current.nextId
      const end = start + ID_BLOCK_SIZE
      if (!validId(start) || !validId(end)) throw new Error('This ledger is out of available record IDs.')
      tx.update(marker, { nextId: end })
      tx.set(device, { start, end })
      return { start, end }
    })
  }

  async function push(operation) {
    const receipt = doc(root, 'operations', operation.id)
    return runTransaction(firestore, async tx => {
      if ((await tx.get(receipt)).exists()) return { acknowledged: true }

      const snapshots = await Promise.all(operation.changes.map(change => tx.get(row(change.key))))
      const current = snapshots.map(snapshot => snapshot.data())
      const recurring = operation.guard && current[operation.changes.findIndex(change => change.key === operation.guard.key)]
      if (operation.guard && (recurring?.deleted || !recurring?.payload?.active
        || recurring.payload.next_due_date !== operation.guard.dueDate)) {
        return { conflict: 'This recurring occurrence is no longer due. Its draft can be reviewed without posting a duplicate.' }
      }
      if (operation.changes.some((change, i) => (current[i]?.revision ?? 0) !== change.base)) {
        return { conflict: 'Another device changed this record.' }
      }
      if (operation.changes.some((change, i) => change.table === 'books' && !change.deleted && current[i]?.deleted)) {
        return { conflict: 'This book was deleted. Review the draft before creating a new book.' }
      }

      const parentIds = [...new Set(operation.changes.filter(change => !change.deleted && change.bookId).map(change => change.bookId))]
      const parents = await Promise.all(parentIds.map(id => tx.get(row(recordKey('books', id)))))
      const deletedParent = parents.find(parent => parent.data()?.deleted)
      if (deletedParent) return { conflict: 'The book for this record was deleted.', related: [deletedParent.id] }

      const budgetChanges = operation.changes.flatMap((change, i) => {
        if (change.table !== 'budgets') return []
        return [{ change, before: budgetKey(current[i]?.payload), after: budgetKey(change.payload) }]
      })
      const keys = [...new Set(budgetChanges.flatMap(item => [item.before, item.after]).filter(Boolean))]
      const budgetEntries = await Promise.all(keys.map(key => tx.get(budgets(key))))
      const index = new Map(keys.map((key, i) => [key, budgetEntries[i].data()?.recordId ?? null]))
      for (const { change, before, after } of budgetChanges) {
        const winner = after && index.get(after)
        if (winner && winner !== change.id && before !== after) {
          return { conflict: 'Another device already added a budget for this category.', budgetWinner: recordKey('budgets', winner) }
        }
        if (before && before !== after && index.get(before) === change.id) index.set(before, null)
        if (after && !winner) index.set(after, change.id)
      }

      for (const change of operation.changes) tx.set(row(change.key), document(change, change.base + 1, operation.id))
      for (const [key, recordId] of index) tx.set(budgets(key), { recordId })
      tx.set(receipt, { committedAt: serverTimestamp() })
      return { acknowledged: true }
    })
  }

  async function cascade(book) {
    const descendants = await getDocsFromServer(query(records, where('bookId', '==', book.id), where('deleted', '==', false), limit(WRITE_BATCH_SIZE)))
    return runTransaction(firestore, async tx => {
      const parent = (await tx.get(row(book.key))).data()
      if (!parent?.cascadePending) return false
      if (descendants.empty) {
        tx.update(row(book.key), { cascadePending: false, revision: parent.revision + 1, updatedAt: serverTimestamp() })
        return false
      }
      const latest = await Promise.all(descendants.docs.map(child => tx.get(child.ref)))
      for (const snapshot of latest) {
        const child = snapshot.data()
        if (!child || child.deleted || child.bookId !== book.id) continue
        tx.set(snapshot.ref, document({ ...child, deleted: true }, child.revision + 1, parent.operationId))
      }
      return true
    })
  }

  return {
    readState, readRecords, beginImport, copyBatch, markReady, registerDevice, push, cascade,
    async readAll() { return (await getDocsFromServer(records)).docs.map(decode) },
    listen(next, fail) {
      let confirmed = false
      return onSnapshot(records, { includeMetadataChanges: true }, snapshot => {
        if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
          confirmed = false
          return
        }
        try {
          const docs = confirmed ? snapshot.docChanges().map(change => {
            if (change.type === 'removed') throw new Error('A Firestore record was removed without a deletion marker.')
            return change.doc
          }) : snapshot.docs
          confirmed = true
          next(docs.map(decode))
        } catch (error) { fail(error) }
      }, fail)
    },
  }
}

export function sameManifest(a, b) {
  return Boolean(a && b && Object.keys(a).length === Object.keys(b).length
    && Object.keys(a).every(table => a[table]?.count === b[table]?.count && a[table]?.hash === b[table]?.hash))
}

import { SYNC_TABLES } from '@/db/sync/protocol'

export const SCHEMA_VERSION = 1
export const ID_BLOCK_SIZE = 1_000_000
export const WRITE_BATCH_SIZE = 8

export function recordKey(table, id) {
  return `${table}~${id}`
}

export function validId(id) {
  return Number.isSafeInteger(id) && id > 0
}

function normalize(value, depth = 0) {
  if (depth > 16) throw new Error('The record is nested too deeply.')
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number' && Number.isFinite(value)) return value === 0 ? 0 : value
  if (Array.isArray(value)) {
    if (value.some(Array.isArray)) throw new Error('Firestore does not support arrays directly nested inside arrays.')
    return Array.from(value, item => normalize(item === undefined ? null : item, depth + 1))
  }
  if (Object.getPrototypeOf(value ?? {}) === Object.prototype && value !== undefined) {
    return Object.fromEntries(Object.keys(value).sort().filter(key => value[key] !== undefined).map(key => {
      if (!key || /^__.*__$/.test(key)) throw new Error('The record contains an unsupported field name.')
      return [key, normalize(value[key], depth + 1)]
    }))
  }
  throw new Error('The record contains an unsupported value.')
}

export function absolutePhotoLink(value, endpoint) {
  if (typeof value !== 'string' || value.startsWith('local:')) return value
  if (/^https?:\/\//i.test(value)) {
    const existing = new URL(value)
    if (existing.username || existing.password) throw new Error('Replace the photo link that contains login credentials.')
    return value
  }
  if (!endpoint || !value || /^[a-z][a-z\d+.-]*:/i.test(value) || value.startsWith('//')) {
    throw new Error('Set the existing photo host or replace the unsupported photo link.')
  }
  const host = new URL(endpoint, globalThis.location?.origin)
  if (!['https:', 'http:'].includes(host.protocol) || host.username || host.password) throw new Error('Enter a valid HTTP or HTTPS photo host.')
  const path = value.replace(/^\/+/, '')
  const prefix = `${host.origin}${host.pathname.replace(/\/+$/, '')}`
  return `${prefix}/${path.startsWith('storage/') ? path : `storage/${path}`}`
}

export function recordPayload(table, row, endpoint) {
  try {
    if (!SYNC_TABLES.includes(table) || !validId(row.id)) throw new Error('The record needs a positive safe-integer ID.')
    const { id, sync_status, ...fields } = row
    if (Array.isArray(fields.attachments)) fields.attachments = fields.attachments.map(link => absolutePhotoLink(link, endpoint))
    const payload = normalize(fields)
    // Leave room for Firestore's field and document overhead.
    if (new TextEncoder().encode(JSON.stringify(payload)).length > 850_000) throw new Error('The record is too large for Firestore.')
    return payload
  } catch (error) {
    throw new Error(`${table} #${row.id}: ${error.message}`)
  }
}

export function validateRemote(key, record) {
  if (!record || !SYNC_TABLES.includes(record.table) || !validId(record.id) || key !== recordKey(record.table, record.id)
    || record.schemaVersion !== SCHEMA_VERSION || !validId(record.revision) || typeof record.deleted !== 'boolean'
    || (record.bookId !== null && !validId(record.bookId)) || typeof record.operationId !== 'string'
    || !Number.isFinite(record.updatedAt?.toMillis?.())
    || (!record.deleted && (!record.payload || Object.hasOwn(record.payload, 'id') || Object.hasOwn(record.payload, 'sync_status')))) {
    throw new Error(`Firebase record ${key} is incompatible with this version of Money.`)
  }
  if (!record.deleted && hasLocalPhotos(recordPayload(record.table, { ...record.payload, id: record.id }))) {
    throw new Error(`Firebase record ${key} contains a local photo reference.`)
  }
  // Store plain data in IndexedDB, independent of the Firebase Timestamp class.
  return { ...record, key, updatedAt: record.updatedAt?.toMillis?.() ?? 0 }
}

export function hasLocalPhotos(payload) {
  return Array.isArray(payload?.attachments) && payload.attachments.some(link => typeof link === 'string' && link.startsWith('local:'))
}

export function budgetKey(payload) {
  if (!validId(payload?.book_id) || !validId(payload?.category_id)) return null
  return `${payload.book_id}~${payload.category_id}`
}

export async function manifestOf(records) {
  const compare = (a, b) => a.id - b.id
  return Object.fromEntries(await Promise.all(SYNC_TABLES.map(async table => {
    const rows = records.filter(record => record.table === table && !record.deleted).sort(compare)
    const json = JSON.stringify(rows.map(({ id, payload }) => [id, normalize(payload)]))
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json))
    const hash = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')
    return [table, { count: rows.length, hash }]
  })))
}

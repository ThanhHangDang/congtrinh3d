import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { pbkdf2 } from '@noble/hashes/pbkdf2.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, hexToBytes, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js'
import type { El, Grid, Level } from './model'

let SQL: SqlJsStatic | undefined
const EDITABLE = ['code', 'section', 'length', 'width', 'height', 'weight', 'weight_manual', 'produced_on', 'erected_on', 'note'] as const
export type Patch = Partial<Pick<El, (typeof EDITABLE)[number]>>

export class Store {
  els: El[]; levels: Level[]; grids: Grid[]; meta: Record<string, string>
  private constructor(private db: Database, public name: string) {
    this.meta = Object.fromEntries(this.rows('SELECT key,value FROM meta').map(r => [r.key, r.value ?? '']))
    if (this.meta.schema !== '1') throw new Error('Phiên bản file db không được hỗ trợ.')
    this.levels = this.rows('SELECT * FROM levels ORDER BY ord') as Level[]
    this.grids = this.rows('SELECT * FROM grids') as Grid[]
    this.els = this.rows('SELECT * FROM elements').map(r => ({ ...r, outline: JSON.parse(r.outline) })) as El[]
  }
  static async open(data: Uint8Array, name: string) {
    if (new TextDecoder().decode(data.slice(0, 15)) !== 'SQLite format 3') throw new Error('Đây không phải file db của công trình.')
    SQL ??= await initSqlJs({ locateFile: () => wasmUrl })
    const db = new SQL.Database(data)
    try { return new Store(db, name) } catch (e) {
      db.close()
      throw e instanceof Error && e.message.startsWith('Phiên bản') ? e : new Error('File db bị hỏng hoặc không đúng cấu trúc công trình.')
    }
  }
  get cure() { const n = parseInt(this.meta.cure_days); return Number.isFinite(n) ? n : 7 }
  /** Ma nha (AB, PB...), dung cho ten file va ban nhap. File AB dau tien chua co khoa nay. */
  get house() { return this.meta.house || 'AB' }
  private rows(sql: string, p: any[] = []): any[] {
    const s = this.db.prepare(sql); s.bind(p); const out = []
    while (s.step()) out.push(s.getAsObject()); s.free(); return out
  }
  setMeta(k: string, v: string) { this.db.run('INSERT OR REPLACE INTO meta VALUES(?,?)', [k, v]); this.meta[k] = v }
  /** Luu thay doi cho nhieu cau kien trong mot giao dich, co ghi lich su. Tra ve so cau kien thay doi. */
  update(changes: { el: El; patch: Patch }[]) {
    const at = new Date().toISOString(); let n = 0
    const todo = changes.map(({ el, patch }) => ({ el, set: EDITABLE.filter(k => k in patch && patch[k] !== el[k]).map(k => [k, patch[k] as any] as const) })).filter(t => t.set.length)
    this.db.run('BEGIN')
    try {
      for (const { el, set } of todo) {
        this.db.run(`UPDATE elements SET ${set.map(([k]) => `${k}=?`).join(',')},updated_at=? WHERE id=?`, [...set.map(([, v]) => v ?? null), at, el.id])
        for (const [k, v] of set) this.db.run('INSERT INTO history(element_id,at,field,old,new) VALUES(?,?,?,?,?)', [el.id, at, k, el[k] == null ? null : String(el[k]), v == null ? null : String(v)])
        n++
      }
      this.db.run('COMMIT')
    } catch (e) { this.db.run('ROLLBACK'); throw e }
    for (const { el, set } of todo) { for (const [k, v] of set) (el as any)[k] = v; el.updated_at = at }
    return n
  }
  history(id: string) { return this.rows('SELECT at,field,old,new FROM history WHERE element_id=? ORDER BY id DESC LIMIT 20', [id]) as { at: string; field: string; old: string | null; new: string | null }[] }
  bytes() { return this.db.export() }
  close() { this.db.close() }
  get hasPassword() { return !!this.meta.admin_hash }
  setPassword(pw: string) { const salt = randomBytes(16); this.setMeta('admin_hash', bytesToHex(salt) + ':' + bytesToHex(kdf(pw, salt))) }
  checkPassword(pw: string) { const [s, h] = this.meta.admin_hash.split(':'); return bytesToHex(kdf(pw, hexToBytes(s))) === h }
}
const kdf = (pw: string, salt: Uint8Array) => pbkdf2(sha256, utf8ToBytes(pw), salt, { c: 60000, dkLen: 32 })

// --- Ban nhap tu luu trong trinh duyet (IndexedDB)
export interface Draft { name: string; at: string; data: Uint8Array }
function idb<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((ok, no) => {
    const o = indexedDB.open('cong-trinh-3d', 1)
    o.onupgradeneeded = () => o.result.createObjectStore('draft')
    o.onerror = () => no(o.error)
    o.onsuccess = () => {
      const t = o.result.transaction('draft', mode), r = f(t.objectStore('draft'))
      t.oncomplete = () => { o.result.close(); ok(r.result) }
      t.onerror = t.onabort = () => { o.result.close(); no(t.error) }
    }
  })
}
// moi nha mot ban nhap rieng, de sua nha nay khong de mat ban dang sua do cua nha kia
export const saveDraft = (key: string, d: Draft) => idb('readwrite', s => s.put(d, key))
export const loadDrafts = async () => { const [k, v] = await Promise.all([idb('readonly', s => s.getAllKeys()), idb<Draft[]>('readonly', s => s.getAll())]); return v.map((d, i) => ({ ...d, key: String(k[i]) })) }
export const clearDraft = (key: string) => idb('readwrite', s => s.delete(key))

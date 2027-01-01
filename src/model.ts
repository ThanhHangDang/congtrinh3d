export type Kind = 'column' | 'beam' | 'slab'
export type Status = 'none' | 'made' | 'ready' | 'built'
export interface El {
  id: string; type: Kind; code: string; old_code: string | null; level: string; zone: number; grid: string; section: string
  length: number; width: number; height: number; volume: number; weight: number; weight_manual: number
  z0: number; z1: number; outline: [number, number][]; produced_on: string | null; erected_on: string | null; note: string; updated_at: string | null
}
export interface Level { id: string; name: string; elevation: number; ord: number }
export interface Grid { name: string; axis: 'x' | 'y'; pos: number }

export const KIND: Record<Kind, string> = { column: 'Cột', beam: 'Dầm', slab: 'Sàn' }
export const STATUS: Record<Status, { name: string; color: string }> = {
  none: { name: 'Chưa sản xuất', color: '#b9bfc4' },
  made: { name: 'Đã sản xuất', color: '#e8a317' },
  ready: { name: 'Có thể xuất xưởng', color: '#2478c7' },
  built: { name: 'Đã lắp dựng', color: '#2f9e5b' },
}
export const ORDER: Status[] = ['none', 'made', 'ready', 'built']

/** Ngay theo gio may, dang YYYY-MM-DD */
export function today(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const num = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5 }
export const daysBetween = (a: string, b: string) => num(b) - num(a)
export const addDays = (s: string, n: number) => new Date((num(s) + n) * 864e5).toISOString().slice(0, 10)
export const vnDate = (s: string | null) => s ? s.slice(0, 10).split('-').reverse().join('/') : '—'

export function statusOf(e: Pick<El, 'produced_on' | 'erected_on'>, cure: number, now = today()): Status {
  if (e.erected_on) return 'built'
  if (!e.produced_on) return 'none'
  return daysBetween(e.produced_on, now) >= cure ? 'ready' : 'made'
}
/** Tra ve loi neu bo ngay khong hop le */
export function checkDates(made: string | null, built: string | null, now = today()): string | null {
  if (built && !made) return 'Cần có ngày sản xuất trước khi ghi ngày lắp dựng.'
  if (made && made > now) return 'Ngày sản xuất không được ở tương lai.'
  if (built && built > now) return 'Ngày lắp dựng không được ở tương lai.'
  if (made && built && built < made) return 'Ngày lắp dựng phải sau ngày sản xuất.'
  return null
}

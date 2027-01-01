import './style.css'
import { KIND, ORDER, STATUS, addDays, checkDates, daysBetween, statusOf, today, vnDate, type El, type Kind, type Status } from './model'
import { Scene3D } from './scene'
import { Store, clearDraft, loadDrafts, saveDraft, type Patch } from './store'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const n0 = (v: number) => Math.round(v).toLocaleString('vi-VN')
const tons = (kg: number) => (kg / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' tấn'
const lvl = (mm: number) => (mm < 0 ? '−' : '+') + (Math.abs(mm) / 1000).toFixed(3)
const FIELD: Record<string, string> = { code: 'Mã', section: 'Tiết diện', length: 'Dài', width: 'Rộng', height: 'Cao', weight: 'Trọng lượng', produced_on: 'Ngày sản xuất', erected_on: 'Ngày lắp dựng', note: 'Ghi chú' }

let store: Store | null = null, scene: Scene3D, admin = false, dirty = false, day = today(), draftKey = ''
const sel = new Set<string>(), byId = new Map<string, El>(), kinds = new Set<Kind>(['column', 'beam', 'slab']), statuses = new Set<Status>(ORDER)
let visible = new Set<string>()
const hiddenLv = new Set<string>(), levelsOf = new Map<string, string[]>() // tang dang an; cac tang cua tung cau kien
const st = (e: El) => statusOf(e, store!.cure, day)

let toastT = 0
function toast(m: string) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = window.setTimeout(() => { t.hidden = true }, 4500) }

// ---------- Mo file
async function open(data: Uint8Array, name: string, draft = '') {
  if (dirty && !confirm('Có thay đổi chưa xuất ra file. Mở file khác sẽ bỏ các thay đổi này. Tiếp tục?')) return
  let s: Store
  try { s = await Store.open(data, name) } catch (e) { toast((e as Error).message); return }
  store?.close(); store = s; admin = false; dirty = !!draft; draftKey = draft || s.house; day = today(); sel.clear(); byId.clear(); for (const e of s.els) byId.set(e.id, e)
  $('fLevel').innerHTML = s.levels.filter(l => l.ord > 0).sort((a, b) => b.ord - a.ord).map(l => `<div class="lv"><label><input type="checkbox" data-l="${esc(l.id)}"> ${esc(l.name)}${l.name.startsWith('Cao') ? '' : ` <small>+${(l.elevation / 1000).toFixed(3)}</small>`}</label><button data-only="${esc(l.id)}" aria-label="Chỉ hiện ${esc(l.name)}">Chỉ tầng này</button></div>`).join('')
  levelsOf.clear(); for (const e of s.els) levelsOf.set(e.id, findLevels(e, s))
  $('fZone').innerHTML = '<option value="">Tất cả</option>' + zones(s).map(([z, t]) => `<option value="${z}">${esc(t)}</option>`).join('')
  $('toast').hidden = true; $('drop').hidden = true; $('left').hidden = false; $('btnAdmin').hidden = false
  resetFilter(); scene.load(s.els, s.grids, s.levels); refresh(); scene.view('iso')
}
async function openFile(f?: File) { if (f) await open(new Uint8Array(await f.arrayBuffer()), f.name) }

// ---------- Loc va thong ke
/** Ten khu vuc kem khoang truc, tinh tu vi tri cau kien */
function zones(s: Store): [number, string][] {
  const xs = s.grids.filter(g => g.axis === 'x').sort((a, b) => a.pos - b.pos), near = (x: number) => xs.reduce((a, g) => Math.abs(g.pos - x) < Math.abs(a.pos - x) ? g : a).name, r = new Map<number, [number, number]>()
  for (const e of s.els) { const v = r.get(e.zone) ?? [Infinity, -Infinity]; for (const [x] of e.outline) { v[0] = Math.min(v[0], x); v[1] = Math.max(v[1], x) } r.set(e.zone, v) }
  return [...r].sort((a, b) => a[0] - b[0]).map(([z, [a, b]]) => [z, xs.length ? `Zone ${z} (trục ${near(a)}–${near(b)})` : `Zone ${z}`])
}
function resetFilter() {
  for (const k of Object.keys(KIND) as Kind[]) kinds.add(k); for (const s of ORDER) statuses.add(s)
  hiddenLv.clear(); for (const i of ['fZone', 'fText']) $<HTMLInputElement>(i).value = ''
}
/** Cac tang ma cau kien thuoc ve; cot cao nhieu tang thuoc moi tang no di qua */
function findLevels(e: El, s: Store): string[] {
  const ls = s.levels.filter(l => l.ord > 0), own = ls.some(l => l.id === e.level) ? e.level : ls.reduce((a, l) => l.ord < a.ord ? l : a).id
  if (e.type !== 'column') return [own]
  const r = ls.filter(l => e.z0 < l.elevation - 500 && e.z1 > (s.levels.find(x => x.ord === l.ord - 1)?.elevation ?? -1e9) + 500).map(l => l.id) // cot nam trong khoang tang ngay duoi san nay
  return r.length ? r : [own]
}
/** Tim theo ma; khong khop giua chung chu cai (tim C1.1 khong ra HC1.1) */
function match(s: string, q: string) {
  for (let i = s.indexOf(q); i >= 0; i = s.indexOf(q, i + 1)) if (!i || !/[a-z]/.test(s[i - 1]) || !/[a-z]/.test(q[0])) return true
  return false
}
function refresh() {
  if (!store) return
  const zone = $<HTMLSelectElement>('fZone').value, q = $<HTMLInputElement>('fText').value.trim().toLowerCase()
  const base = store.els.filter(e => kinds.has(e.type) && levelsOf.get(e.id)!.some(l => !hiddenLv.has(l)) && (!zone || e.zone === +zone) && (!q || match(`${e.id} ${e.code} ${e.old_code ?? ''}`.toLowerCase(), q)))
  const agg = Object.fromEntries(ORDER.map(s => [s, { n: 0, kg: 0 }])) as Record<Status, { n: number; kg: number }>
  visible = new Set()
  for (const e of base) { const s = st(e); agg[s].n++; agg[s].kg += e.weight; if (statuses.has(s)) visible.add(e.id) }
  for (const id of [...sel]) if (!visible.has(id)) sel.delete(id)
  $('stats').innerHTML = ORDER.map(s => `<label><input type="checkbox" data-s="${s}" ${statuses.has(s) ? 'checked' : ''}><span class="dot" style="background:${STATUS[s].color}"></span><span>${STATUS[s].name}</span><span class="n" id="n-${s}">${n0(agg[s].n)}</span><small>${tons(agg[s].kg)}</small></label>`).join('')
  $('fType').innerHTML = (Object.keys(KIND) as Kind[]).map(k => `<label><input type="checkbox" data-k="${k}" ${kinds.has(k) ? 'checked' : ''}> ${KIND[k]}</label>`).join('')
  for (const c of $('fLevel').querySelectorAll<HTMLInputElement>('input')) c.checked = !hiddenLv.has(c.dataset.l!)
  $('project').textContent = store.meta.project || 'Công trình'
  const ex = store.meta.exported_at
  $('fileInfo').textContent = `${store.name} · ${ex ? 'xuất lúc ' + new Date(ex).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : 'file gốc từ bản vẽ, chưa cập nhật tiến độ'}${dirty ? ' · có thay đổi chưa xuất' : ''}`
  $('btnAdmin').textContent = admin ? 'Thoát quản trị' : 'Quản trị'; $('btnExport').hidden = !admin; $('btnSelAll').hidden = !admin
  scene.refresh(id => st(byId.get(id)!), visible, sel); panel()
}

// ---------- Bang thong tin
const badge = (s: Status) => `<div class="badge"><span class="dot" style="background:${STATUS[s].color}"></span>${STATUS[s].name}</div>`
function info(e: El) {
  const s = st(e), lv = store!.levels.find(l => l.id === e.level)?.name
  const r: [string, string][] = [['Loại', KIND[e.type]], ['Vị trí', `${lv}, trục ${e.grid}`], ['Khu vực', `Zone ${e.zone}`], ['Cao độ', `${lvl(e.z0)} → ${lvl(e.z1)}`], ['Tiết diện', e.section], ['Dài × rộng × cao', `${n0(e.length)} × ${n0(e.width)} × ${n0(e.height)} mm`], ['Trọng lượng', `${n0(e.weight)} kg${e.weight_manual ? '' : ' (ước tính)'}`], ['Ngày sản xuất', vnDate(e.produced_on)]]
  if (s === 'made') r.push(['Xuất xưởng từ', vnDate(addDays(e.produced_on!, store!.cure))])
  r.push(['Ngày lắp dựng', vnDate(e.erected_on)]); if (e.old_code) r.push(['Mã cũ', e.old_code]); if (e.note) r.push(['Ghi chú', e.note])
  return `<dl>${r.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl>`
}
function statusForm(list: El[]) {
  const one = list.length === 1 ? list[0] : null, cur = one ? (one.erected_on ? 'built' : one.produced_on ? 'made' : 'none') : ''
  const opt = (v: string, t: string) => `<label><input type="radio" name="st" value="${v}" ${cur === v ? 'checked' : ''}>${t}</label>`
  return `<div class="seg" role="radiogroup" aria-label="Trạng thái">${opt('none', 'Chưa sản xuất')}${opt('made', 'Đã sản xuất')}${opt('built', 'Đã lắp dựng')}</div>
  <div class="two"><label id="lMade">Ngày sản xuất<input type="date" name="made" max="${day}" value="${esc(one?.produced_on)}"></label><label id="lBuilt">Ngày lắp dựng<input type="date" name="built" max="${day}" value="${esc(one?.erected_on)}"></label></div>
  ${one ? '' : '<p class="hint" id="hBulk"></p>'}`
}
function panel() {
  const p = $('right'), list = [...sel].map(i => byId.get(i)!); p.hidden = !list.length; if (!list.length) return
  const one = list.length === 1 ? list[0] : null, x = '<button class="x" id="pX" aria-label="Đóng">×</button>'
  let h = one ? `<div class="head"><h3>${esc(one.code)}</h3>${x}</div><div class="hint">${esc(one.id)}</div>${badge(st(one))}${info(one)}`
    : `<div class="head"><h3>${n0(list.length)} cấu kiện</h3>${x}</div><p>Tổng ${tons(list.reduce((a, e) => a + e.weight, 0))}</p>`
  if (admin) {
    h += `<form id="ed"><h2>Cập nhật</h2>${statusForm(list)}`
    if (one) h += `<details><summary>Sửa mã, kích thước, trọng lượng</summary><div style="display:grid;gap:10px;margin-top:8px"><div class="two"><label>Mã<input name="code" value="${esc(one.code)}" required></label><label>Tiết diện<input name="section" value="${esc(one.section)}"></label></div>
      <div class="two"><label>Dài (mm)<input name="length" type="number" min="1" step="any" value="${one.length}" required></label><label>Rộng (mm)<input name="width" type="number" min="1" step="any" value="${one.width}" required></label></div>
      <div class="two"><label>Cao đúc sẵn (mm)<input name="height" type="number" min="1" step="any" value="${one.height}" required></label><label>Trọng lượng (kg)<input name="weight" type="number" min="0" step="any" value="${one.weight}" required></label></div><p class="hint">Sửa kích thước chỉ đổi thông tin, hình 3D giữ theo bản vẽ.</p></div></details>
      <label>Ghi chú<textarea name="note" rows="2">${esc(one.note)}</textarea></label>`
    h += `<p class="err" id="edErr" role="alert" hidden></p><button class="primary">Lưu${one ? '' : ` cho ${n0(list.length)} cấu kiện`}</button></form>`
    if (one) { h += `<p><button id="same">Chọn tất cả mã ${esc(one.code)} đang hiện</button></p><p class="hint">Giữ Ctrl và bấm để chọn thêm cấu kiện.</p>` }
    if (one) { const hs = store!.history(one.id).filter(v => FIELD[v.field]); if (hs.length) h += `<details><summary>Lịch sử sửa (${hs.length})</summary><ul class="hist">${hs.map(v => `<li>${new Date(v.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}: ${FIELD[v.field]} ${esc(show(v.field, v.old))} → ${esc(show(v.field, v.new))}</li>`).join('')}</ul></details>` }
  }
  p.innerHTML = h
  $('pX').onclick = () => { sel.clear(); refresh() }
  if (admin) bindForm(list, one)
}
const show = (f: string, v: string | null) => !v ? 'trống' : f.endsWith('_on') ? vnDate(v) : v
function bindForm(list: El[], one: El | null) {
  const f = $<HTMLFormElement>('ed'), g = (n: string) => f.elements.namedItem(n) as HTMLInputElement, stv = () => (f.elements.namedItem('st') as RadioNodeList).value
  const sync = (init = false) => {
    const v = stv(); $('lMade').hidden = v !== 'made' && v !== 'built'; $('lBuilt').hidden = v !== 'built'
    if (!init) { if (v === 'made' && !g('made').value) g('made').value = day; if (v === 'built') { if (!g('built').value) g('built').value = day; if (!one && list.every(e => e.produced_on)) g('made').value = '' } }
    if (!one) $('hBulk').textContent = v === 'built' ? 'Để trống ngày sản xuất nếu muốn giữ ngày đã ghi của từng cấu kiện.' : v === 'made' ? 'Cấu kiện đã lắp dựng sẽ trở về đã sản xuất.' : ''
  }
  sync(true); f.querySelectorAll('input[name=st]').forEach(i => i.addEventListener('change', () => sync()))
  const same = document.getElementById('same'); if (same && one) same.onclick = () => { for (const e of store!.els) if (e.code === one.code && visible.has(e.id)) sel.add(e.id); refresh() }
  f.onsubmit = ev => {
    ev.preventDefault(); const fail = (m: string) => { const e = $('edErr'); e.textContent = m; e.hidden = false }
    const v = stv(); if (!v) return fail('Hãy chọn trạng thái.')
    const ch: { el: El; patch: Patch }[] = []; let early = 0
    for (const el of list) {
      const made = v === 'none' ? null : g('made').value || (one ? null : el.produced_on), built = v === 'built' ? g('built').value || null : null
      if (v !== 'none' && !made) return fail(one ? 'Hãy nhập ngày sản xuất.' : `${el.id} chưa có ngày sản xuất, hãy nhập ngày.`)
      if (v === 'built' && !built) return fail('Hãy nhập ngày lắp dựng.')
      const er = checkDates(made, built, today()); if (er) return fail(one ? er : `${el.id}: ${er}`)
      if (made && built && daysBetween(made, built) < store!.cure) early++
      const patch: Patch = { produced_on: made, erected_on: built }
      if (one) {
        patch.code = g('code').value.trim(); patch.section = g('section').value.trim(); patch.note = g('note').value.trim()
        for (const k of ['length', 'width', 'height'] as const) patch[k] = +g(k).value
        const w = +g('weight').value; if (!patch.code) return fail('Mã không được để trống.')
        if (w !== el.weight) { patch.weight = w; patch.weight_manual = 1 }
        else if (!el.weight_manual) { const r = patch.length! * patch.width! * patch.height! / (el.length * el.width * el.height); if (r !== 1) patch.weight = Math.round(el.weight * r) }
      }
      ch.push({ el, patch })
    }
    if (early && !confirm(`${early} cấu kiện lắp dựng khi chưa đủ ${store!.cure} ngày sau sản xuất. Vẫn lưu?`)) return
    const n = store!.update(ch); if (n) changed(); refresh(); toast(n ? `Đã lưu ${n0(n)} cấu kiện. Nhớ xuất file db để gửi cho mọi người.` : 'Không có gì thay đổi.')
  }
}

// ---------- Quan tri
let draftT = 0
function changed() {
  dirty = true; clearTimeout(draftT)
  draftT = window.setTimeout(() => { if (store && dirty) saveDraft(draftKey, { name: store.name, at: new Date().toISOString(), data: store.bytes() }).catch(() => toast('Không tự lưu được bản nháp trong trình duyệt. Hãy xuất file thường xuyên.')) }, 600)
}
function dialog(html: string, onOk: (f: HTMLFormElement) => string | void) {
  const d = $<HTMLDialogElement>('dlg'); d.innerHTML = `<form>${html}<p class="err" role="alert" hidden></p><div class="row"><button type="button" data-c>Huỷ</button><button class="primary">Đồng ý</button></div></form>`
  const f = d.querySelector('form')!; f.querySelector<HTMLElement>('[data-c]')!.onclick = () => d.close()
  f.onsubmit = e => { e.preventDefault(); const m = onOk(f); if (m) { const p = f.querySelector<HTMLElement>('.err')!; p.textContent = m; p.hidden = false } else d.close() }
  d.showModal()
}
const val = (f: HTMLFormElement, n: string) => (f.elements.namedItem(n) as HTMLInputElement).value
function toggleAdmin() {
  if (!store) return
  if (admin) { admin = false; refresh(); return }
  if (store.hasPassword) dialog('<h2>Đăng nhập quản trị</h2><label>Mật khẩu<input type="password" name="p" required autocomplete="current-password"></label>', f => { if (!store!.checkPassword(val(f, 'p'))) return 'Mật khẩu không đúng.'; admin = true; refresh() })
  else dialog('<h2>Đặt mật khẩu quản trị</h2><p class="hint">File này chưa có mật khẩu. Mật khẩu được lưu (dạng mã hoá) trong file db và dùng cho các lần sau.</p><label>Mật khẩu mới<input type="password" name="p" minlength="6" required autocomplete="new-password"></label><label>Nhập lại<input type="password" name="q" required autocomplete="new-password"></label>', f => { if (val(f, 'p') !== val(f, 'q')) return 'Hai lần nhập không giống nhau.'; store!.setPassword(val(f, 'p')); admin = true; changed(); refresh() })
}
function exportDb() {
  if (!store) return
  const d = new Date(); store.setMeta('exported_at', d.toISOString())
  const name = `congtrinh-${store.house.replace(/[^\w-]/g, '')}-${today(d)}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}.db`
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([store.bytes() as BlobPart], { type: 'application/vnd.sqlite3' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  store.name = name; dirty = false; clearTimeout(draftT); clearDraft(draftKey).catch(() => {}); refresh(); toast(`Đã xuất ${name}`)
}

// ---------- Su kien
function init() {
  try { scene = new Scene3D($<HTMLCanvasElement>('canvas')) } catch { $('drop').innerHTML = '<div><h1>Không hiển thị được 3D</h1><p>Trình duyệt chưa bật WebGL. Hãy dùng Chrome hoặc Edge bản mới.</p></div>'; return }
  const file = $<HTMLInputElement>('file'); for (const b of ['btnOpen', 'btnOpen2']) $(b).onclick = () => file.click()
  file.onchange = () => { openFile(file.files?.[0]); file.value = '' }
  addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drag') }); addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag') })
  addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drag'); openFile(e.dataTransfer?.files[0]) })
  addEventListener('beforeunload', e => { if (dirty) e.preventDefault() })
  addEventListener('keydown', e => { if (e.key === 'Escape' && sel.size && !$<HTMLDialogElement>('dlg').open) { sel.clear(); refresh() } })
  $('btnAdmin').onclick = toggleAdmin; $('btnExport').onclick = exportDb
  $('stats').onchange = e => { const t = e.target as HTMLInputElement, s = t.dataset.s as Status; t.checked ? statuses.add(s) : statuses.delete(s); refresh() }
  $('fType').onchange = e => { const t = e.target as HTMLInputElement, k = t.dataset.k as Kind; t.checked ? kinds.add(k) : kinds.delete(k); refresh() }
  $('fLevel').onchange = e => { const t = e.target as HTMLInputElement, l = t.dataset.l!; t.checked ? hiddenLv.delete(l) : hiddenLv.add(l); refresh() }
  const setLevels = (on: (id: string) => boolean) => { for (const l of store!.levels) on(l.id) ? hiddenLv.delete(l.id) : hiddenLv.add(l.id); refresh() }
  $('fLevel').onclick = e => { const o = (e.target as HTMLElement).dataset.only; if (o) setLevels(l => l === o) }
  $('lvAll').onclick = () => setLevels(() => true); $('lvNone').onclick = () => setLevels(() => false)
  $('fZone').onchange = () => refresh(); let qT = 0; $('fText').oninput = () => { clearTimeout(qT); qT = window.setTimeout(refresh, 150) }
  $('oGhost').onchange = e => { scene.ghost = (e.target as HTMLInputElement).checked; refresh() }
  $('btnReset').onclick = () => { resetFilter(); refresh() }; $('btnSelAll').onclick = () => { for (const i of visible) sel.add(i); refresh() }
  $('viewBtns').onclick = e => { const v = (e.target as HTMLElement).dataset.v; if (v) scene.view(v) }
  const c = $('canvas'), tip = $('tip'); let dx = 0, dy = 0, down = false
  c.addEventListener('pointerdown', e => { dx = e.clientX; dy = e.clientY; down = true; tip.hidden = true })
  c.addEventListener('pointerup', e => {
    down = false; if (!store || e.button !== 0 || Math.hypot(e.clientX - dx, e.clientY - dy) > 5) return
    const id = scene.pick(e.clientX, e.clientY), multi = admin && (e.ctrlKey || e.metaKey || e.shiftKey)
    if (!multi) sel.clear(); if (id) { if (multi && sel.has(id)) sel.delete(id); else sel.add(id) } refresh()
  })
  let raf = 0
  c.addEventListener('pointermove', e => {
    if (!store || down || e.pointerType === 'touch' || raf) return
    raf = requestAnimationFrame(() => {
      raf = 0; if (down) return; const id = scene.pick(e.clientX, e.clientY); scene.hover(id); tip.hidden = !id; if (!id) return
      const el = byId.get(id)!, b = c.getBoundingClientRect()
      tip.innerHTML = `<b>${esc(el.code)}</b> · ${KIND[el.type]}<br>${n0(el.length)} × ${n0(el.width)} × ${n0(el.height)} mm<br>${n0(el.weight)} kg · ${STATUS[st(el)].name}`
      tip.style.left = Math.min(e.clientX - b.left + 14, b.width - tip.offsetWidth - 8) + 'px'; tip.style.top = Math.min(e.clientY - b.top + 14, b.height - tip.offsetHeight - 8) + 'px'
    })
  })
  c.addEventListener('pointerleave', () => { tip.hidden = true; scene.hover(null) })
  setInterval(() => { if (today() !== day) { day = today(); if (!document.getElementById('ed')) refresh() } }, 60000) // sang ngay moi: tinh lai trang thai
  loadDrafts().then(ds => { if (!store) for (const d of ds) { const b = document.createElement('button'); b.dataset.key = d.key; b.textContent = `Mở lại bản đang sửa dở${d.key === 'last' ? '' : ' nhà ' + d.key} (${new Date(d.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })})`; b.onclick = () => open(d.data, d.name, d.key); $('restore').append(b) } }).catch(() => {})
  if (import.meta.env.DEV) Object.assign(window, { __app: { scene, byId, sel } })
}
init()

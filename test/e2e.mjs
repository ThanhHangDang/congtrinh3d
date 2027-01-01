// npm test  - can Google Chrome; dung ban sao cua ../data/congtrinh-AB.db, khong sua file goc
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
const DB = resolve('../data/congtrinh-AB.db'), T = process.env.SHOTS || mkdtempSync(join(tmpdir(), 'ct3d-'))
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const srv = await createServer({ server: { port: 5199 }, logLevel: 'error' }); await srv.listen(); const URL_ = 'http://localhost:5199/'
const br = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] }), errs = []
let n = 0; const ok = m => { n++; console.log('  ok', m) }
const fresh = async (o = {}) => { const c = await br.newContext({ viewport: { width: 1440, height: 860 }, acceptDownloads: true, ...o }), p = await c.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.on('dialog', d => d.accept()); await p.goto(URL_); return p }
const load = async (p, f) => { await p.setInputFiles('#file', f); await p.waitForSelector('#left:not([hidden])') }
const cnt = async (p, s) => +(await p.textContent('#n-' + s)).replace(/\D/g, '')
const all = async p => Promise.all(['none', 'made', 'ready', 'built'].map(s => cnt(p, s)))
const clickEl = async (p, id, mod) => { const q = await p.evaluate(i => { const { scene } = window.__app; const c = scene.project(i); for (let r = 0; r < 60; r += 2) for (let a = 0; a < 6.3; a += .5) { const x = c.x + r * Math.cos(a), y = c.y + r * Math.sin(a); if (scene.pick(x, y) === i) return { x, y } } return null }, id); assert(q, 'khong bam duoc ' + id); if (mod) await p.keyboard.down(mod); await p.mouse.click(q.x, q.y); if (mod) await p.keyboard.up(mod); return q }
try {
  const bad = join(T, 'bad.db'); writeFileSync(bad, 'khong phai sqlite')
  let p = await fresh(); await p.setInputFiles('#file', bad); await p.waitForSelector('#toast:not([hidden])'); assert(await p.isHidden('#left')); ok('tu choi file sai')
  const t0 = Date.now(); await load(p, DB); console.log('  tai file', Date.now() - t0, 'ms'); assert.deepEqual(await all(p), [1576, 0, 0, 0]); ok('1576 cau kien')
  await p.waitForTimeout(500); await p.screenshot({ path: join(T, '1-goc.png') })
  const q = await clickEl(p, 'C6.1-A/04'); await p.mouse.move(q.x + 1, q.y); await p.waitForSelector('#tip:not([hidden])')
  assert.match(await p.textContent('#tip'), /C6\.1.*18\.540 × 650 × 650 mm.*19\.583 kg/s); ok('re chuot hien ma, kich thuoc, trong luong')
  assert.equal(await p.locator('#ed').count(), 0); assert(await p.isHidden('#btnExport')); ok('nguoi xem khong sua duoc')
  await p.fill('#fText', 'C1.1'); await p.waitForTimeout(300); assert.deepEqual(await all(p), [4, 0, 0, 0]); await p.fill('#fText', ''); await p.waitForTimeout(300); await clickEl(p, 'C6.1-A/04'); ok('tim C1.1 khong lan HC1.1')
  // quan tri
  await p.click('#btnAdmin'); await p.fill('[name=p]', 'matkhau1'); await p.fill('[name=q]', 'matkhau1'); await p.click('#dlg .primary'); await p.waitForSelector('#ed')
  await p.check('[name=st][value=made]'); await p.fill('[name=made]', iso(-7)); await p.click('#ed .primary'); assert.deepEqual(await all(p), [1575, 0, 1, 0]); ok('du 7 ngay -> co the xuat xuong')
  await p.fill('[name=made]', iso(-6)); await p.click('#ed .primary'); assert.deepEqual(await all(p), [1575, 1, 0, 0]); ok('6 ngay -> da san xuat')
  await p.check('[name=st][value=built]'); await p.fill('[name=built]', iso(-8)); await p.click('#ed .primary'); assert.match(await p.textContent('#edErr'), /sau ngày sản xuất/); ok('chan ngay lap truoc ngay san xuat')
  await p.fill('[name=made]', iso(-20)); await p.fill('[name=built]', iso(-1)); await p.fill('[name=note]', '<img src=x onerror=alert(1)>'); await p.click('#ed .primary'); assert.deepEqual(await all(p), [1575, 0, 0, 1]); assert.equal(await p.locator('#right img').count(), 0); ok('lap dung, ghi chu duoc loc HTML')
  await p.click('#ed details summary'); await p.fill('[name=weight]', '20000'); await p.click('#ed .primary'); assert.match(await p.textContent('#right dl'), /20\.000 kg(?! \(ước)/); ok('sua trong luong')
  // chon nhieu
  await p.selectOption('#fLevel', 'T3'); await p.fill('#fText', 'HC1.23'); await p.waitForTimeout(300); const k = (await all(p)).reduce((a, b) => a + b); await p.click('#btnSelAll'); await p.check('[name=st][value=made]'); await p.fill('[name=made]', iso(-3)); await p.click('#ed .primary'); assert.equal(await cnt(p, 'made'), k); ok(`cap nhat cung luc ${k} tam san`)
  await p.click('#btnReset'); await p.click('#pX'); await clickEl(p, 'C7.1-B/04'); await clickEl(p, 'C7.1-C/04', 'Control'); assert.match(await p.textContent('#right h3'), /2 cấu kiện/); ok('Ctrl + bam chon nhieu')
  // cac trang thai khac de chup hinh
  for (const [t, a, b] of [['T2-', -40, -12], ['T3-BB', -30, -5], ['C7', -45, null], ['T3-BY', -9, null], ['T4-B', -4, null]]) { if (await p.isVisible('#pX')) await p.click('#pX'); await p.fill('#fText', t); await p.waitForTimeout(250); await p.click('#btnSelAll'); await p.check(`[name=st][value=${b === null ? 'made' : 'built'}]`); await p.fill('[name=made]', iso(a)); if (b !== null) await p.fill('[name=built]', iso(b)); await p.click('#ed .primary') }
  await p.fill('#fText', ''); await p.waitForTimeout(700); if (await p.isVisible('#pX')) await p.click('#pX'); await clickEl(p, 'C7.1-B/04'); const want = await all(p); await p.screenshot({ path: join(T, '2-admin.png') })
  // ban nhap
  await p.waitForTimeout(900); const p2 = await p.context().newPage(); p2.on('pageerror', e => errs.push(e.message)); await p2.goto(URL_); await p2.click('#restore button[data-key=AB]'); await p2.waitForSelector('#left:not([hidden])'); assert.deepEqual(await all(p2), want); ok('mo lai ban sua do'); await p2.close({ runBeforeUnload: false })
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#btnExport')]); const out = join(T, dl.suggestedFilename()); await dl.saveAs(out); assert.match(dl.suggestedFilename(), /^congtrinh-AB-.*\.db$/); ok('xuat ' + dl.suggestedFilename())
  // nguoi xem
  const v = await fresh(); await load(v, out); assert.deepEqual(await all(v), want); assert(await v.isHidden('#btnExport')); ok('nguoi xem mo file: dung trang thai')
  await v.check('#oGhost'); await v.waitForTimeout(400); await v.screenshot({ path: join(T, '3-xem-mo.png') }); await v.uncheck('#oGhost'); await v.selectOption('#fLevel', 'T3'); await v.click('[data-v=top]'); await v.waitForTimeout(400); await v.screenshot({ path: join(T, '4-tang3.png') })
  await v.click('#btnAdmin'); await v.fill('[name=p]', 'sai-mat-khau'); await v.click('#dlg .primary'); assert.match(await v.textContent('#dlg .err'), /không đúng/); assert(await v.isHidden('#btnExport')); ok('sai mat khau bi tu choi')
  const m = await fresh({ viewport: { width: 390, height: 800 } }); await load(m, out); await m.waitForTimeout(400); assert(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await m.screenshot({ path: join(T, '5-dienthoai.png') }); ok('dien thoai khong tran ngang')
  assert.deepEqual(errs, []); ok('khong co loi console'); console.log(`DAT ${n} kiem tra. Anh: ${T}`)
} catch (e) { console.error('HONG:', e.message, errs); process.exitCode = 1 } finally { await br.close(); await srv.close() }

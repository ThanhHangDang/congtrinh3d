// Kiem tra nha PB va viec giu ban nhap rieng cho tung nha. Dung ban sao, khong sua file goc
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
const PB = resolve('../data/congtrinh-PB-truc-A-K.db'), AB = resolve('../data/congtrinh-AB.db'), T = process.env.SHOTS || mkdtempSync(join(tmpdir(), 'ct3d-pb-'))
const srv = await createServer({ server: { port: 5198 }, cacheDir: 'node_modules/.vite-pb', logLevel: 'error' }); await srv.listen()
const br = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] }), errs = []; let n = 0; const ok = m => { n++; console.log('  ok', m) }
const ctx = await br.newContext({ viewport: { width: 1440, height: 860 }, acceptDownloads: true })
const page = async () => { const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.on('dialog', d => d.accept()); await p.goto('http://localhost:5198/'); return p }
const load = async (p, f) => { await p.setInputFiles('#file', f); await p.waitForSelector('#left:not([hidden])') }
const all = async p => Promise.all(['none', 'made', 'ready', 'built'].map(async s => +(await p.textContent('#n-' + s)).replace(/\D/g, '')))
const edit = async (p, code) => { await p.click('#btnAdmin'); await p.fill('[name=p]', 'matkhau1'); await p.fill('[name=q]', 'matkhau1'); await p.click('#dlg .primary'); await p.fill('#fText', code); await p.waitForTimeout(300); await p.click('#btnSelAll'); await p.check('[name=st][value=made]'); await p.click('#ed .primary'); await p.waitForTimeout(1200) }
try {
  let p = await page(); await load(p, PB); assert.equal((await all(p)).reduce((a, b) => a + b), 3544); ok('PB: 3544 cau kien')
  assert.match(await p.textContent('#project'), /PB1/); assert.deepEqual(await p.locator('#fZone option').allTextContents(), ['Tất cả', 'Zone 1 (trục A–D)', 'Zone 2 (trục D–G)', 'Zone 3 (trục G–K)']); ok('ten khu vuc theo truc')
  await p.waitForTimeout(500); await p.screenshot({ path: join(T, 'pb1.png') })
  const q = await p.evaluate(() => { const { scene } = window.__app, i = 'C4.1-A/07', c = scene.project(i); for (let r = 0; r < 80; r += 2) for (let a = 0; a < 6.3; a += .5) { const x = c.x + r * Math.cos(a), y = c.y + r * Math.sin(a); if (scene.pick(x, y) === i) return { x, y } } }); assert(q); await p.mouse.move(q.x, q.y); await p.waitForSelector('#tip:not([hidden])'); assert.match(await p.textContent('#tip'), /C4\.1.*16\.970 × 700 × 700 mm.*20\.788 kg/s); ok('re chuot cot C4.1')
  await p.fill('#fText', 'C1.1a'); await p.waitForTimeout(300); assert.deepEqual(await all(p), [9, 0, 0, 0]); await p.fill('#fText', ''); ok('cot duc hai dot a, b')
  await p.click('[data-only=T3]'); await p.click('[data-v=top]'); await p.waitForTimeout(400); await p.screenshot({ path: join(T, 'pb2-t3.png') })
  const sum = async () => (await all(p)).reduce((a, b) => a + b), only3 = await sum(); assert(only3 > 0 && only3 < 3544)
  await p.click('#lvNone'); assert.equal(await sum(), 0); await p.check('[data-l=T3]'); assert.equal(await sum(), only3); await p.check('[data-l=T5]'); assert(await sum() > only3)
  await p.click('#lvAll'); assert.equal(await sum(), 3544)
  const off = await p.evaluate(() => [...window.__app.byId.values()].filter(e => (e.type === 'column' ? e.z0 >= 8000 && e.z1 <= 13500 : e.level === 'T4')).length); await p.uncheck('[data-l=T4]'); assert.equal(3544 - await sum(), off); await p.click('[data-v=iso]'); await p.waitForTimeout(400); await p.screenshot({ path: join(T, 'pb6-an-t4.png') })
  await p.click('#btnReset'); assert.equal(await sum(), 3544); assert(await p.isChecked('[data-l=T4]')); ok(`an hien tung tang (T3: ${only3}, an T4 bot ${off})`)
  await edit(p, 'C9.1'); await p.close({ runBeforeUnload: false })
  p = await page(); await load(p, AB); await edit(p, 'C7.1'); await p.close({ runBeforeUnload: false })
  p = await page(); await p.waitForSelector('#restore button[data-key=AB]'); await p.waitForSelector('#restore button[data-key=PB]'); ok('hai ban nhap AB, PB cung con')
  await p.click('#restore button[data-key=PB]'); await p.waitForSelector('#left:not([hidden])'); assert.equal((await all(p))[1], 1)
  await p.click('#btnAdmin'); await p.fill('[name=p]', 'matkhau1'); await p.click('#dlg .primary'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#btnExport')]); assert.match(dl.suggestedFilename(), /^congtrinh-PB-.*\.db$/); await p.waitForTimeout(400); await p.close({ runBeforeUnload: false }); ok('xuat ' + dl.suggestedFilename())
  p = await page(); await p.waitForSelector('#restore button[data-key=AB]'); assert.equal(await p.locator('#restore button').count(), 1); ok('xuat PB chi xoa ban nhap PB')
  p = await page(); await load(p, resolve('../data/congtrinh-PB-truc-A-K-SX-2026-12-30.db')); const s = await all(p); assert.equal(s[0], 3544 - 604); assert.equal(s[3], 0); ok('file da nap san xuat: ' + s); await p.waitForTimeout(500); await p.screenshot({ path: join(T, 'pb3-sx.png') })
  await p.selectOption('#fZone', '3'); assert.equal((await all(p)).reduce((a, b) => a + b), 796); ok('Zone 3: 796 cau kien'); await p.waitForTimeout(500); await p.screenshot({ path: join(T, 'pb5-z3.png') })
  await p.fill('#fText', 'C8.1.2'); await p.waitForTimeout(300); assert.equal((await all(p)).reduce((a, b) => a + b), 1); await p.fill('#fText', ''); ok('cot C8.1.2')
  await p.selectOption('#fZone', '1'); await p.check('#oGhost'); await p.waitForTimeout(500); await p.screenshot({ path: join(T, 'pb4.png') })
  assert.deepEqual(errs, []); ok('khong co loi console'); console.log(`DAT ${n} kiem tra PB. Anh: ${T}`)
} catch (e) { console.error('HONG:', e.message, errs); process.exitCode = 1 } finally { await br.close(); await srv.close() }

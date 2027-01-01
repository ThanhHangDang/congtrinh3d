import * as THREE from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import { STATUS, type El, type Grid, type Level, type Status } from './model'

const M = 0.001 // mm -> m
/** CAD (x, y, cao do) -> three (x, cao do, -y) */
export class Scene3D {
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(40, 1, 1, 3000); private ctl: MapControls
  private root = new THREE.Group(); private deco = new THREE.Group(); private meshes = new Map<string, THREE.Mesh>(); private ray = new THREE.Raycaster()
  private mats: Record<string, THREE.Material>; private line = new THREE.LineBasicMaterial({ color: 0x1d2a33, transparent: true, opacity: 0.35 })
  private dirty = true; private box = new THREE.Box3(); private hoverId: string | null = null; private sel = new Set<string>(); private statusFn: (id: string) => Status = () => 'none'
  ghost = false

  constructor(private canvas: HTMLCanvasElement) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true }); this.r.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.scene.background = new THREE.Color('#eaeef1')
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8f9aa3, 2.2)); const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(-40, 80, 60); this.scene.add(sun, this.root, this.deco)
    const mk = (c: string, o = {}) => new THREE.MeshLambertMaterial({ color: c, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...o })
    this.mats = { ghost: mk(STATUS.none.color, { transparent: true, opacity: 0.12, depthWrite: false }), sel: mk('#d6336c'), }
    for (const k in STATUS) { const c = STATUS[k as Status].color; this.mats[k] = mk(c); this.mats[k + '!'] = mk(c, { emissive: '#ffffff', emissiveIntensity: 0.28 }) }
    this.ctl = new MapControls(this.cam, canvas); this.ctl.enableDamping = false; this.ctl.maxPolarAngle = Math.PI * 0.95; this.ctl.zoomToCursor = true
    this.ctl.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN }
    this.ctl.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }
    this.ctl.addEventListener('change', () => { this.dirty = true })
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!); this.resize()
    this.r.setAnimationLoop(() => { if (this.dirty) { this.dirty = false; this.r.render(this.scene, this.cam) } })
  }
  private resize() { const p = this.canvas.parentElement!; const w = p.clientWidth, h = p.clientHeight; if (!w || !h) return; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.dirty = true }
  private clear() {
    for (const g of [this.root, this.deco]) { g.traverse((o: any) => { o.geometry?.dispose(); if (o.isSprite) { o.material.map.dispose(); o.material.dispose() } }); g.clear() }
    this.meshes.clear(); this.sel.clear(); this.hoverId = null
  }
  load(els: El[], grids: Grid[], levels: Level[]) {
    this.clear()
    for (const e of els) {
      const s = new THREE.Shape(e.outline.map(([x, y]) => new THREE.Vector2(x * M, y * M)))
      const g = new THREE.ExtrudeGeometry(s, { depth: (e.z1 - e.z0) * M, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, e.z0 * M, 0)
      const m = new THREE.Mesh(g, this.mats.none); m.userData.id = e.id; m.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), this.line)); this.root.add(m); this.meshes.set(e.id, m)
    }
    this.box.setFromObject(this.root)
    const xs = grids.filter(g => g.axis === 'x'), ys = grids.filter(g => g.axis === 'y'), pts: number[] = [], [x0, x1] = [Math.min(...xs.map(g => g.pos)) - 4500, Math.max(...xs.map(g => g.pos)) + 3000], [y0, y1] = [Math.min(...ys.map(g => g.pos)) - 4500, Math.max(...ys.map(g => g.pos)) + 3000]
    for (const g of xs) { pts.push(g.pos * M, 0, -y0 * M, g.pos * M, 0, -y1 * M); this.deco.add(label(g.name, g.pos * M, 0, -(y0 - 1200) * M)) }
    for (const g of ys) { pts.push(x0 * M, 0, -g.pos * M, x1 * M, 0, -g.pos * M); this.deco.add(label(g.name, (x0 - (ys.some(o => o.pos < g.pos && g.pos - o.pos < 2500) ? 3200 : 1200)) * M, 0, -g.pos * M)) }
    for (const l of levels) this.deco.add(label(`${l.name.startsWith('Cao') ? '' : l.name + ' '}${l.elevation >= 0 ? '+' : ''}${(l.elevation / 1000).toFixed(3)}`, (x1 + 2500) * M, l.elevation * M, -y0 * M, true))
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    this.deco.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x7f8b94 })))
    this.view('iso')
  }
  private mat(id: string) { if (this.sel.has(id)) return this.mats.sel; const s = this.statusFn(id); if (id === this.hoverId) return this.mats[s + '!']; return this.ghost && s === 'none' ? this.mats.ghost : this.mats[s] }
  private paint(id: string) { const m = this.meshes.get(id); if (!m) return; m.material = this.mat(id); m.children[0].visible = m.material !== this.mats.ghost; this.dirty = true }
  refresh(status: (id: string) => Status, visible: Set<string>, sel: Set<string>) {
    this.statusFn = status; this.sel = sel; for (const [id, m] of this.meshes) { m.visible = visible.has(id); this.paint(id) }
    this.dirty = true
  }
  hover(id: string | null) { if (id === this.hoverId) return; const o = this.hoverId; this.hoverId = id; if (o) this.paint(o); if (id) this.paint(id) }
  pick(cx: number, cy: number): string | null {
    const b = this.canvas.getBoundingClientRect(); this.ray.setFromCamera(new THREE.Vector2((cx - b.left) / b.width * 2 - 1, 1 - (cy - b.top) / b.height * 2), this.cam)
    const hits = this.ray.intersectObjects(this.root.children.filter(m => m.visible), false)
    const solid = hits.find(h => (h.object as THREE.Mesh).material !== this.mats.ghost)
    return (solid ?? hits[0])?.object.userData.id ?? null
  }
  view(v: string) {
    const b = new THREE.Box3(); for (const m of this.meshes.values()) if (m.visible) b.expandByObject(m); if (b.isEmpty()) b.copy(this.box); if (b.isEmpty()) return
    const c = b.getCenter(new THREE.Vector3()), rad = b.getSize(new THREE.Vector3()).length() / 2, flat = v !== 'iso', fov = (this.cam.fov = flat ? 8 : 40) * Math.PI / 360, d = rad / Math.sin(Math.min(fov, Math.atan(Math.tan(fov) * this.cam.aspect))) * 0.92
    const dir = v === 'top' ? new THREE.Vector3(0, 1, 0.001) : v === 'front' ? new THREE.Vector3(0, 0.02, 1) : new THREE.Vector3(-0.55, 0.5, 0.8)
    this.cam.updateProjectionMatrix(); for (const o of this.deco.children) if (o.userData.level) o.visible = v !== 'top'
    this.cam.position.copy(c).addScaledVector(dir.normalize(), d); this.ctl.target.copy(c); this.ctl.update(); this.dirty = true
  }
  /** Vi tri tren man hinh cua mot cau kien */
  project(id: string) { const m = this.meshes.get(id)!; const p = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()).project(this.cam), b = this.canvas.getBoundingClientRect(); return { x: b.left + (p.x + 1) / 2 * b.width, y: b.top + (1 - p.y) / 2 * b.height } }
}
function label(t: string, x: number, y: number, z: number, wide = false) {
  const c = document.createElement('canvas'), k = c.getContext('2d')!; c.width = wide ? 512 : 128; c.height = 128
  if (!wide) { k.beginPath(); k.arc(64, 64, 58, 0, 7); k.fillStyle = '#fff'; k.fill(); k.lineWidth = 5; k.strokeStyle = '#4d5a64'; k.stroke() }
  k.fillStyle = '#2b3740'; k.font = `600 ${wide ? 54 : 52}px system-ui, sans-serif`; k.textAlign = wide ? 'left' : 'center'; k.textBaseline = 'middle'; k.fillText(t, wide ? 8 : 64, 68)
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false })); s.scale.set(wide ? 9.6 : 2, wide ? 2.4 : 2, 1); if (wide) s.center.set(0, 0.5); s.userData.level = wide; s.position.set(x, y, z); return s
}

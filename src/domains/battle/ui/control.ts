import {
  allied,
  type Building,
  type Product,
  stats,
  type Battle,
  type Side,
  type Point,
  type Command,
  type Order,
  isTroop,
  isMilitary,
  canExplore,
  canGuard,
  isHealer,
  ages,
  formations,
  stepMs,
} from '../catalog'
import { home, dist } from '../world'
import { artillery } from '../combat'
import { command, available, canRally, gathersAtRally } from '../orders'
import { step } from '../simulation'
import { Field, type View } from './field'
import { loadArt } from './terrain'
import { exchange, RoomError, saveBattle, type AudioBus, type Session } from './session'

export class Control {
  b: Battle
  side: Side
  view: View
  formation = 0
  category = 0
  speed = 1
  paused = false
  field?: Field
  message = ''
  network = ''
  pending: Command[] = []
  quit = false
  run = 0
  frame = 0
  timer = 0
  keys = new Set<string>()
  groups = new Map<string, number[]>()
  drag?: { x: number; y: number; pan: boolean; touch: boolean; shift: boolean; at: Point }
  lastAlert = 0
  lastClash = 0
  attackSite?: Point
  hide = 0
  savedTick = -1
  constructor(
    public session: Session,
    public sound: AudioBus,
    public render: () => void,
    public menu: () => void,
  ) {
    this.b = session.battle
    this.side = session.side
    this.view = { selected: [], cursor: home(this.side, this.b) }
    this.selectHome()
  }
  pause(value: boolean) {
    this.paused = value
    this.keys.clear()
  }
  setCategory(value: number) {
    this.category = value
    this.cancelMode()
    this.render()
  }
  place(k: Building) {
    this.cancelMode()
    this.view.placing = k
    this.render()
  }
  route(mode: 'march' | 'patrol' | 'bombard') {
    this.cancelMode()
    this.view.march = mode
    this.render()
  }
  changeFormation() {
    this.formation = (this.formation + 1) % formations.length
    this.notify(formations[this.formation] + ' formation · Choose a destination')
  }
  changeSpeed() {
    this.speed = this.speed === 1 ? 1.5 : this.speed === 1.5 ? 2 : 1
    this.render()
  }
  clearHover() {
    this.view.hover = undefined
    this.view.preview = undefined
  }
  cancelDrag() {
    this.drag = undefined
    this.view.wallStart = undefined
    this.view.box = undefined
  }
  get mine() {
    return this.b.pieces.filter((p) => !p.sheltered && p.side === this.side)
  }
  get selection() {
    return this.b.pieces.filter((p) => this.view.selected.includes(p.id))
  }
  get idle() {
    return this.mine.filter((p) => p.kind === 'worker' && !p.order)
  }
  selectHome() {
    const p = this.mine.find((p) => p.kind === 'hall')
    if (p) this.choose([p])
    const c = home(this.side, this.b)
    this.field?.pan(c.x, c.y)
  }
  assignIdle(site: Point & { id: number }) {
    const worker = this.idle.sort((a, z) => dist(a, site) - dist(z, site))[0]
    if (!worker) return this.notify('No idle villagers')
    this.send({ type: 'order', ids: [worker.id], order: { type: 'target', id: site.id } })
  }
  selectIdle() {
    const idle = this.idle
    if (!idle.length) {
      this.notify('All villagers are working')
      return
    }
    const p = idle[(idle.findIndex((p) => this.view.selected.includes(p.id)) + 1) % idle.length]
    this.choose([p])
    this.field?.pan(p.x, p.y)
  }
  choose(units: { id: number }[]) {
    this.view.selected = units.map((p) => p.id)
    this.cancelMode()
  }
  group(key: string) {
    const ids = this.groups.get(key)
    return ids ? this.mine.filter((p) => ids.includes(p.id)) : []
  }
  recall(key: string) {
    const group = this.group(key)
    if (!group.length) return
    const selected = this.view.selected
    if (group.length === selected.length && group.every((p) => selected.includes(p.id))) {
      this.field?.pan(group[0].x, group[0].y)
    }
    this.choose(group)
    this.render()
  }
  aim(action: 'signal' | 'rally') {
    const active = this.view.mapAction === action
    this.cancelMode()
    this.message = ''
    if (!active) this.view.mapAction = action
    this.render()
  }
  cancelMode() {
    this.view.wallStart = undefined
    this.view.mapAction = undefined
    this.view.preview = undefined
    this.view.placing = undefined
    this.view.march = undefined
    this.view.box = undefined
  }
  army() {
    const a = this.mine.filter((p) => isMilitary(p.kind))
    if (a.length) this.choose(a)
    else this.notify('Train soldiers at the Barracks')
  }
  notify(text: string) {
    this.message = text
    window.clearTimeout(this.hide)
    this.hide = window.setTimeout(() => {
      this.message = ''
      this.render()
    }, 2600)
    this.render()
  }
  train(kind: Product, batch = false) {
    const producers = this.selection.filter(
      (p) => p.side === this.side && p.progress === 1 && available(this.b, p).includes(kind),
    )
    if (!producers.length) return
    for (let i = 0; i < (batch && isTroop(kind) ? 5 : 1); i++) {
      const first = producers.sort((a, b) => a.queue.length - b.queue.length || b.training - a.training)[0]
      if (!this.send({ type: 'train', kind, id: first.id })) break
    }
  }
  send(c: Command) {
    const error = command(this.b, this.side, c)
    if (error) {
      this.notify(error)
      return false
    }
    if (this.session.seat) this.pending.push(c)
    this.render()
    return true
  }
  save() {
    if (this.session.seat) return
    saveBattle(this.b)
    this.savedTick = this.b.tick
  }
  async connect() {
    const seat = this.session.seat!
    let seq = this.session.sequence || 0
    let orders: Command[] = []
    const poll = async () => {
      if (this.quit) return
      if (!orders.length && this.pending.length) {
        orders = this.pending.splice(0, 20)
        seq++
      }
      try {
        const reply = await exchange('sync', seat, { orders, sequence: seq || undefined })
        if (this.quit) return
        orders = []
        this.b = reply.battle
        for (const c of this.pending) command(this.b, this.side, c)
        if (reply.warnings?.length) this.notify(reply.warnings[0])
        this.network = ''
      } catch (e) {
        if (this.quit) return
        if (e instanceof RoomError) {
          this.network = e.message
          this.render()
          return
        }
        this.network = 'Reconnecting…'
      }
      this.render()
      if (this.b.winner === undefined)
        this.timer = window.setTimeout(poll, this.network ? 1200 : this.pending.length ? 15 : 240)
    }
    await poll()
  }
  async start(main: HTMLCanvasElement, mini: HTMLCanvasElement) {
    this.quit = false
    const run = ++this.run
    const art = await loadArt(this.b.factions.length)
    if (this.quit || this.run !== run) return
    const f = (this.field = new Field(main, mini, this.b, this.side, art))
    if (this.session.seat) void this.connect()
    else this.save()
    let last = performance.now(),
      acc = 0,
      refresh = 0,
      audibleTick = this.b.tick,
      age = this.b.factions[this.side].age
    const animate = (time: number) => {
      if (this.quit) return
      const elapsed = Math.max(0, Math.min(300, time - last))
      last = time
      if (!this.paused && this.b.winner === undefined) {
        acc += elapsed * this.speed
        while (acc >= stepMs) {
          step(this.b)
          acc -= stepMs
        }
        if (this.keys.size) {
          const down = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b))
          const d = (elapsed * 0.78) / f.zoom
          f.pan(
            f.center.x + d * (down('d', 'arrowright') - down('a', 'arrowleft')),
            f.center.y + d * (down('s', 'arrowdown') - down('w', 'arrowup')) * 1.4,
          )
        }
        if (!this.session.seat && (this.b.tick - this.savedTick >= 50 || this.b.winner !== undefined)) this.save()
        if (this.b.factions[this.side].age > age) {
          age = this.b.factions[this.side].age
          this.notify('Advanced to the ' + ages[age] + ' Age')
        }
        if (this.b.tick - this.lastClash > 14) {
          const hit = this.mine.find((p) => p.hit && this.b.tick - p.hit < 7)
          if (hit) {
            this.lastClash = this.b.tick
            this.attackSite = { x: hit.x, y: hit.y }
            this.sound.play('clash')
            if (!this.lastAlert || time - this.lastAlert > 6000) {
              this.notify('Under attack · ' + (isTroop(hit.kind) ? 'Troops' : 'Settlement'))
              this.lastAlert = time
            }
          }
        }
      }
      if (this.view.selected.length && this.view.selected[0] > 0) {
        this.view.selected = this.view.selected.filter((id) =>
          this.b.pieces.some(
            (p) => p.id === id && !p.sheltered && (p.side === this.side || f.things.some((t) => t.id === id)),
          ),
        )
      }
      if (!this.view.selected.length && this.view.mapAction === 'rally') this.cancelMode()
      if (!this.paused || time - refresh > 100) f.draw(this.b, this.view, time, acc / stepMs)
      if (this.b.tick > audibleTick && !this.paused) {
        audibleTick = this.b.tick
        if (!this.sound.muted) this.sound.scene.play(this.b, f, this.sound.effects / 100)
      }
      if (time - refresh > 100) {
        this.render()
        refresh = time
      }
      this.frame = requestAnimationFrame(animate)
    }
    this.frame = requestAnimationFrame(animate)
  }
  stop() {
    this.quit = true
    cancelAnimationFrame(this.frame)
    window.clearTimeout(this.timer)
    window.clearTimeout(this.hide)
  }
  act(at: Point, touch = false, ground = false, append = false) {
    if (this.view.mapAction === 'signal') {
      this.send({ type: 'signal', to: at })
      this.cancelMode()
      return
    }
    const v = this.view,
      ids = v.selected
    const hit = ground ? undefined : this.field?.pick(at)
    if (v.placing) {
      if (
        !this.send({
          type: 'build',
          append,
          ids,
          kind: v.placing,
          to: v.wallStart ?? at,
          end: v.wallStart ? at : undefined,
        })
      )
        return
      this.sound.play('build')
    } else {
      const selected = this.selection
      if (!selected.some((p) => p.side === this.side)) return
      const enemy = hit && 'side' in hit && !allied(this.b, hit.side, this.side)
      const focusFire = enemy && selected.some((p) => stats[p.kind].power)
      if (selected.every(canRally) && (!focusFire || v.mapAction === 'rally')) {
        const node = hit && 'key' in hit && selected.every(gathersAtRally) ? hit : undefined
        const order: Order = node ? { type: 'target', id: node.id } : { type: 'move', to: at }
        if (this.send({ type: 'order', ids, order })) {
          this.cancelMode()
          this.sound.play('click')
          this.notify(node ? 'New villagers will gather ' + node.key : 'Rally point set')
        }
        return
      }
      const target =
        !v.march &&
        hit &&
        (('key' in hit && selected.some((p) => p.kind === 'worker')) ||
          ('side' in hit && hit.side !== this.side) ||
          ('kind' in hit && isTroop(hit.kind) && selected.some((p) => isHealer(p.kind) || canGuard(p.kind))) ||
          (selected.some((p) => p.kind === 'worker') && 'kind' in hit && !isTroop(hit.kind)))
      if (
        !this.send({
          type: 'order',
          append,
          formation: formations[this.formation],
          ids,
          order: target ? { type: 'target', id: hit.id } : { type: v.march ?? 'move', to: at },
        })
      )
        return
      if (!touch) this.sound.play('click')
    }
    v.ping = {
      ...at,
      start: performance.now(),
      hostile: !!v.march || (!!hit && 'side' in hit && !allied(this.b, hit.side, this.side)),
    }
    if (!append) this.cancelMode()
  }
  down(e: PointerEvent) {
    if (!this.field) return
    const at = this.field.point(e.clientX, e.clientY)
    this.view.cursor = at
    if (e.button === 2) {
      if (this.view.placing || this.view.march || this.view.mapAction) this.cancelMode()
      else this.act(at, false, false, e.shiftKey)
      return
    }
    this.drag = {
      at,
      x: e.clientX,
      y: e.clientY,
      pan: e.button === 1 || e.altKey,
      touch: e.pointerType === 'touch',
      shift: e.shiftKey,
    }
  }
  move(e: PointerEvent) {
    const f = this.field
    if (!f) return
    const at = f.point(e.clientX, e.clientY)
    this.view.cursor = at
    const d = this.drag
    if (d && (d.pan || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5)) {
      if (!d.pan && this.view.placing === 'wall') this.view.wallStart = d.at
      else if (d.pan || d.touch) {
        d.pan = true
        f.pan(f.center.x + d.at.x - at.x, f.center.y + d.at.y - at.y)
      } else if (!this.view.placing && !this.view.mapAction) this.view.box = d.at
    }
    this.view.hover = f.pick(at)?.id
    if (this.view.mapAction === 'rally') this.view.preview = at
  }
  up(e: PointerEvent) {
    const d = this.drag,
      v = this.view,
      f = this.field
    this.drag = undefined
    if (!d || d.pan || !f) return
    const at = f.point(e.clientX, e.clientY)
    const hit = f.pick(at)
    const own = hit && 'side' in hit && hit.side === this.side
    const useTap = d.touch && this.selection.some((p) => p.side === this.side && isTroop(p.kind))
    if (v.mapAction || v.placing || v.march || (useTap && (!own || ('progress' in hit && hit.progress < 1)))) {
      this.act(at, d.touch, false, e.shiftKey)
      v.wallStart = undefined
      return
    }
    let items: { id: number }[] = []
    if (v.box) {
      const a = v.box
      items = this.mine.filter(
        (p) => isTroop(p.kind) && (p.x - at.x) * (p.x - a.x) <= 0 && (p.y - at.y) * (p.y - a.y) <= 0,
      )
    } else if (hit) items = [hit]
    if (
      d.shift &&
      items.length &&
      items.every((a) => this.mine.some((q) => q.id === a.id && isTroop(q.kind))) &&
      this.selection.every((q) => q.side === this.side && isTroop(q.kind))
    )
      items = Array.from(new Set([...v.selected, ...items.map((p) => p.id)]), (id) => ({ id }))
    this.choose(items)
    if (items.length) this.sound.play('click')
    this.render()
  }
  double() {
    const p = this.selection[0]
    if (p && p.side === this.side && (isTroop(p.kind) || stats[p.kind].products.length || p.kind === 'keep'))
      this.choose(this.mine.filter((q) => q.kind === p.kind && dist(q, p) < 750 && q.progress === 1))
  }
  key(e: KeyboardEvent) {
    const k = e.key.toLowerCase()
    if (k === 'escape') {
      if (this.view.march || this.view.placing || this.view.mapAction) this.cancelMode()
      else this.menu()
      return
    }
    if (this.paused || this.b.winner !== undefined || (e.metaKey && !/^[1-9]$/.test(k))) return
    this.keys.add(k)
    if (e.repeat) return
    if (k === 'l' && this.b.options.players) this.aim('signal')
    if (k === 'b') this.send({ type: 'bell' })
    if (k === 'i') this.selectIdle()
    if (k === 'h') this.selectHome()
    if (k === 'f') this.army()
    if (k === 'e' && this.selection.some((p) => canExplore(p.kind)))
      this.send({ type: 'special', action: 'explore', ids: this.view.selected })
    if (k === 'g' && this.selection.some((p) => p.side === this.side && artillery(p.kind))) this.route('bombard')
    if (k === 'r' && this.selection.some((p) => p.side === this.side && canRally(p))) this.aim('rally')
    if (k === 'r' && this.selection.some((p) => p.side === this.side && p.kind === 'worker'))
      this.send({ type: 'deliver', ids: this.view.selected })
    if (k === 't' && this.selection.some((p) => p.kind === 'trebuchet'))
      this.send({ type: 'special', action: 'deploy', ids: this.view.selected })
    if ((k === 'm' || k === 'p') && this.selection.some((p) => isTroop(p.kind) && p.side === this.side))
      this.route(k === 'm' ? 'march' : 'patrol')
    if (k === 'q') {
      const producer = this.selection.find((p) => p.side === this.side && !isTroop(p.kind))
      if (producer) {
        const kind = available(this.b, producer).find(isTroop)
        if (kind) this.train(kind, e.shiftKey)
      }
    }
    if (k === ' ' && this.attackSite) {
      e.preventDefault()
      this.field?.pan(this.attackSite.x, this.attackSite.y)
    }
    if (/^[1-9]$/.test(k)) {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        const ids = this.selection.filter((p) => p.side === this.side).map((p) => p.id)
        if (ids.length) this.groups.set(k, ids)
        else if (!this.view.selected.length) this.groups.delete(k)
        else return
        this.notify('Control group ' + k + (ids.length ? ' saved' : ' cleared'))
      } else if (!e.repeat) this.recall(k)
    }
    this.render()
  }
}

import {
  allied,
  type Building,
  type Product,
  stats,
  type Battle,
  type Side,
  type Point,
  type Piece,
  type Command,
  type Order,
  isTroop,
  isMilitary,
  canExplore,
  canGuard,
  canEnter,
  lodging,
  isHealer,
  ages,
  formations,
  stepMs,
  training,
} from '../catalog'
import { home, clamp, dist, tilt } from '../world'
import { artillery } from '../combat'
import { command, available, canRally, gathersAtRally } from '../orders'
import { accepts } from '../economy'
import { step } from '../simulation'
import { Field, type Target, type View } from './field'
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
  dialog = false
  field?: Field
  message = ''
  network = ''
  // Orders that no request carries yet, with the tick on which this player saw them start.
  pending: { order: Command; tick: number }[] = []
  // Sends the pending orders now. Not set while a request is open.
  flush?: () => void
  // Online, this copy stops here if the server is silent.
  limit = Infinity
  // Milliseconds that the visible clock must still gain or lose.
  drift = 0
  // The server confirmed the result.
  ended = false
  quit = false
  run = 0
  frame = 0
  timer = 0
  keys = new Set<string>()
  // Direction of the screen edge under the mouse, or zero.
  edge = { x: 0, y: 0 }
  // Edge scroll ramps from 0 to 1, so a mouse that only crosses the edge does not jerk the camera.
  ramp = 0
  // The camera can move under a still mouse, so keep the screen position and derive the world one.
  screen?: Point
  over = false
  mouse = false
  groups = new Map<string, number[]>()
  drag?: { x: number; y: number; pan: boolean; touch: boolean; shift: boolean; at: Point; hit?: Target }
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
  pause(value: boolean, dialog: boolean) {
    this.paused = value
    this.dialog = dialog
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
  move(e: PointerEvent) {
    const { clientX: x, clientY: y } = e
    this.screen = { x, y }
    this.mouse = e.pointerType === 'mouse'
    this.over = e.target === this.field?.g.canvas
    // The browser can lose the release of a button, for example when the window loses focus.
    if (e.type === 'pointermove' && !e.buttons && this.drag) this.cancelDrag()
    const side = (at: number, size: number) => (at <= 6 ? -1 : at >= size - 7 ? 1 : 0)
    const outside = x < 0 || y < 0 || x >= innerWidth || y >= innerHeight
    const still =
      e.pointerType !== 'mouse' ||
      !document.hasFocus() ||
      (e.buttons === 1 && !this.drag) ||
      (outside && !e.buttons && !document.fullscreenElement)
    this.edge = still ? { x: 0, y: 0 } : { x: side(x, innerWidth), y: side(y, innerHeight) }
    this.track()
  }
  scroll(elapsed: number) {
    const f = this.field!
    const edge = this.drag?.pan ? { x: 0, y: 0 } : this.edge
    this.ramp = edge.x || edge.y ? Math.min(1, this.ramp + elapsed / 150) : 0
    const down = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b))
    const x = clamp(down('d', 'arrowright') - down('a', 'arrowleft') + edge.x * this.ramp, -1, 1),
      y = clamp(down('s', 'arrowdown') - down('w', 'arrowup') + edge.y * this.ramp, -1, 1)
    if (!x && !y) return
    const d = (elapsed * 0.78) / f.zoom / Math.max(1, Math.hypot(x, y))
    f.pan(f.center.x + d * x, f.center.y + (d * y) / tilt)
  }
  track() {
    const f = this.field,
      s = this.screen,
      d = this.drag,
      v = this.view
    if (!f || !s) return
    if (d && !d.pan && Math.hypot(s.x - d.x, s.y - d.y) > 8) {
      if (v.placing === 'wall') v.wallStart = d.at
      else if (d.touch) d.pan = true
      else if (!v.placing && !v.march && !v.mapAction) v.box = d.at
    }
    if (d?.pan) {
      const at = f.point(s.x, s.y)
      f.pan(f.center.x + d.at.x - at.x, f.center.y + d.at.y - at.y)
    }
    v.cursor = f.point(s.x, s.y)
    const hit = this.over ? f.pick(v.cursor, this.foe) : undefined
    v.hint = this.over && this.mouse && !d ? this.hint(hit) : undefined
    v.hover = (v.hint === 'Attack' || !this.over ? hit : f.pick(v.cursor, this.own))?.id
    if (this.over) this.previewRally(v.cursor)
  }
  // A left click looks for your own troops first, and an order looks for enemy troops first.
  own = (p: Target) => 'side' in p && p.side === this.side && isTroop(p.kind)
  foe = (p: Target) => 'side' in p && isTroop(p.kind) && !allied(this.b, p.side, this.side)
  previewRally(at: Point) {
    if (this.view.mapAction === 'rally') this.view.preview = at
  }
  clearHover() {
    this.over = false
    this.view.hover = undefined
    this.view.hint = undefined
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
    const { selected } = this.view
    // Rivals come from the field, which shows a building in the fog as it was last seen.
    const rivals = this.field?.things.filter((p) => 'side' in p && p.side !== this.side) as Piece[] | undefined
    return [...this.b.pieces.filter((p) => p.side === this.side), ...(rivals ?? [])].filter((p) =>
      selected.includes(p.id),
    )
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
  recall(key: string, add = false) {
    const group = this.group(key)
    if (!group.length) return
    const selected = this.view.selected
    if (group.length === selected.length && group.every((p) => selected.includes(p.id))) {
      this.field?.pan(group[0].x, group[0].y)
    }
    const kept = add ? this.selection.filter((p) => p.side === this.side && !group.includes(p)) : []
    this.choose([...kept, ...group])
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
    if (this.session.seat) {
      this.pending.push({ order: c, tick: this.b.tick })
      this.flush?.()
    }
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
    const wait = (ms: number) => {
      window.clearTimeout(this.timer)
      this.timer = window.setTimeout(poll, ms)
    }
    const poll = async () => {
      if (this.quit) return
      this.flush = undefined
      if (!orders.length && this.pending.length) {
        orders = this.pending.splice(0, 20).map((p) => p.order)
        seq++
      }
      const sent = performance.now()
      try {
        const reply = await exchange('sync', seat, { orders, sequence: seq || undefined })
        if (this.quit) return
        orders = []
        seq = reply.sequence ?? seq
        const b = reply.battle
        const ended = b.winner !== undefined
        // Run ahead of the server by one round trip. Then an order arrives there on the tick that shows it here.
        this.drift = (b.tick - this.b.tick) * stepMs + Math.min(400, performance.now() - sent)
        this.limit = b.tick + 20
        // Bring the reply to the visible tick, so that nothing moves back.
        // A tick is slow in a large match, so let the screen draw between two ticks.
        for (let i = 0; ;) {
          while (this.pending[i]?.tick <= b.tick) command(b, this.side, this.pending[i++].order)
          if (b.tick >= this.b.tick || b.winner !== undefined) break
          step(b)
          await new Promise((r) => window.setTimeout(r))
          if (this.quit) return
        }
        this.b = b
        this.ended = ended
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
      // Only the server decides the end. The local copy can be wrong.
      if (this.ended) return
      this.flush = () => wait(15)
      // The round trip is part of the period, so a distant player sees the others move as often as a near one.
      wait(this.network ? 1200 : this.pending.length ? 15 : Math.max(100, 240 - (performance.now() - sent)))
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
        const gain = clamp(this.drift / 2000, -0.2, 0.2) * elapsed
        this.drift -= gain
        acc += elapsed * this.speed + gain
        while (acc >= stepMs && this.b.tick < this.limit) {
          step(this.b)
          acc -= stepMs
        }
        // At the limit, hold the animation on the end of the tick.
        acc = Math.min(acc, stepMs)
        if (!this.dialog) this.scroll(elapsed)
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
        const present = new Set(this.selection.filter((p) => !p.sheltered).map((p) => p.id))
        this.view.selected = this.view.selected.filter((id) => present.has(id))
      }
      if (!this.view.selected.length && this.view.mapAction === 'rally') this.cancelMode()
      this.track()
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
  // The own building or ram that the selection goes into with a right click.
  host(hit: Target | undefined, selected: Piece[], alt = false) {
    if (!hit || !('kind' in hit) || hit.side !== this.side || hit.progress < 1 || !lodging[hit.kind]) return
    // Villagers repair buildings and soldiers guard rams, so these need Alt to go inside.
    if (!alt && (hit.kind === 'ram' || selected.some((p) => p.kind === 'worker'))) return
    return selected.some((p) => p !== hit && canEnter(p, hit)) ? hit : undefined
  }
  targets(hit: Target, selected: Piece[]) {
    const workers = selected.some((p) => p.kind === 'worker')
    if ('key' in hit) return workers
    if (hit.side !== this.side) return true
    return isTroop(hit.kind) ? selected.some((p) => isHealer(p.kind) || canGuard(p.kind)) : workers
  }
  // What a right click does here with the current selection.
  hint(hit?: Target): View['hint'] {
    const v = this.view
    if (v.placing || v.march || v.mapAction) return
    const selected = this.selection.filter((p) => p.side === this.side)
    if (!selected.length) return
    const hostile = hit && 'side' in hit && !allied(this.b, hit.side, this.side)
    if (hostile && selected.some((p) => stats[p.kind].power)) return 'Attack'
    if (selected.every(canRally)) return hit && 'key' in hit && selected.every(gathersAtRally) ? 'Gather' : 'Move'
    if (!selected.some((p) => isTroop(p.kind))) return
    if (this.host(hit, selected)) return 'Garrison'
    if (!hit || !this.targets(hit, selected)) return 'Move'
    if ('key' in hit) return 'Gather'
    if (hostile) return
    if (isTroop(hit.kind)) {
      if (selected.some((p) => p !== hit && canGuard(p.kind))) return 'Guard'
      return selected.some((p) => p !== hit && isHealer(p.kind)) ? 'Heal' : undefined
    }
    if (hit.side !== this.side) return
    if (hit.progress < 1) return 'Build'
    if (hit.hp < stats[hit.kind].hp - 0.001) return 'Repair'
    if (hit.kind === 'farm') return 'Gather'
    return selected.some((p) => p.cargo && accepts(hit, p.cargo.key)) ? 'Drop off' : undefined
  }
  act(at: Point, touch = false, ground = false, append = false, alt = false) {
    if (this.view.mapAction === 'signal') {
      this.send({ type: 'signal', to: at })
      this.cancelMode()
      return
    }
    const v = this.view,
      ids = v.selected
    const hit = ground ? undefined : this.field?.pick(at, this.foe)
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
      const recalled = enemy && this.field?.memory.get(hit.id)?.piece === hit
      const focusFire = enemy && !recalled && selected.some((p) => stats[p.kind].power)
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
      const host = v.march ? undefined : this.host(hit, selected, alt)
      if (host) {
        if (!this.send({ type: 'garrison', ids, id: host.id, append })) return
        if (!touch) this.sound.play('click')
        v.ping = { x: host.x, y: host.y, start: performance.now(), hostile: false }
        if (!append) this.cancelMode()
        return
      }
      const target = !v.march && hit && this.targets(hit, selected)
      if (
        !this.send({
          type: 'order',
          append,
          formation: formations[this.formation],
          ids,
          order: recalled
            ? { type: v.march ?? 'march', to: { x: hit.x, y: hit.y } }
            : target
              ? { type: 'target', id: hit.id }
              : { type: v.march ?? 'move', to: at },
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
    this.screen = { x: e.clientX, y: e.clientY }
    this.over = true
    if (e.button === 2) {
      if (this.view.placing || this.view.march || this.view.mapAction) this.cancelMode()
      else this.act(at, false, false, e.shiftKey, e.altKey)
      return
    }
    this.drag = {
      at,
      // A unit can walk away before the release, so remember what was pressed.
      hit: this.field.pick(at, this.own),
      x: e.clientX,
      y: e.clientY,
      pan: e.button === 1 || e.altKey,
      touch: e.pointerType === 'touch',
      shift: e.shiftKey,
    }
  }
  up(e: PointerEvent) {
    this.move(e)
    const d = this.drag,
      v = this.view,
      f = this.field
    this.drag = undefined
    if (!d || d.pan || !f) return
    // A click means the point that was pressed, also when the camera moved before the release.
    const at = v.box || v.wallStart ? v.cursor : d.at
    const hit = v.box ? undefined : d.hit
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
      items = this.mine.filter((p) => isTroop(p.kind) && f.inBox(p, a, at))
      // A box around nothing is mostly a missed drag, so keep the present selection.
      if (!items.length) items = this.selection
    } else if (hit) items = [hit]
    if (d.shift && !items.length) {
      v.box = undefined
      return
    }
    if (d.shift && !v.box && v.selected.length > 1 && v.selected.includes(items[0].id))
      items = v.selected.filter((id) => id !== items[0].id).map((id) => ({ id }))
    else if (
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
    if (this.view.placing || this.view.march || this.view.mapAction) return
    const p = this.selection.find((p) => p.id === this.view.hover)
    if (p && p.side === this.side && (isTroop(p.kind) || stats[p.kind].products.length || p.kind === 'keep'))
      this.choose(this.mine.filter((q) => q.kind === p.kind && dist(q, p) < 750 && q.progress === 1))
  }
  get hero() {
    return this.b.pieces.find((p) => p.side === this.side && p.kind === 'hero')
  }
  callHero() {
    const hall = this.mine.find((p) => p.kind === 'hall')
    if (hall && this.send({ type: 'train', kind: 'hero', id: hall.id })) this.sound.play('click')
  }
  selectHero() {
    const hero = this.hero
    if (!hero) return this.notify('Call your hero at the Town Hall')
    // A hero inside a building is not on the map, so select the building.
    const host = hero.inside && this.mine.find((p) => p.id === hero.inside)
    this.choose([host || hero])
    this.field?.pan(hero.x, hero.y)
  }
  unleash(skill: number) {
    const hero = this.hero
    if (hero && this.send({ type: 'power', id: hero.id, skill })) this.sound.play('build')
  }
  key(e: KeyboardEvent) {
    const k = e.key.toLowerCase()
    if (k === 'escape') {
      if (this.view.march || this.view.placing || this.view.mapAction || this.drag) {
        this.cancelDrag()
        this.cancelMode()
      } else this.menu()
      return
    }
    // macOS sends no keyup for a key that is released while Cmd is down.
    if (k === 'meta') this.keys.clear()
    // Shift changes e.key of a digit, so read the physical key.
    const group = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1],
      modified = e.ctrlKey || e.metaKey
    if (group && modified) e.preventDefault()
    if (this.paused || this.dialog || this.b.winner !== undefined || (modified && !group)) return
    this.keys.add(k)
    if (e.repeat) return
    if (k === 'l' && this.b.options.players) this.aim('signal')
    if (k === 'b') this.send({ type: 'bell' })
    if (k === 'i') this.selectIdle()
    const skill = training.findIndex((t) => t.key.toLowerCase() === k)
    if (skill >= 0) this.unleash(skill)
    if (k === 'j') this.selectHero()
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
    if (group && modified) {
      const ids = this.selection.filter((p) => p.side === this.side).map((p) => p.id)
      const saved = e.shiftKey ? (this.groups.get(group) ?? []) : []
      if (ids.length) this.groups.set(group, [...new Set([...saved, ...ids])])
      else if (!this.view.selected.length && !e.shiftKey) this.groups.delete(group)
      else return
      this.notify('Control group ' + group + (ids.length ? ' saved' : ' cleared'))
    } else if (group) this.recall(group, e.shiftKey)
    this.render()
  }
}

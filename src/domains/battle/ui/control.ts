import {
  allied,
  type Building,
  type Product,
  batchSize,
  stats,
  type Battle,
  type Side,
  type Point,
  type Piece,
  type Command,
  type Order,
  isTroop,
  isMilitary,
  canGuard,
  canEnter,
  lodging,
  isHealer,
  formations,
  stepMs,
  heroes,
  items,
  resources,
  stances,
  type Stance,
} from '../catalog'
import { home, clamp, dist, tilt } from '../world'
import { pickGroup } from './picking'
import { connect } from './sync'
import { command, buildingSite, available, canRally, gathersAtRally } from '../orders'
import { accepts, idleVillagers } from '../economy'
import { step } from '../simulation'
import { Field, type Target, type View } from './field'
import { Herald } from './herald'
import { effectSound, placeSound, speaker, voiceOf, type Moment } from './voices'
import { loadArt } from './terrain'
import { loadSightings, saveBattle, type AudioBus, type Session } from './session'

export class Control {
  b: Battle
  side: Side
  view: View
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
  recalled = { key: '', time: 0 }
  // Units that hold their ground only until the next order.
  // The stance of each unit before the H key.
  held = new Map<number, Stance>()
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
    this.view = { formation: 0, selected: [], cursor: home(this.side, this.b) }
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
    this.message = ''
    this.view.placing = k
    this.render()
  }
  route(mode: NonNullable<View['march']>) {
    this.cancelMode()
    this.view.march = mode
    this.render()
  }
  changeFormation() {
    this.view.formation = (this.view.formation + 1) % formations.length
    this.notify(formations[this.view.formation] + ' formation · Choose a destination')
  }
  toggleRepeat() {
    this.view.repeatBuild = !this.view.repeatBuild
    this.render()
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
    const down = (key: string) => Number(this.keys.has(key))
    const x = clamp(down('arrowright') - down('arrowleft') + edge.x * this.ramp, -1, 1),
      y = clamp(down('arrowdown') - down('arrowup') + edge.y * this.ramp, -1, 1)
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
    return idleVillagers(this.b, this.side)
  }
  selectHome() {
    const halls = this.mine.filter((p) => p.kind === 'hall' && p.progress === 1)
    if (!halls.length) return
    const current = halls.findIndex((p) => p.id === this.view.selected[0])
    const p = halls[(current + 1) % halls.length]
    this.choose([p])
    this.field?.pan(p.x, p.y)
  }
  assignIdle(site: Point & { id: number }) {
    const worker = this.idle.sort((a, z) => dist(a, site) - dist(z, site))[0]
    if (!worker) return this.notify('No idle villagers')
    this.send({ type: 'order', ids: [worker.id], order: { type: 'target', id: site.id } })
  }
  selectIdle(all = false) {
    const idle = this.idle
    if (!idle.length) {
      this.notify(this.b.factions[this.side].alarm ? 'Sound the all clear to resume work' : 'No idle villagers')
      return
    }
    const p = idle[(idle.findIndex((p) => this.view.selected.includes(p.id)) + 1) % idle.length]
    this.choose(all ? idle : [p])
    this.field?.pan(p.x, p.y)
    this.render()
  }
  choose(units: { id: number }[]) {
    this.view.selected = units.map((p) => p.id)
    this.cancelMode()
    this.speak('select')
  }
  // The units of this player answer. An order with the same units is quiet while a line plays.
  speak(moment: Moment) {
    const own = this.selection.filter((p) => p.side === this.side)
    const p = speaker(own)
    if (p) this.sound.speak(voiceOf(p.kind, this.b.factions[this.side].house), moment)
    else if (own[0] && !isTroop(own[0].kind))
      this.sound.effect(own[0].progress < 1 ? 'depot' : placeSound[own[0].kind], 0.4)
  }
  group(key: string) {
    const ids = this.groups.get(key)
    return ids ? this.mine.filter((p) => ids.includes(p.id)) : []
  }
  recall(key: string, add = false) {
    const group = this.group(key)
    if (!group.length) return
    // Only a fast second press moves the camera, because players press the number again and again in a fight.
    const now = performance.now()
    if (!add && this.recalled.key === key && now - this.recalled.time < 400)
      this.field?.pan(group[0].x, group[0].y)
    this.recalled = { key, time: now }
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
    this.view.repeatBuild = false
    this.view.march = undefined
    this.view.box = undefined
  }
  army(onScreen = false) {
    const f = this.field
    const a = this.mine.filter(
      (p) => isMilitary(p.kind) && (!onScreen || !f || f.inBox(p, f.point(0, 0), f.point(f.w, f.h))),
    )
    if (a.length) this.choose(a)
    else this.notify(onScreen ? 'No soldiers in view' : 'Train soldiers at the Barracks')
  }
  halt() {
    this.cancelMode()
    this.send({ type: 'order', ids: this.view.selected })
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
    const count = batch && isTroop(kind) ? batchSize : 1
    for (let i = 0; i < count; i++) {
      const first = producers.sort((a, b) => a.queue.length - b.queue.length || b.training - a.training)[0]
      if (!this.send({ type: 'train', kind, id: first.id })) {
        if (i) this.notify(i + ' queued · ' + this.message)
        return
      }
    }
    if (count > 1) this.notify('+' + count + ' queued')
  }
  hold() {
    const ids = this.view.selected
    if (!this.send({ type: 'order', ids })) return
    const before = this.selection.map((p) => [p.id, p.stance ?? 'Aggressive'] as const)
    if (!this.send({ type: 'stance', ids, stance: 'Hold' })) return
    for (const [id, stance] of before) this.held.set(id, stance)
  }
  send(c: Command): boolean {
    if (c.type === 'order' && !c.append) {
      for (const stance of stances) {
        const ids = c.ids.filter((id) => this.held.get(id) === stance)
        if (ids.length) this.send({ type: 'stance', ids, stance })
      }
    }
    if (c.type === 'stance') for (const id of c.ids) this.held.delete(id)
    const error = command(this.b, this.side, c)
    if (error) {
      this.notify(error)
      const missing = resources.find((key) => error.includes(' more ' + key))
      if (missing) this.sound.announce(missing)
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
    if (!this.field) return
    saveBattle(this.b, this.field.memory, this.side, this.session.seat)
    this.savedTick = this.b.tick
  }
  async start(main: HTMLCanvasElement, mini: HTMLCanvasElement) {
    this.quit = false
    const run = ++this.run
    const art = await loadArt(this.b.factions, this.b.options.map)
    if (this.quit || this.run !== run) return
    const f = (this.field = new Field(main, mini, this.b, this.side, art))
    f.memory = loadSightings(this.session)
    if (this.session.seat) void connect(this)
    else this.save()
    const herald = new Herald(this)
    this.sound.enter(this.b.options.map)
    let last = performance.now(),
      acc = 0,
      refresh = 0,
      audibleTick = this.b.tick,
      age = this.b.factions[this.side].age
    const animate = (time: number) => {
      if (this.quit) return
      if (this.view.advancedAt !== undefined && time - this.view.advancedAt > 6000)
        this.view.advancedAt = undefined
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
          this.view.advancedAt = time
          this.render()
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
      if (!this.view.selected.length && (this.view.mapAction === 'rally' || this.view.placing)) this.cancelMode()
      this.track()
      if (!this.paused || time - refresh > 100) f.draw(this.b, this.view, time, acc / stepMs)
      if (this.b.tick > audibleTick && !this.paused) {
        audibleTick = this.b.tick
        if (!this.sound.muted) this.sound.scene.play(this.b, f, this.sound.effects / 100, this.side)
      }
      herald.update()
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
    this.sound.leave()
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
    if (selected.some((p) => p.id === hit.id)) return false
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
    const under = ground || v.march === 'move' ? undefined : this.field?.pick(at, this.foe)
    // Alt sends units inside, or past everything else that is below the mouse.
    const hit = alt && !this.host(under, this.selection, alt) ? undefined : under
    if (v.placing) {
      if (
        !this.send({
          type: 'build',
          append,
          ids,
          kind: v.placing,
          to: buildingSite(this.b, this.side, v.placing, v.wallStart ?? at),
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
      const target = hit && (!v.march || (v.march === 'march' && enemy)) && this.targets(hit, selected)
      if (
        !this.send({
          type: 'order',
          append,
          formation: formations[v.formation],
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
      this.speak(focusFire || v.march === 'march' ? 'attack' : 'move')
    }
    v.ping = {
      ...at,
      start: performance.now(),
      hostile:
        v.march === 'march' ||
        v.march === 'bombard' ||
        (!!hit && 'side' in hit && !allied(this.b, hit.side, this.side)),
    }
    if (!append && !v.repeatBuild) this.cancelMode()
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
    const items = pickGroup(f, this.mine, v.selected, at, hit, v.box, d.shift, e.ctrlKey || e.metaKey)
    // A click on empty ground or a box around nothing is mostly a mistake, so keep the present selection.
    if (!items.length) {
      v.box = undefined
      return
    }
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
  // The hall that trains the hero, or the first one that can.
  get heroHall() {
    const halls = this.mine.filter((p) => p.kind === 'hall' && p.progress === 1)
    return halls.find((p) => p.queue.includes('hero')) ?? halls[0]
  }
  callHero() {
    const hall = this.heroHall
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
  item(slot: number, action: 'use' | 'drop') {
    const hero = this.hero
    if (!hero) return this.notify('Your hero must be on the map')
    // Read the item first, because the order takes it out of its slot.
    const item = items[this.b.factions[this.side].items?.[slot] ?? -1]
    if (!this.send({ type: 'item', id: hero.id, slot, action })) return
    if (action === 'use') this.sound.effect(item.home ? 'stun' : effectSound(item))
    else this.sound.play('click')
  }
  buy(item: number) {
    const hero = this.hero
    if (!hero) return this.notify('Bring your hero to a market')
    if (this.send({ type: 'buy', id: hero.id, item })) this.sound.effect('item')
  }
  unleash(skill: number) {
    const hero = this.hero
    if (hero && this.send({ type: 'power', id: hero.id, skill }))
      this.sound.effect(effectSound(heroes[this.b.factions[this.side].house].skills[skill]))
  }
}

import { allied, heroLevel, isTroop, population, populationCap, product, shrineOwner } from '../catalog'
import type { Control } from './control'

// Turns the events of a match into the words of the announcer, the music and the sounds of success.
export class Herald {
  private tick: number
  private age: number
  private level: number
  private shrines = 0
  private led = false
  private full = false
  private over = false
  private fight = -1000
  constructor(private c: Control) {
    const f = c.b.factions[c.side]
    this.tick = c.b.tick
    this.age = f.age
    this.level = heroLevel(f)
    this.shrines = this.owned()
    this.led = !!c.hero
  }
  private owned() {
    const { b, side } = this.c
    return (b.shrines ?? []).filter((s) => {
      const owner = shrineOwner(s)
      return owner !== undefined && allied(b, side, owner)
    }).length
  }
  update() {
    const { c } = this,
      { b, side, sound } = c,
      f = b.factions[side]
    const over = c.session.seat ? !!c.ended : b.winner !== undefined
    if (over && !this.over) sound.finish(allied(b, b.winner!, side))
    this.over ||= over
    if (over || b.tick <= this.tick) return
    for (const e of b.reports ?? []) {
      if (e.tick <= this.tick || !allied(b, side, e.side)) continue
      if (e.type === 'attack') {
        sound.announce(e.side === side ? 'attack' : 'ally')
        if (e.side === side) this.fight = b.tick
      }
      if (e.side !== side || e.type !== 'news') continue
      if (/ found /.test(e.message)) sound.effect('item')
      else if (/ complete$/.test(e.message) && f.age === this.age) {
        const site = b.traces?.some((t) => t.type === 'complete' && t.x === e.x && t.y === e.y)
        sound.announce(site ? 'built' : 'research')
      }
    }
    if (f.age > this.age) sound.announce('age')
    if (heroLevel(f) > this.level) sound.effect('level')
    const shrines = this.owned()
    if (shrines > this.shrines) sound.effect('shrine')
    const led = !!c.hero
    if (led !== this.led) sound.announce(led ? 'hero' : 'fallen')
    // A trained unit waits in its building until there is a home for it.
    const full =
      c.mine.some(({ queue: [k], training }) => k && isTroop(k) && training >= product(k, f.age).seconds) &&
      population(b, side).limit < populationCap
    if (full && !this.full) sound.announce('homes')
    // The battle music plays for 15 seconds after the last blow.
    sound.mix(b.tick - this.fight < 150)
    Object.assign(this, { tick: b.tick, age: f.age, level: heroLevel(f), shrines, led, full })
  }
}

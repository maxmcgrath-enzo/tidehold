import type { Control } from './control'
import { canExplore, isTroop, training, maxItems } from '../catalog'
import { artillery } from '../combat'
import { available, canRally } from '../orders'

function key(c: Control, e: KeyboardEvent) {
  const k = e.key.toLowerCase()
  if (k === 'escape') {
    if (c.view.march || c.view.placing || c.view.mapAction || c.drag) {
      c.cancelDrag()
      c.cancelMode()
    } else c.menu()
    return
  }
  // macOS sends no keyup for a key that is released while Cmd is down.
  if (k === 'meta') c.keys.clear()
  // Shift changes e.key of a digit, so read the physical key.
  const group = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1],
    modified = e.ctrlKey || e.metaKey
  if (group && modified) e.preventDefault()
  if (c.paused || c.dialog || c.b.winner !== undefined || (modified && !group)) return
  c.keys.add(k)
  if (e.repeat) return
  if (e.altKey && group && +group <= maxItems) {
    e.preventDefault()
    return c.item(+group - 1, 'use')
  }
  if (k === 'l' && c.b.options.players) c.aim('signal')
  if (k === 'b') c.send({ type: 'bell' })
  if (k === 'i') c.selectIdle(e.shiftKey)
  const skill = training.findIndex((t) => t.key.toLowerCase() === k)
  if (skill >= 0) c.unleash(skill)
  if (k === 'j') c.selectHero()
  if (k === 'backspace') c.selectHome()
  if (k === 'f1') {
    e.preventDefault()
    c.selectHero()
  }
  if (k === 'f') c.army()
  if (k === 'e' && c.selection.some((p) => canExplore(p.kind)))
    c.send({ type: 'special', action: 'explore', ids: c.view.selected })
  if (k === 'g' && c.selection.some((p) => p.side === c.side && artillery(p.kind))) c.route('bombard')
  if (k === 'r' && c.selection.some((p) => p.side === c.side && canRally(p))) c.aim('rally')
  if (k === 'r' && c.selection.some((p) => p.side === c.side && p.kind === 'worker'))
    c.send({ type: 'deliver', ids: c.view.selected })
  if (k === 't' && c.selection.some((p) => p.kind === 'trebuchet'))
    c.send({ type: 'special', action: 'deploy', ids: c.view.selected })
  if (c.selection.some((p) => isTroop(p.kind) && p.side === c.side)) {
    if (k === 'a') c.route('march')
    if (k === 'm') c.route('move')
    if (k === 'p') c.route('patrol')
    if (k === 's') c.send({ type: 'order', ids: c.view.selected })
    if (k === 'h') c.hold()
  }
  if (k === 'q') {
    const producer = c.selection.find((p) => p.side === c.side && !isTroop(p.kind))
    if (producer) {
      const kind = available(c.b, producer).find(isTroop)
      if (kind) c.train(kind, e.shiftKey)
    }
  }
  if (k === ' ' && c.attackSite) {
    e.preventDefault()
    c.field?.pan(c.attackSite.x, c.attackSite.y)
  }
  if (group && modified) {
    const ids = c.selection.filter((p) => p.side === c.side).map((p) => p.id)
    const saved = e.shiftKey ? (c.groups.get(group) ?? []) : []
    if (ids.length) c.groups.set(group, [...new Set([...saved, ...ids])])
    else if (!c.view.selected.length && !e.shiftKey) c.groups.delete(group)
    else return
    c.notify('Control group ' + group + (ids.length ? ' saved' : ' cleared'))
  } else if (group) c.recall(group, e.shiftKey)
  c.render()
}

export function bindInput(c: Control) {
  const down = (e: KeyboardEvent) => key(c, e)
  const up = (e: KeyboardEvent) => c.keys.delete(e.key.toLowerCase())
  const size = () => {
    c.edge = { x: 0, y: 0 }
    c.field?.resize()
  }
  const move = (e: PointerEvent) => c.move(e)
  // Stop page zoom from a pinch and page history from a sideways swipe. React wheel listeners are passive.
  const wheel = (e: WheelEvent) => {
    if (e.ctrlKey || !(e.target as Element).closest('.dialog, .standings, .shortcuts')) e.preventDefault()
  }
  // In fullscreen, let Esc cancel an order. A long press on Esc still leaves fullscreen.
  const { keyboard } = navigator as Navigator & {
    keyboard?: { lock?: (keys: string[]) => Promise<void>; unlock?: () => void }
  }
  const lock = () => {
    if (document.fullscreenElement) keyboard?.lock?.(['Escape']).catch(() => {})
  }
  lock()
  // In fullscreen, keep moving when the mouse goes on to a second monitor.
  const leave = () => {
    if (!document.fullscreenElement) c.edge = { x: 0, y: 0 }
  }
  const blur = () => {
    c.keys.clear()
    c.edge = { x: 0, y: 0 }
    c.save()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('wheel', wheel, { passive: false })
  document.addEventListener('fullscreenchange', lock)
  document.documentElement.addEventListener('mouseleave', leave)
  window.addEventListener('keyup', up)
  window.addEventListener('keydown', down)
  window.addEventListener('resize', size)
  window.addEventListener('pagehide', blur)
  window.addEventListener('blur', blur)
  return () => {
    keyboard?.unlock?.()
    window.removeEventListener('pointermove', move)
    window.removeEventListener('wheel', wheel)
    document.removeEventListener('fullscreenchange', lock)
    document.documentElement.removeEventListener('mouseleave', leave)
    window.removeEventListener('keyup', up)
    window.removeEventListener('keydown', down)
    window.removeEventListener('resize', size)
    window.removeEventListener('pagehide', blur)
    window.removeEventListener('blur', blur)
  }
}

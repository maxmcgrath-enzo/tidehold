// Keep the mouse inside the game. The browser hides its cursor while the mouse is locked and sends all input to
// one element, so this moves a cursor of our own and sends the same input to the element below that cursor.
const inputs = [
  'pointermove',
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'click',
  'dblclick',
  'wheel',
] as const

// Styles cannot see our cursor, so give each :hover rule a twin for [data-hover].
function hoverRules() {
  for (const sheet of document.styleSheets) {
    const visit = (list: CSSRuleList, owner: CSSStyleSheet | CSSMediaRule) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const rule = list[i]
        if (rule instanceof CSSMediaRule) visit(rule.cssRules, rule)
        else if (rule instanceof CSSStyleRule && rule.selectorText.includes(':hover'))
          owner.insertRule(rule.cssText.replaceAll(':hover', '[data-hover]'), i + 1)
      }
    }
    try {
      visit(sheet.cssRules, sheet)
    } catch {
      // A browser extension can add a sheet that this page may not read.
    }
  }
}
let styled = false

export const locked = () => !!document.pointerLockElement
export function lockMouse(root: HTMLElement, refused = () => {}) {
  if (locked() || !matchMedia('(pointer: fine)').matches) return
  if (!root.requestPointerLock) return refused()
  // Browsers refuse a new lock for about a second after Esc. The next click tries again.
  void Promise.resolve(root.requestPointerLock()).catch(refused)
}
export function followMouse(root: HTMLElement, cursor: HTMLElement) {
  // The center is safe when a match locks the mouse before it moves. A corner would scroll the map.
  const at = { x: innerWidth / 2, y: innerHeight / 2 }
  let over: Element | undefined, pressed: Element | undefined
  let clicked = { time: 0, x: 0, y: 0 }

  function copy(e: MouseEvent, type: string, target: Element, extra: PointerEventInit = {}) {
    const init = {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX: at.x,
      clientY: at.y,
      button: e.button,
      buttons: e.buttons,
      shiftKey: e.shiftKey,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
      metaKey: e.metaKey,
      ...extra,
    }
    if (e instanceof WheelEvent) {
      const { deltaX, deltaY, deltaMode } = e
      target.dispatchEvent(new WheelEvent(type, { ...init, deltaX, deltaY, deltaMode }))
    } else if (type.startsWith('pointer'))
      target.dispatchEvent(
        new PointerEvent(type, { ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true }),
      )
    else target.dispatchEvent(new MouseEvent(type, init))
  }
  function hover(e: MouseEvent, next?: Element) {
    if (next === over) return
    if (over) copy(e, 'pointerout', over, { relatedTarget: next })
    if (next) copy(e, 'pointerover', next, { relatedTarget: over })
    for (const el of root.querySelectorAll('[data-hover]'))
      if (!next || !el.contains(next)) delete (el as HTMLElement).dataset.hover
    for (let el = next; el && el !== root; el = el.parentElement ?? undefined) el.setAttribute('data-hover', '')
    over = next
  }
  function relay(e: MouseEvent) {
    if (!e.isTrusted) return
    if (!locked()) {
      at.x = e.clientX
      at.y = e.clientY
      return
    }
    e.stopImmediatePropagation()
    e.preventDefault()
    if (e.type === 'pointermove') {
      at.x = Math.min(innerWidth - 1, Math.max(0, at.x + e.movementX))
      at.y = Math.min(innerHeight - 1, Math.max(0, at.y + e.movementY))
      cursor.style.transform = `translate(${at.x}px, ${at.y}px)`
    }
    const below = document.elementFromPoint(at.x, at.y) ?? root
    // A drag stays with the element where it started.
    const target = pressed ?? below
    if (e.type === 'pointermove') {
      hover(e, target)
      copy(e, e.type, target)
    } else if (e.type === 'wheel') copy(e, 'wheel', below)
    else if (e.type === 'pointerdown') {
      pressed = below
      copy(e, 'pointerdown', below)
    } else if (e.type === 'pointerup') {
      const from = pressed
      if (!e.buttons) pressed = undefined
      copy(e, 'pointerup', target)
      // The browser sends its own event to the locked element, not to the one below our cursor.
      if (e.button === 2 && from === below) copy(e, 'contextmenu', from)
      if (e.button || !from) return
      const button = from.closest('button')
      if (button ? !button.contains(below) : from !== below) return
      copy(e, 'click', from)
      const twice = e.timeStamp - clicked.time < 400 && Math.hypot(at.x - clicked.x, at.y - clicked.y) < 6
      if (twice) copy(e, 'dblclick', from)
      clicked = { time: twice ? 0 : e.timeStamp, ...at }
    }
  }
  function change() {
    pressed = undefined
    cursor.hidden = !locked()
    cursor.style.transform = `translate(${at.x}px, ${at.y}px)`
    if (locked()) {
      if (!styled) hoverRules()
      styled = true
      return
    }
    over = undefined
    for (const el of root.querySelectorAll('[data-hover]')) el.removeAttribute('data-hover')
  }
  for (const type of inputs) window.addEventListener(type, relay, { capture: true, passive: false })
  document.addEventListener('pointerlockchange', change)
  return () => {
    if (locked()) document.exitPointerLock()
    for (const type of inputs) window.removeEventListener(type, relay, { capture: true })
    document.removeEventListener('pointerlockchange', change)
  }
}

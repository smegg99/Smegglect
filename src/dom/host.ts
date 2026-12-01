// src/dom/host.ts
// The only node Smegglect adds to the host document, with an open shadow root for style containment.

export const HOST_TAG = 'smegglect-root'

/** Inline !important beats host stylesheets, including `* { ... !important }` resets. */
const HOST_STYLE = [
  'all: initial',
  'display: block',
  'position: fixed',
  'inset: 0 auto auto 0',
  'width: 0',
  'height: 0',
  'margin: 0',
  'padding: 0',
  'border: 0',
  'overflow: visible',
  'background: transparent',
  'transform: none',
  'filter: none',
  'contain: none',
  'pointer-events: none',
  'z-index: 2147483647',
].map(rule => `${rule} !important`).join('; ')

export interface OwnedHost {
  element: HTMLElement
  shadow: ShadowRoot
  mountPoint: HTMLElement
  /** True when the event passed through Smegglect's own tree. */
  inPath: (event: Event) => boolean
  /** Moves the host to the top of the top layer, above host dialogs and popovers opened since. */
  raise: () => void
  destroy: () => void
}

interface HostOptions {
  instance: string
  styles: readonly string[]
}

function supportsPopover(element: HTMLElement): boolean {
  return typeof element.showPopover === 'function' && typeof element.hidePopover === 'function'
}

function adopt(doc: Document, shadow: ShadowRoot, css: readonly string[]) {
  const Sheet = doc.defaultView?.CSSStyleSheet
  if (Sheet && 'adoptedStyleSheets' in shadow && 'replaceSync' in Sheet.prototype) {
    shadow.adoptedStyleSheets = css.map((text) => {
      const sheet = new Sheet()
      sheet.replaceSync(text)
      return sheet
    })
    return
  }
  for (const text of css) {
    const style = doc.createElement('style')
    style.textContent = text
    shadow.append(style)
  }
}

function followModals(doc: Document, element: Element, raise: () => void) {
  // A manual popover above a modal is still inert unless it descends from that dialog.
  const modals: Element[] = []
  function syncModal(opened?: Element) {
    if (opened?.matches('dialog:modal')) {
      const previous = modals.indexOf(opened)
      if (previous >= 0) modals.splice(previous, 1)
      modals.push(opened)
    }
    while (modals.length && !modals.at(-1)?.matches(':modal')) modals.pop()
    const modal = modals.at(-1) ?? doc.querySelector('dialog:modal')
    const parent = modal?.isConnected ? modal : doc.documentElement
    if (element.parentElement !== parent) parent.append(element)
  }
  function onDialog(event: Event) {
    const target = event.target as Element | null
    if (target?.localName !== 'dialog') return
    syncModal(target)
    raise()
  }
  doc.addEventListener('toggle', onDialog, true)
  doc.addEventListener('close', onDialog, true)
  const Observer = doc.defaultView?.MutationObserver
  const observer = Observer && new Observer(() => {
    if (!element.isConnected) {
      syncModal()
      raise()
    }
  })
  observer?.observe(doc.documentElement, { childList: true, subtree: true })
  syncModal()

  return () => {
    observer?.disconnect()
    doc.removeEventListener('toggle', onDialog, true)
    doc.removeEventListener('close', onDialog, true)
  }
}

export function createHost(doc: Document, options: HostOptions): OwnedHost {
  const element = doc.createElement(HOST_TAG)
  element.setAttribute('data-instance', options.instance)
  element.setAttribute('style', HOST_STYLE)
  const shadow = element.attachShadow({ mode: 'open' })
  adopt(doc, shadow, options.styles)
  const mountPoint = doc.createElement('div')
  mountPoint.className = 'sg-mount'
  shadow.append(mountPoint)

  const topLayer = supportsPopover(element)
  if (topLayer) element.setAttribute('popover', 'manual')
  doc.documentElement.append(element)

  const releaseModal = followModals(doc, element, raise)

  function raise() {
    if (!topLayer || !element.isConnected) return
    try {
      if (element.matches(':popover-open')) element.hidePopover()
      element.showPopover()
    }
    catch {
      // A host that removed popover support or an unexpected state keeps the fixed-position fallback.
    }
  }
  raise()

  return {
    element,
    shadow,
    mountPoint,
    inPath: event => event.composedPath().includes(element),
    raise,
    destroy() {
      releaseModal()
      if (topLayer && element.matches(':popover-open')) element.hidePopover()
      element.remove()
    },
  }
}

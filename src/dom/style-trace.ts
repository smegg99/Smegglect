// src/dom/style-trace.ts
import { cleanText } from '../core/redact'
import type { MeasurementProperty, StyleTrace } from '../core/model'
import { windowOf } from './window'

// Remember only the properties the reporter opened. Re-read them when capturing the actual issue.
const inspected = new WeakMap<Element, Set<MeasurementProperty>>()
const unit = String.raw`(?:[-\d.]+(?:%|[a-z]+)?|auto|normal|none)`
const lengths = new RegExp('^' + unit + '(?:\\s+' + unit + '){0,3}$', 'i')
const variable = /^var\(\s*(--[\w-]{1,60})(?:,\s*([-\d.]+[a-z%]*))?\s*\)$/i

function properties(property: MeasurementProperty) {
  if (property === 'padding') return ['padding-top', 'padding-right', 'padding-bottom', 'padding-left']
  if (property === 'gap') return ['row-gap', 'column-gap']
  return [property, 'min-' + property, 'max-' + property]
}

function observed(element: Element, property: MeasurementProperty, computed: CSSStyleDeclaration) {
  const names = properties(property)
  const values = names.map(name => name + ' ' + computed.getPropertyValue(name))
  if (property === 'height' || property === 'width') {
    values.unshift('border-box bounds ' + element.getBoundingClientRect()[property] + 'px')
    values.push('box-sizing ' + computed.boxSizing)
    let insets = 0
    for (const edge of property === 'height' ? ['top', 'bottom'] : ['left', 'right']) {
      insets += parseFloat(computed.getPropertyValue('padding-' + edge))
        + parseFloat(computed.getPropertyValue('border-' + edge + '-width'))
      values.push('padding-' + edge + ' ' + computed.getPropertyValue('padding-' + edge))
      values.push('border-' + edge + ' ' + computed.getPropertyValue('border-' + edge + '-width'))
    }
    const used = computed.getPropertyValue(property)
    if (used.endsWith('px') && Number.isFinite(insets)) {
      const content = Math.max(0, parseFloat(used) - (computed.boxSizing === 'border-box' ? insets : 0))
      values.push('content box ' + content + 'px')
    }
  }
  return values
}

function trace(element: Element, property: MeasurementProperty): StyleTrace {
  const win = windowOf(element.ownerDocument)
  const computed = win.getComputedStyle(element)
  const names = properties(property)
  const values = observed(element, property, computed)
  const declarations: string[] = []
  function record(style: CSSStyleDeclaration, selector: string) {
    for (const name of names) {
      const value = style.getPropertyValue(name).trim()
      const token = variable.exec(value)?.[1]
      if (!value || (!lengths.test(value) && !token) || declarations.length >= 10) continue
      const priority = style.getPropertyPriority(name) ? ' !important' : ''
      let line = `${selector} { ${name}: ${value}${priority} }`
      if (token) {
        const resolved = computed.getPropertyValue(token).trim()
        if (lengths.test(resolved)) line += ' (' + token + ' = ' + resolved + ')'
      }
      declarations.push(cleanText(line, 220))
    }
  }
  const inline = (element as HTMLElement).style
  if (inline) record(inline, '[inline]')
  let remaining = 4096
  function visit(rules: CSSRuleList) {
    for (const rule of rules) {
      if (--remaining < 0 || declarations.length >= 10) return
      if (rule instanceof win.CSSStyleRule && element.matches(rule.selectorText)) {
        // Attribute tests can contain private application values.
        record(rule.style, cleanText(rule.selectorText.replace(/\[[^\]]*\]/g, '[…]'), 100))
      }
      else if (rule instanceof win.CSSMediaRule && win.matchMedia(rule.conditionText).matches) {
        visit(rule.cssRules)
      }
      else if (rule instanceof win.CSSSupportsRule && win.CSS.supports(rule.conditionText)) {
        visit(rule.cssRules)
      }
      else if (rule.constructor.name === 'CSSLayerBlockRule') visit((rule as CSSGroupingRule).cssRules)
    }
  }
  const root = element.getRootNode() as Document | ShadowRoot
  for (const sheet of [...(root.styleSheets ?? []), ...(root.adoptedStyleSheets ?? [])]) {
    if (remaining <= 0 || sheet.disabled) continue
    try {
      if (!sheet.media.mediaText || win.matchMedia(sheet.media.mediaText).matches) visit(sheet.cssRules)
    }
    catch { /* Cross-origin sheets and unsupported selectors cannot establish a declaration. */ }
  }
  return { property, computed: values.map(value => cleanText(value, 100)), declarations }
}

export function inspectStyle(element: Element, property: MeasurementProperty): StyleTrace {
  const set = inspected.get(element) ?? new Set()
  set.add(property)
  inspected.set(element, set)
  return trace(element, property)
}

export function inspectedStyles(element: Element) {
  const set = inspected.get(element)
  return set && Array.from(set, property => trace(element, property))
}

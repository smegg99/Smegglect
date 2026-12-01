// src/vite/template.ts
import { createRequire } from 'node:module'
import { relative } from 'node:path'
import type { TemplateChildNode } from '@vue/compiler-core'
import MagicString from 'magic-string'

const builtins = new Set(['Teleport', 'Suspense', 'KeepAlive', 'Transition', 'component'])

/** Attach each app call site through a reserved VNode hook. */
export function templateSites(code: string, id: string, root: string) {
  if (!id.endsWith('.vue') || id.includes('/node_modules/')) return
  const file = relative(root, id).replaceAll('\\', '/')
  if (file.startsWith('../') || file.length > 512) return
  const require = createRequire(id)
  const compiler: typeof import('vue/compiler-sfc') = require('vue/compiler-sfc')
  const template = compiler.parse(code, { filename: id }).descriptor.template
  if (!template?.ast || template.lang || template.src) return
  const source = new MagicString(code)
  const visit = (node: TemplateChildNode) => {
    if (node.type !== 1) return
    if (node.tagType === 1 && !builtins.has(node.tag)) {
      const { line, column, offset } = node.loc.start
      const prop = node.props.find(prop => prop.type === 6 && prop.name === 'density')
      const density = prop?.type === 6 ? prop.value?.content : undefined
      const site = JSON.stringify({ file, line, column, component: node.tag, density })
        .replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
      const hook = `vnode => { vnode.__smegglectSite = ${site} }`
      // Object binding lets Vue merge user-provided VNode hooks with these.
      const binding = ` v-bind="{onVnodeBeforeMount: ${hook}, onVnodeBeforeUpdate: ${hook}}"`
      // A second bare v-bind would be a duplicate attribute. Preserve the author's binding there.
      if (!node.props.some(prop => prop.type === 7 && prop.name === 'bind' && !prop.arg)) {
        source.appendLeft(offset + node.tag.length + 1, binding)
      }
    }
    node.children.forEach(visit)
  }
  template.ast.children.forEach(visit)
  if (source.hasChanged()) {
    return { code: source.toString(), map: source.generateMap({ hires: true, source: id }) }
  }
}

// src/bridge/doctor.ts
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { isObj } from '../core/shape'
import { BRIDGE_FILE, readBridgeFile } from './bridge-file'
import { configuredClients } from './bridge-root'
import { brokerClient } from './client'
import { findCli, missingMcp } from './init'

interface Observation { state: string, next?: string }
function agentActivity(agent: Record<string, unknown>): Observation {
  const names: Record<string, string> = { codex: 'Codex', claude: 'Claude Code' }
  const name = names[String(agent.kind)] ?? 'agent'
  const seen = agent.kind ? name + ' seen, idle' : 'none observed'
  const activity = agent.listening ? [name + ' listening'] : []
  for (const kind of Array.isArray(agent.claims) ? agent.claims : []) {
    activity.push((names[String(kind)] ?? 'agent') + ' holds open work')
  }
  return { state: activity.join(', ') || seen }
}

export async function diagnose(root: string) {
  const checks: Record<string, Observation> = { project: { state: root } }
  try {
    const cli = await findCli(root)
    checks.package = { state: cli }
    const missing = missingMcp(join(root, cli))
    checks.dependencies = missing.length
      ? { state: 'missing ' + missing.join(', '), next: 'Install these dev dependencies beside smegglect.' }
      : { state: 'available' }
  }
  catch (error) {
    checks.package = { state: 'unresolved',
      next: error instanceof Error ? error.message : 'Install smegglect.' }
    checks.dependencies = { state: 'unknown' }
  }
  const clients = Object.entries(configuredClients(root))
    .filter(([, configured]) => configured).map(([name]) => name)
  checks.clients = clients.length ? { state: clients.join(', ') }
    : { state: 'none configured',
      next: 'For agent handoff, run init or init --agent codex. Copy and download work offline.' }
  const file = existsSync(join(root, '.smegglect', BRIDGE_FILE))
  const bridge = readBridgeFile(root)
  const missing = file ? 'invalid' : 'absent'
  checks.discovery = { state: bridge ? 'present' : missing }
  checks.broker = { state: 'unverified', next: 'For live handoff, start the dev server with bridge enabled.' }
  checks.pages = { state: 'unknown' }
  checks.mapping = { state: 'unknown' }
  checks.agent = { state: 'unknown' }
  if (!bridge) return checks
  try {
    const reply = await brokerClient(root, undefined, AbortSignal.timeout(18000))
      .get<unknown>('/v1/diagnostics')
    if (reply.status !== 200 || !isObj(reply.body) || reply.body.root !== root) {
      checks.broker = { state: 'unexpected reply ' + reply.status,
        next: 'Restart the matching project dev server and broker.' }
      return checks
    }
    const { pages, mapping, agent } = reply.body
    checks.broker = { state: 'reachable and authenticated' }
    checks.pages = pages
      ? { state: String(pages) } : { state: 'none', next: 'Open the app and expand the overlay.' }
    checks.mapping = mapping === 'exact' || mapping === 'component' ? { state: mapping }
      : { state: mapping === 'visual-only' ? 'visual-only' : 'unverified',
          next: 'Pick a Vue control in the dev build and rerun doctor.' }
    if (isObj(agent)) checks.agent = agentActivity(agent)
  }
  catch {
    checks.broker = { state: 'discovery present, broker unreachable',
      next: 'Restart the project dev server or bridge.' }
  }
  return checks
}

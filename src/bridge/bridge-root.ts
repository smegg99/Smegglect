// src/bridge/bridge-root.ts
// The one folder where the broker, the MCP server, `wait` and the page's source paths meet:
// the project folder the agent works in, which `init` wired.

import { CODEX_CONFIG, codexServer } from './codex-config'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'

/** Client configuration found at this project root. */
export function configuredClients(dir: string) {
  let codex = false
  try { codex = codexServer(readFileSync(resolve(dir, CODEX_CONFIG), 'utf8')) !== undefined }
  catch { /* Missing or invalid config. */ }
  return { claude: claudeWired(dir), codex }
}

function claudeWired(dir: string): boolean {
  let config: unknown
  try {
    config = JSON.parse(readFileSync(resolve(dir, '.mcp.json'), 'utf8'))
  }
  catch {
    // No file, or one that is not JSON: not wired here.
    return false
  }
  if (typeof config !== 'object' || config === null) return false
  const servers = (config as { mcpServers?: unknown }).mcpServers
  return typeof servers === 'object' && servers !== null && 'smegglect' in servers
}

/**
 * The bridge root for a dev server: `configured` when given (relative to the dev root), else the nearest
 * configured project or Wails frontend parent, then the nearest local installation.
 */
export function bridgeRootFor(devRoot: string, configured?: string): string {
  const start = resolve(devRoot)
  if (configured) return isAbsolute(configured) ? configured : resolve(start, configured)
  let installed: string | undefined
  for (let dir = start; ; dir = dirname(dir)) {
    const clients = configuredClients(dir)
    if (clients.claude || clients.codex) return dir
    if (existsSync(resolve(dir, 'go.mod')) && existsSync(resolve(dir, 'frontend/package.json'))) return dir
    if (!installed && existsSync(resolve(dir, 'node_modules/smegglect/dist/bridge-cli.js'))) installed = dir
    if (existsSync(resolve(dir, '.git')) || dirname(dir) === dir) return installed ?? start
  }
}

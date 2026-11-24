// src/bridge/codex-config.ts
import { parseTOML } from 'confbox/toml'
import { isObj } from '../core/shape'

export const CODEX_CONFIG = '.codex/config.toml'

export function codexServer(raw: string): unknown {
  try {
    const config = parseTOML(raw)
    if (!isObj(config) || config.mcp_servers === undefined) return undefined
    if (isObj(config.mcp_servers)) return config.mcp_servers.smegglect
  }
  catch { /* Keep TOML parser excerpts out of diagnostics. */ }
  throw Error('Check the TOML syntax and mcp_servers table in ' + CODEX_CONFIG)
}

/** Preserve comments, order, extra settings and line endings by appending only the missing table. */
export function withCodexServer(before: string | null, cli: string) {
  const raw = before ?? ''
  const args = [cli, 'mcp', '--root', '.']
  const existing = codexServer(raw)
  if (existing !== undefined) {
    if (isObj(existing) && existing.command === 'node'
      && JSON.stringify(existing.args) === JSON.stringify(args)
      && existing.cwd === '.' && existing.enabled !== false && existing.url === undefined) return raw
    throw Error('Conflicting [mcp_servers.smegglect] in ' + CODEX_CONFIG
      + '. Rename or remove that server table, then rerun init --agent codex.')
  }
  const nl = raw.includes('\r\n') ? '\r\n' : '\n'
  const block = ['[mcp_servers.smegglect]', 'command = "node"', 'cwd = "."',
    'args = ' + JSON.stringify(args), ''].join(nl)
  const result = raw + (raw.length ? nl + nl : '') + block
  codexServer(result)
  return result
}

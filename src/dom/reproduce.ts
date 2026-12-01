// src/dom/reproduce.ts
import type { Issue } from '../core/model'
import type { EngineContext } from './engine/context'
import type { IssueCheck } from './check'

/** Only callbacks registered by this host can be invoked, by the action bound to the reported issue. */
export async function reproduceIssue(
  context: EngineContext, issue: Issue,
): Promise<IssueCheck['reproduction']> {
  const setup = issue.intent.reproduction
  if (!setup) return undefined
  const action = context.options.actions?.find(entry => entry.id === setup.action)
  if (!action) return 'unavailable'
  const controller = new AbortController()
  const expired = new Promise<'timeout'>(resolve => {
    controller.signal.addEventListener('abort', () => resolve('timeout'), { once: true })
  })
  const timer = setTimeout(() => controller.abort(), 3000)
  try {
    const ready = Promise.resolve(action.run(setup.params ?? {}, controller.signal))
      .then(() => 'ready' as const)
    return await Promise.race([ready, expired])
  }
  catch {
    return 'failed'
  }
  finally {
    clearTimeout(timer)
    controller.abort()
  }
}

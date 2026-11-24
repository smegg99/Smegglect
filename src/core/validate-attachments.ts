// src/core/validate-attachments.ts
import { ATTACHMENT_MAX_BYTES, attachmentExtension } from './attachments'
import { LIMITS, isId } from './limits'
import { isNum, isObj, isStr, oneOf, type Obj } from './shape'
import type { Problems } from './validate'

const REVIEWS: ReadonlySet<string> = new Set(['pending', 'approved'])

function checkAttachment(value: unknown, at: string, ids: Set<string>, out: Problems): void {
  if (!isObj(value) || !isId(value.id) || !isId(value.issueId)) {
    out.push(`${at}: invalid`)
    return
  }
  if (!oneOf(REVIEWS, value.review)) out.push(`${at}.review: invalid`)
  const image = typeof value.mime === 'string' && attachmentExtension(value.mime) !== undefined
  if (!image) out.push(`${at}.mime: not an image type`)
  const sized = isNum(value.size) && value.size >= 0 && value.size <= ATTACHMENT_MAX_BYTES
  if (!sized) out.push(`${at}.size: invalid`)
  if (!isStr(value.name, LIMITS.text)) out.push(`${at}.name: bounded string expected`)
  ids.add(value.id)
}

/** The batch's attachments, and that every issue names only attachments the batch has. */
export function checkAttachments(batch: Obj, out: Problems): void {
  const { attachments, issues } = batch
  if (!Array.isArray(attachments)) {
    out.push('attachments: list expected')
    return
  }
  const ids = new Set<string>()
  attachments.forEach((attachment, i) => checkAttachment(attachment, `attachments[${i}]`, ids, out))
  if (!Array.isArray(issues)) return
  issues.forEach((issue, i) => {
    const refs: unknown[] = isObj(issue) && Array.isArray(issue.attachments) ? issue.attachments : []
    for (const ref of refs) {
      const known = typeof ref === 'string' && ids.has(ref)
      if (!known) out.push(`issues[${i}].attachments: unknown ${String(ref)}`)
    }
  })
}

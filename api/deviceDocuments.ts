import { request } from '@jetlinks-web/core'
import type { DeviceDocumentType } from './device-library/types'

export type DocumentTarget = { kind: 'instance' | 'product'; id: string; productId?: string }
export type DeviceDocument = {
  id: string
  documentType: DeviceDocumentType | string
  name?: string
  i18nName?: string
  fileId?: string
  i18nFileId?: string
  i18nMessages?: Record<string, Record<string, string>>
  sortIndex?: number
  createTime?: number
  modifyTime?: number
  parseState?: 'pending' | 'parsing' | 'parsed' | 'failed'
  publishState?: 'unpublished' | 'publishing' | 'published' | 'failed'
  inherited?: boolean
  knowledgeResourceId?: string
  knowledgePreviousResourceId?: string
  knowledgeStatus?: string | { value: string; text: string }
  knowledgeMessage?: string
}
export type DocumentDraft = Pick<DeviceDocument, 'documentType' | 'name' | 'fileId' | 'i18nMessages' | 'sortIndex'> & { id?: string }

type Result<T> = { success?: boolean; result?: T; data?: T; message?: string }
const documentsPath = (target: DocumentTarget) => `/device/${target.kind}/${encodeURIComponent(target.id)}/documents`
const sort = [{ name: 'sortIndex', order: 'asc' }, { name: 'createTime', order: 'desc' }, { name: 'id', order: 'asc' }]

function unwrap<T>(response: Result<T> | T): T {
  if (response && typeof response === 'object' && 'success' in response && response.success === false) {
    throw new Error(response.message)
  }
  const wrapped = response as Result<T> | undefined
  return (wrapped?.result ?? wrapped?.data ?? response) as T
}

export async function listBoundDocuments(target: DocumentTarget) {
  const response = unwrap(await request.post(`${documentsPath(target)}/_query`, { paging: false, sorts: sort }) as Result<DeviceDocument[]>)
  return Array.isArray(response) ? response : []
}

export async function saveBoundDocument(target: DocumentTarget, draft: DocumentDraft) {
  unwrap(await request.patch(documentsPath(target), [draft]))
}

export async function removeBoundDocument(target: DocumentTarget, id: string) {
  unwrap(await request.remove(`${documentsPath(target)}/${encodeURIComponent(id)}`))
}

async function knowledgeAction(target: DocumentTarget, id: string, action: 'import' | 'retry') {
  unwrap(await request.post(`${documentsPath(target)}/${encodeURIComponent(id)}/_knowledge/${action}`))
}

export const importBoundDocumentToKnowledge = (target: DocumentTarget, id: string) => knowledgeAction(target, id, 'import')
export const retryBoundDocumentKnowledge = (target: DocumentTarget, id: string) => knowledgeAction(target, id, 'retry')

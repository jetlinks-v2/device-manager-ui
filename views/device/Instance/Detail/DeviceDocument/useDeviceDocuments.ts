import { onScopeDispose, ref, watch, type Ref } from 'vue'
import type { ConditionFilterChangePayload, ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import { getFileUrlById } from '@jetlinks-web-core/api/comm'
import { listBoundDocuments, removeBoundDocument, saveBoundDocument,
  importBoundDocumentToKnowledge, retryBoundDocumentKnowledge,
  type DeviceDocument, type DocumentDraft, type DocumentTarget } from '@device-manager-ui/api/deviceDocuments'

export const documentTypes = {
  'access-guide': 'DeviceDocument.type.accessGuide',
  'protocol-doc': 'DeviceDocument.type.protocolDoc',
  maintenance: 'DeviceDocuments.maintenance',
  'market-doc': 'DeviceDocument.type.marketDoc',
  other: 'DeviceDocument.type.other',
} as const

export const documentName = (document: DeviceDocument) => document.i18nName || document.name || '—'
const knownDocumentType = (type: string) => Object.prototype.hasOwnProperty.call(documentTypes, type) ? type as keyof typeof documentTypes : 'other'
export const documentTypeKey = (type: string) => documentTypes[knownDocumentType(type)]
export const documentFileId = (document: DeviceDocument) => document.i18nFileId || document.fileId
export const documentFileUrl = (document: DeviceDocument, download = false) => {
  const id = documentFileId(document)
  if (!id) return undefined
  const url = getFileUrlById(id)
  return download ? `${url}${url.includes('?') ? '&' : '?'}attachment=true` : url
}
export const documentSourceKey = (inherited?: boolean) => inherited ? 'DeviceDocuments.inherited' : 'DeviceDocuments.local'

function inheritedTarget(target: DocumentTarget): DocumentTarget | undefined {
  return target.kind === 'instance' && target.productId ? { kind: 'product', id: target.productId } : undefined
}

async function withInheritance<T>(target: DocumentTarget, load: (scope: DocumentTarget) => Promise<T>) {
  const own = load(target)
  const parent = inheritedTarget(target)
  const inherited = parent ? load(parent) : Promise.resolve(undefined)
  const [base, product] = await Promise.allSettled([own, inherited])
  if (base.status === 'rejected') throw base.reason
  return { base: base.value, inherited: product.status === 'fulfilled' ? product.value : undefined, limited: product.status === 'rejected' }
}

// Conditions are applied to the merged list, so inherited and local rows share one pager.
function matchesDocument(document: DeviceDocument, terms: ConditionFilterTerm[]): boolean {
  return terms.reduce<boolean | undefined>((result, term) => {
    let matched = false
    if (term.terms) {
      matched = matchesDocument(document, term.terms)
    } else if (term.column === 'name') {
      const name = documentName(document).toLocaleLowerCase()
      const value = String(term.value).toLocaleLowerCase()
      // ConditionFilter wraps a contains term in % and escapes literal percent signs and backslashes.
      matched = term.termType === 'like'
        ? name.includes(value.slice(1, -1).replace(/\\([\\%])/g, '$1'))
        : term.termType === 'eq' && name === value
    } else if (term.column === 'documentType') {
      const type = knownDocumentType(document.documentType)
      matched = term.termType === 'in' && Array.isArray(term.value)
        ? term.value.includes(type)
        : term.termType === 'eq' && term.value === type
    }
    if (result === undefined) return matched
    return term.type === 'or' ? result || matched : result && matched
  }, undefined) ?? true
}

export function useDeviceDocuments(target: Readonly<Ref<DocumentTarget>>) {
  const documents = ref<DeviceDocument[]>([]), loading = ref(false), failed = ref(false), limited = ref(false)
  const filterTerms = ref<ConditionFilterTerm[]>([])
  const tableParams = ref<{ terms: ConditionFilterTerm[] }>({ terms: [] })
  let generation = 0
  async function load() {
    const request = ++generation
    if (!target.value.id) return
    loading.value = true
    failed.value = limited.value = false
    try {
      const result = await withInheritance(target.value, listBoundDocuments)
      if (generation !== request) return
      const rows = [...result.base, ...(result.inherited ?? []).map(document => ({ ...document, inherited: true }))]
      documents.value = rows
      limited.value = result.limited
    } catch {
      if (generation === request) failed.value = true
    } finally {
      if (generation === request) loading.value = false
    }
  }
  watch(target, () => {
    documents.value = []
    void load()
  }, { immediate: true })
  onScopeDispose(() => { ++generation })

  function submitFilter(payload: ConditionFilterChangePayload) {
    tableParams.value = { terms: payload.terms }
  }

  async function queryListPage({ terms = [], pageIndex = 0, pageSize = 12 }: {
    terms?: ConditionFilterTerm[]; pageIndex?: number; pageSize?: number
  }) {
    const rows = documents.value.filter(document => matchesDocument(document, terms))
    return {
      success: true,
      result: { data: rows.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize), total: rows.length, pageIndex, pageSize },
    }
  }

  async function save(draft: DocumentDraft) {
    const scope = target.value
    await saveBoundDocument(scope, draft)
    if (scope === target.value) await load()
  }
  async function remove(document: DeviceDocument) {
    if (document.inherited) return
    const scope = target.value
    await removeBoundDocument(scope, document.id)
    if (scope === target.value) await load()
  }
  async function importToKnowledge(document: DeviceDocument) {
    if (document.inherited) return
    const scope = target.value
    await importBoundDocumentToKnowledge(scope, document.id)
    if (scope === target.value) await load()
  }
  async function retryKnowledge(document: DeviceDocument) {
    if (document.inherited) return
    const scope = target.value
    await retryBoundDocumentKnowledge(scope, document.id)
    if (scope === target.value) await load()
  }
  return {
    documents, loading, failed, limited, filterTerms, tableParams, submitFilter, queryListPage,
    load, save, remove, importToKnowledge, retryKnowledge,
  }
}

export function knowledgeStatusValue(document: DeviceDocument) {
  const status = document.knowledgeStatus
  return typeof status === 'string' ? status : status?.value
}

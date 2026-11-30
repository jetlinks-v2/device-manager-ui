import { request } from '@jetlinks-web/core'

export interface LatestSource {
  kind: 'property' | 'metric'
  relation: 'self' | 'parent' | 'linked'
  rootType: 'product' | 'device'
  rootId: string
  configId?: string
  targetType?: string
  targetId?: string
  templateId?: string
  scopeVersion?: string
  compatible?: boolean
  metadataId: string
  fieldPath: string
}
export interface LatestCandidate {
  source: LatestSource
  name: string
  origin: string
  valueType: { type: string; unit?: string; [key: string]: unknown }
  operators: string[]
  enabled: boolean
}
export interface LatestFilterValue {
  source: LatestSource
  operator: string
  value?: unknown
  label?: string
  unit?: string
}
export interface LatestCandidatePage { items: LatestCandidate[]; nextCursor?: string }
export interface LatestPageValue {
  source: LatestSource; name: string; unit?: string; namespace: string; targetType: string; targetId: string
  value: unknown; timestamp?: number; state?: string; attributes?: unknown
}

export async function queryLatestCandidates(params: {
  rootType: string; rootId: string; kind: string; relation: string; keyword?: string; cursor?: string
}): Promise<LatestCandidatePage> {
  const response = await request.get('/device/instance/latest/candidates', params)
  return response.result
}

export async function resolveLatestSources(sources: LatestSource[]): Promise<LatestCandidate[]> {
  const response = await request.post('/device/instance/latest/resolve', sources)
  return response.result
}

/** 展示名称只用于回显；查询只提交原始引用、操作符和值。 */
export function latestConditionTerm(value: LatestFilterValue | undefined, type?: string) {
  if (!value?.source || !value.operator) return undefined
  return { column: 'id', termType: 'latest-value', type,
    value: { source: value.source, operator: value.operator, value: value.value } }
}

export function latestCandidateKey(candidate: LatestCandidate): string {
  const { compatible: _compatible, ...reference } = candidate.source
  return JSON.stringify(reference)
}

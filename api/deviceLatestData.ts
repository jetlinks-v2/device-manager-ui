export interface LatestSource {
  kind: 'property' | 'tag' | 'metric'
  relation: 'self' | 'parent' | 'linked'
  rootType: string
  rootId: string | null
  configId?: string
  targetType?: string
  targetId?: string
  templateId?: string
  metadataId: string
  fieldPath: string
}

/** 结果已有的时间与质量事实；输入处理时间不代表计算完成时间。 */
export interface LatestResultMetadata {
  evaluationTime?: number
  windowStart?: number
  windowEnd?: number
  inputTimeStart?: number
  inputTimeEnd?: number
  reason?: string
  quality?: {
    stale?: boolean | null
    estimated?: boolean | null
    attributes?: { validUntil?: number }
  }
}

/** 本页展示值保留稳定字段、具体声明和实际结果身份。 */
export interface LatestPageValue {
  column: string
  entryId: string
  source: LatestSource
  name: string
  valueType: { type: string; [key: string]: unknown }
  origin?: string
  unit?: string
  namespace: string
  targetType: string
  targetId: string
  value: unknown
  timestamp?: number
  valueSince?: number | null
  durationMillis?: number | null
  state?: string
  attributes?: LatestResultMetadata
}

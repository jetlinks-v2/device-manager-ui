import { gatewayCatalog, readGatewayPoint, localCollectorCatalog, getMetadataMapById, metadataMapById, query as queryDevices } from '../../../api/instance'
import type { ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'

export interface PropertyRule {
  metadataType: 'property'
  metadataId: string
  metadataName?: string
  originalId: string
  customMapping: boolean
  others?: { mappingType?: string; sourceDeviceId?: string; sourceCollectorId?: string }
}
export interface CatalogItem {
  id: string
  name: string
  provider?: string
  collectorId?: string
  collectorName?: string
  channelId?: string
  channelName?: string
  pointKey?: string
  pointRead?: 'report' | 'driver'
  valueType?: 'number' | 'boolean' | 'string' | 'array'
  lastValue?: unknown
  lastTimestamp?: number
  pointNumber?: number
  collectorNumber?: number
  interval?: number
  accessModes?: (string | { value: string; text?: string })[]
}
export interface CatalogPage {
  collectorContextSearch?: boolean
  data: CatalogItem[]
  total: number
}
export type CatalogKind = 'gateway' | 'channel' | 'collector' | 'point'
const catalogFields: Record<CatalogKind, string[]> = {
  gateway: ['id', 'name'],
  channel: ['id', 'name', 'provider', 'collectorNumber'],
  collector: ['id', 'name', 'channelId', 'channelName', 'provider', 'pointNumber'],
  point: ['id', 'name', 'pointKey', 'collectorId']
}
export const reportType = 'collectorReportMapping'

function result<T>(response: { success: boolean; result: T; message?: string }): T {
  if (!response.success) throw new Error(response.message)
  return response.result
}
export async function readProperties(deviceId: string): Promise<PropertyRule[]> {
  const rows: PropertyRule[] = result(await getMetadataMapById('device', deviceId))
  return rows.filter((row) => row.metadataType === 'property')
}
// null 专指平台本机目录；没有父网关的 Agent 不进入目录选择。
export type GatewayScope = string | null
export function binding(propertyId: string, gatewayId: GatewayScope, pointId: string, collectorId: string) {
  // 上报地址是点位实体 ID；pointKey 仅供用户区分同名点位。
  return {
    metadataType: 'property' as const,
    metadataId: propertyId,
    originalId: pointId,
    others: { mappingType: reportType, ...(gatewayId === null ? { sourceCollectorId: collectorId } : { sourceDeviceId: gatewayId }) }
  }
}
export type Binding = ReturnType<typeof binding>
export function unbinding(metadataId: string) {
  return { metadataType: 'property' as const, metadataId, originalId: '' as const }
}
export type Unbinding = ReturnType<typeof unbinding>
export async function saveBindings(deviceId: string, changes: (Binding | Unbinding)[]) {
  result(await metadataMapById('device', deviceId, changes))
}
export function sameSource(rule: PropertyRule | undefined, change: Pick<PropertyRule, 'originalId' | 'others'>) {
  return (
    !!rule?.customMapping &&
    rule.originalId === change.originalId &&
    rule.others?.mappingType === change.others?.mappingType &&
    rule.others?.sourceDeviceId === change.others?.sourceDeviceId &&
    rule.others?.sourceCollectorId === change.others?.sourceCollectorId
  )
}

export async function catalog(
  kind: CatalogKind,
  gateway: GatewayScope,
  collector: string,
  pageIndex: number,
  pageSize: number,
  filter: ConditionFilterTerm[] = [],
  includes = catalogFields[kind]
): Promise<CatalogPage> {
  const terms: ConditionFilterTerm[] = []
  if (kind === 'gateway')
    terms.push({
      column: 'productId$product-info',
      value: [{ column: 'accessProvider', value: 'agent-device-gateway' }]
    })
  if (kind === 'point' && collector) terms.push({ column: 'collectorId', value: collector })
  // 搜索条件中的 OR 只能在已选择的网关和采集器内生效。
  if (filter.length) terms.push({ terms: filter })
  const query = { pageIndex, pageSize, terms, sorts: [{ name: 'id', order: 'asc' }], includes }
  if (kind === 'gateway') return result(await queryDevices(query))
  if (gateway === null) return result(await localCollectorCatalog(kind, query))
  // 精简网关和完整 Edge 都提供数采命令，只有完整 Edge 装配了 HTTP 代理。
  if (kind === 'point') query.includes = [...includes, 'pointRead', 'valueType']
  const [page] = result(await gatewayCatalog<CatalogPage>(gateway, kind, query))
  if (!page) throw new Error()
  return result(page)
}

export async function pointSample(gateway: string, collector: string, id: string, live: boolean) {
  if (live) {
    const [response] = result(await readGatewayPoint(gateway, collector, id))
    if (!response) throw new Error()
    const samples = result(response)
    if (!Array.isArray(samples)) throw new Error()
    const sample = samples.find((item) => item.pointId === id)
    if (!sample || sample.parsedData == null || sample.timestamp == null) throw new Error()
    return { value: sample.parsedData, timestamp: sample.timestamp }
  }
  const page = await catalog('point', gateway, collector, 0, 1, [{ column: 'id', value: id }], [
    'id', 'collectorId', 'lastValue', 'lastTimestamp'
  ])
  const point = page.data[0]
  if (point?.id !== id || point.collectorId !== collector || !point.pointRead) throw new Error()
  if (point.lastTimestamp == null) return
  return { value: point.lastValue, timestamp: point.lastTimestamp }
}

/** 分批按名称查所选采集器，并读完每组的全部页；不能把当前页的第一个同名点判成唯一。 */
export async function matchingPoints(gateway: GatewayScope, collector: string, rows: PropertyRule[], active: () => boolean) {
  const names = [...new Set(rows.flatMap((row) => (!row.customMapping && row.metadataName ? [row.metadataName] : [])))]
  const byName = new Map<string, CatalogItem[]>()
  const seen = new Set<string>()
  const size = 100
  for (let start = 0; start < names.length && active(); start += size) {
    const group = names.slice(start, start + size)
    for (let page = 0; active(); page++) {
      const { data, total } = await catalog('point', gateway, collector, page, size, [
        { column: 'name', termType: 'in', value: group }
      ])
      for (const point of data) {
        if (point.collectorId !== collector || !group.includes(point.name) || seen.has(point.id)) continue
        seen.add(point.id)
        const hits = byName.get(point.name) || []
        hits.push(point)
        byName.set(point.name, hits)
      }
      if (data.length < Math.min(size, total - page * size)) throw new Error() // 不完整的点表不能用于自动匹配。
      if ((page + 1) * size >= total) break
    }
  }
  return byName
}

/** 同名点排在整个点表前面，而非仅在当前页置顶。其余点位仍用原目录分页，不拉全表。 */
export function rankedPointPages(
  gateway: GatewayScope,
  collector: string,
  name: string,
  size: number,
  terms: ConditionFilterTerm[]
) {
  const query = (same: boolean, page: number) =>
    catalog('point', gateway, collector, page, size, [
      ...(terms.length ? [{ terms }] : []),
      { column: 'name', termType: same ? 'eq' : 'not', value: name }
    ])
  let first: CatalogPage | undefined
  return async (page: number): Promise<CatalogPage> => {
    first ??= await query(true, 0)
    const offset = page * size
    const fromSame = Math.max(0, Math.min(size, first.total - offset))
    const restOffset = Math.max(0, offset - first.total)
    const restPage = Math.floor(restOffset / size)
    const [head, rest] = await Promise.all([page && fromSame ? query(true, page) : first, query(false, restPage)])
    const data = [...head.data.slice(0, fromSame), ...rest.data.slice(restOffset % size)].slice(0, size)
    if (data.length < size && (restPage + 1) * size < rest.total) {
      const next = await query(false, restPage + 1)
      data.push(...next.data.slice(0, size - data.length))
    }
    return { data, total: first.total + rest.total }
  }
}

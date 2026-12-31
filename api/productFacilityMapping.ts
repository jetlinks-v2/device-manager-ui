import type { BusinessTypeDefinition } from '@jetlinks-web-core/object-capability/businessTypes'
import type { MappingRequest } from '@jetlinks-web-core/object-capability/modelMapping'
import type { ObjectModel } from '@jetlinks-web-core/object-capability/types'
import { objectCapabilitiesApi } from '@jetlinks-web-core/object-capability/api'
import { compatible, templateChoices, templateTargets } from '@jetlinks-web-core/object-capability/sourceMapping'
import { parseJsonWithPrecision } from '@jetlinks-web-core/utils/json'

const facilityUsage = 'space-facility'
type ProductTemplate = { businessTypeId: string; modelRevision?: number; productMappings?: unknown[] }

function supportsDevice(type: BusinessTypeDefinition, usage: Set<string>) {
  if (type.available === false || !type.revision) return false
  if (type.classificationScheme !== facilityUsage && !usage.has(type.id) &&
    (type.classificationScheme != null || type.others?.facilityType !== true)) return false
  const sources = type.bindingSources ?? type.availableSources ?? type.objectTypes
  return sources?.includes('device') && (!type.objectTypes?.length || type.objectTypes.includes('device'))
}

type FacilityCounts = { count: number; selectable?: number }
export function compareFacilityOptions(a: FacilityCounts, b: FacilityCounts) {
  return Number(b.count > 0) - Number(a.count > 0) || (b.selectable ?? 0) - (a.selectable ?? 0)
}

/** 设施用途也可由其他业务类型声明，不能按类型 ID 前缀或名称推断。 */
export async function loadProductFacilities(http: MappingRequest, productId: string, signal: AbortSignal) {
  const catalog = objectCapabilitiesApi({ request: http })
  async function loadUsage() {
    const ids = new Set<string>()
    const cursors = new Set<string>()
    let cursor: string | undefined
    do {
      signal.throwIfAborted()
      const page = await catalog.usageTypes(facilityUsage, cursor, signal, 100)
      for (const item of page.data) ids.add(item.id)
      cursor = page.nextCursor ?? undefined
      if (cursor && cursors.has(cursor)) throw new Error('Invalid facility catalog cursor')
      if (cursor) cursors.add(cursor)
    } while (cursor)
    return ids
  }

  const [dynamic, declarations, usage, providers, templates] = await Promise.all([
    catalog.businessTypes({ paging: false }, signal),
    catalog.businessTypeDeclarations(signal),
    loadUsage(),
    catalog.models('product', productId, signal),
    http.get<ProductTemplate[]>('/relation/type-bindings/product/' + encodeURIComponent(productId) + '/_templates',
      undefined, { signal, hiddenError: true }),
  ])
  if (templates.status !== 200 || !Array.isArray(templates.result)) throw new Error('Invalid product templates')
  const applied = new Map(templates.result.map(row => [row.businessTypeId, row]))
  const types = new Map([...dynamic, ...declarations].map(type => [type.id, type]))
  const choices = templateChoices(providers)
  const entries = Array.from(types.values()).flatMap<FacilityCounts & { type: BusinessTypeDefinition; model?: ObjectModel }>(type => {
    if (!supportsDevice(type, usage)) return []
    const preset = applied.get(type.id)
    const count = preset?.productMappings?.length ?? 0
    const revision = preset?.modelRevision
    // 旧修订由编辑器在选中后读取，当前模型的可选数量与它无关。
    if (count && revision != null && Number.isSafeInteger(revision) && revision > 0 && revision < type.revision) {
      return [{ type, count }]
    }
    if (!type.metadata) return []
    const model = parseJsonWithPrecision(type.metadata) as ObjectModel
    const targets = templateTargets(model, 'product', type.id)
    if (!targets.length) return []
    // 按有候选的设施能力计数，同一能力的多个来源只计一次。
    const selectable = targets.filter(target => choices.some(item => compatible(target, item))).length
    return [{ type, model, count, selectable }]
  })
  return { entries: entries.sort(compareFacilityOptions), providers, hasChoices: choices.length > 0 }
}

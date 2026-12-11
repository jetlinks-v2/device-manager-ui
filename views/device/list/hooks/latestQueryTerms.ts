import { buildQueryFilter, type ConditionFilterField, type ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import { expandStateDurationTerms } from './latestStateDuration'

const latestColumns = [
  { dataIndex: 'value', title: 'value', search: { type: 'string' } },
  { dataIndex: 'timestamp', title: 'timestamp', search: { type: 'date' } },
  { dataIndex: 'valueSince', title: 'valueSince', search: { type: 'date' } },
  { dataIndex: 'duration', title: 'duration', search: { type: 'duration' } },
]
const reference = /^semantic\.(?:group\.)?[a-f0-9]{64}$/i

/** latest 子列是固定查询协议，远程字段尚未恢复时也复用标准值规范化。 */
export function buildDeviceLatestQueryTerms(terms: ConditionFilterTerm[], fields: ConditionFilterField[]): ConditionFilterTerm[] {
  const canonical = expandStateDurationTerms(terms)
  const columns = new Map(fields.map(field => [field.dataIndex, field]))
  const resolveLatest = (items: ConditionFilterTerm[]) => {
    for (const term of items) {
      if (term.terms?.length) {
        resolveLatest(term.terms)
      } else if (reference.test(term.column || '') && term.termType === 'latest' && Array.isArray(term.value)) {
        const field = columns.get(term.column!)
        if (field?.search?.nestedTermType === 'latest' && field.search.nestedFields?.length) continue
        columns.set(term.column!, {
          ...field, dataIndex: term.column!, title: field?.title || term.column!,
          search: { ...field?.search, type: field?.search?.type || 'string', nestedTermType: 'latest', nestedFields: latestColumns },
        })
      }
    }
  }
  resolveLatest(canonical)
  return buildQueryFilter(canonical, [...columns.values()]).terms
}

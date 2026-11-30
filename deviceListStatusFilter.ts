import type { DeviceQueryTerm } from './api/device'

export const hasDeviceListStateTerm = (terms: DeviceQueryTerm[]): boolean => terms.some(term =>
  term.column === 'state' || term.terms && hasDeviceListStateTerm(term.terms),
)

/** 仅将唯一、必需的单状态条件投影到快捷筛选；OR 和多状态表达式保持原样。 */
export function splitDeviceListStatus(terms: DeviceQueryTerm[]): { terms: DeviceQueryTerm[]; status?: string } {
  const candidates: DeviceQueryTerm[] = []
  function collect(items: DeviceQueryTerm[]) {
    if (items.slice(1).some(term => term.type === 'or')) return
    for (const term of items) {
      if (term.terms) collect(term.terms)
      else if (term.column === 'state' && term.termType === 'eq'
        && typeof term.value === 'string' && ['online', 'offline', 'notActive'].includes(term.value)) candidates.push(term)
    }
  }
  collect(terms)
  if (candidates.length !== 1) return { terms }
  const selected = candidates[0]
  function withoutSelected(items: DeviceQueryTerm[]): DeviceQueryTerm[] {
    return items.flatMap(term => {
      if (term === selected) return []
      if (!term.terms) return [term]
      const children = withoutSelected(term.terms)
      return children.length ? [{ ...term, terms: children }] : []
    })
  }
  return { terms: withoutSelected(terms), status: selected.value === 'notActive' ? 'disabled' : String(selected.value) }
}

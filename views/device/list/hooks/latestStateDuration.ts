import type { ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'

type StateValue = string | number | boolean
const reference = /^semantic\.(?:group\.)?[a-f0-9]{64}$/i
export const stateDurationOperations = ['eq', 'not', 'gt', 'gte', 'lt', 'lte', 'btw', 'nbtw']
const scalar = (value: unknown): value is StateValue => typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value)

/** 派生列只属于编辑态，实际查询和分享仍使用原字段的 latest 条件。 */
export function stateDurationColumn(column: string, state: StateValue): string {
  return `${column}.duration.${encodeURIComponent(JSON.stringify(state))}`
}

export function parseStateDurationColumn(column?: string): { column: string; state: StateValue } | undefined {
  const match = column?.match(/^(semantic\.(?:group\.)?[a-f0-9]{64})\.duration\.(.+)$/i)
  if (!match) return undefined
  try {
    const state: unknown = JSON.parse(decodeURIComponent(match[2]))
    return scalar(state) ? { column: match[1], state } : undefined
  } catch { return undefined }
}

export function expandStateDurationTerms(terms: ConditionFilterTerm[]): ConditionFilterTerm[] {
  return terms.map(term => {
    if (term.terms?.length) return { ...term, terms: expandStateDurationTerms(term.terms) }
    const source = parseStateDurationColumn(term.column)
    if (!source) return term
    return { ...term, column: source.column, termType: 'latest', value: [
      { column: 'value', termType: 'eq', value: source.state },
      { column: 'duration', termType: term.termType, value: Array.isArray(term.value) ? [...term.value] : term.value, type: 'and' },
    ] }
  })
}

const simple = (term: ConditionFilterTerm) => Object.keys(term).every(key => ['column', 'termType', 'value', 'type', 'key', 'terms'].includes(key))
  && !term.terms?.length && (!term.type || String(term.type).toLowerCase() === 'and')

export function collapseStateDurationTerms(terms: ConditionFilterTerm[]): ConditionFilterTerm[] {
  return terms.map(term => {
    if (term.terms?.length) return { ...term, terms: collapseStateDurationTerms(term.terms) }
    if (!reference.test(term.column || '') || term.termType !== 'latest' || !Array.isArray(term.value) || term.value.length !== 2
      || !Object.keys(term).every(key => ['column', 'termType', 'value', 'type', 'key', 'terms'].includes(key))) return term
    const children = term.value as ConditionFilterTerm[]
    if (!children.every(child => child && typeof child === 'object' && simple(child))) return term
    const value = children.find(child => child.column === 'value' && child.termType === 'eq')
    const duration = children.find(child => child.column === 'duration' && stateDurationOperations.includes(child.termType || ''))
    if (!value || !duration || !scalar(value.value)) return term
    return { ...term, column: stateDurationColumn(term.column!, value.value), termType: duration.termType,
      value: Array.isArray(duration.value) ? [...duration.value] : duration.value }
  })
}

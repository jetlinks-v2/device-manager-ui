interface NodeFilterTerm {
  column?: string
  value?: string
  termType?: string
  terms?: readonly NodeFilterTerm[]
}

type NodeConfiguration = { tagsFilter?: readonly NodeFilterTerm[] | null } | null | undefined

const asArray = <T>(value: readonly T[] | null | undefined): readonly T[] => Array.isArray(value) ? value : []

/** 只有单一、等值的 id 条件才表示独占一个节点；组合条件继续交给后端匹配。 */
export function explicitNodeId(filters: readonly NodeFilterTerm[] | null | undefined) {
  const configured = asArray(filters).filter(term => term && (term.column || asArray(term.terms).length))
  if (configured.length !== 1) return undefined
  const [term] = configured
  if (term.column === 'id' && term.value && (!term.termType || term.termType === 'eq') && !asArray(term.terms).length) {
    return term.value
  }
}

export function otherConfiguredNodeIds(
  configurations: readonly NodeConfiguration[] | null | undefined, currentIndex: number,
) {
  return asArray(configurations).flatMap((configuration, index) => {
    const id = index === currentIndex ? undefined : explicitNodeId(configuration?.tagsFilter)
    return id ? [id] : []
  })
}

export function nodeFilterOptions<T extends { value: string }>(
  options: readonly T[] | null | undefined, column: string | undefined,
  draft: readonly NodeFilterTerm[] | null | undefined,
  occupied: readonly string[] | null | undefined, currentId?: string,
) {
  const available = asArray(options)
  const draftTerms = asArray(draft)
  const occupiedIds = asArray(occupied)
  // 组合条件交给后端匹配，不把标签或组合中的 ID 当成独占绑定。
  if (column !== 'id' || draftTerms.filter(term => term?.column).length !== 1) return available
  return available.filter(option => option.value === currentId || !occupiedIds.includes(option.value))
}

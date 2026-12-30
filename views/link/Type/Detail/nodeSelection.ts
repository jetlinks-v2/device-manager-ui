interface NodeFilterTerm {
  column?: string
  value?: string
  termType?: string
  terms?: readonly NodeFilterTerm[]
}

function validTerms(filters: unknown): NodeFilterTerm[] {
  return Array.isArray(filters) ? filters.filter((term): term is NodeFilterTerm => !!term && typeof term === 'object') : []
}

/** Only a single positive `id = ...` term represents an independently selected node. */
export function explicitNodeId(filters: unknown) {
  const configured = validTerms(filters).filter(term => term.column || (Array.isArray(term.terms) && term.terms.length))
  if (configured.length !== 1) return undefined
  const [term] = configured
  if (term.column === 'id' && typeof term.value === 'string' && term.value
    && (!term.termType || term.termType === 'eq') && !term.terms?.length) {
    return term.value
  }
}

export function otherConfiguredNodeIds(
  configurations: unknown, currentIndex: number,
) {
  return (Array.isArray(configurations) ? configurations : []).flatMap((configuration, index) => {
    if (!configuration || typeof configuration !== 'object' || index === currentIndex) return []
    const id = explicitNodeId((configuration as { tagsFilter?: unknown }).tagsFilter)
    return id ? [id] : []
  })
}

export function nodeFilterOptions<T extends { value: string }>(
  options: T[] | null | undefined, column: string | undefined, draft: unknown,
  occupied: unknown, currentId?: string,
) {
  // 标签和组合条件继续交给后端匹配，不把其中的 ID 当成独占绑定。
  const terms = validTerms(draft)
  const occupiedIds = Array.isArray(occupied) ? occupied.filter((id): id is string => typeof id === 'string') : []
  if (column !== 'id' || terms.filter(term => term.column).length !== 1) return options ?? []
  return (options ?? []).filter(option => option.value === currentId || !occupiedIds.includes(option.value))
}

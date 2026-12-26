interface NodeFilterTerm {
  column?: string
  value?: string
  termType?: string
  terms?: readonly NodeFilterTerm[]
}

export function explicitNodeId(filters: readonly NodeFilterTerm[] = []) {
  const configured = filters.filter(term => term.column || term.terms?.length)
  if (configured.length !== 1) return undefined
  const [term] = configured
  if (term.column === 'id' && term.value && (!term.termType || term.termType === 'eq') && !term.terms?.length) {
    return term.value
  }
}

export function otherConfiguredNodeIds(
  configurations: readonly { tagsFilter?: readonly NodeFilterTerm[] }[], currentIndex: number,
) {
  return configurations.flatMap((configuration, index) => {
    const id = index === currentIndex ? undefined : explicitNodeId(configuration.tagsFilter)
    return id ? [id] : []
  })
}

export function nodeFilterOptions<T extends { value: string }>(
  options: T[] | undefined, column: string | undefined, draft: readonly NodeFilterTerm[],
  occupied: readonly string[], currentId?: string,
) {
  // 组合条件交给后端匹配，不把标签或组合中的 ID 当成独占绑定。
  if (column !== 'id' || draft.filter(term => term.column).length !== 1) return options
  return options?.filter(option => option.value === currentId || !occupied.includes(option.value))
}

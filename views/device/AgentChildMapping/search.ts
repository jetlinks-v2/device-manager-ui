import type { ConditionFilterField, ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import type { CatalogKind, PropertyRule } from './mapping'

export function searchFields(kind: CatalogKind | 'property', t: (key: string) => string, contextSearch = false): ConditionFilterField[] {
  const columns =
    kind === 'property'
      ? ['metadataName', 'metadataId']
      : kind === 'point'
      ? ['name', 'pointKey', 'id']
      : kind === 'collector' && contextSearch
      ? ['name', 'id', 'channelName', 'provider']
      : ['name', 'id']
  const labels: Record<string, string> = {
    pointKey: 'AgentMapping.pointKey',
    channelName: 'AgentMapping.channel',
    provider: 'AgentMapping.protocol'
  }
  return [
    {
      dataIndex: 'keyword',
      title: t('AgentMapping.keyword'),
      search: {
        type: 'string',
        defaultTermType: 'like',
        termTypeOptions: ['like'],
        handleTerms: (term) => ({
          type: term.type,
          terms: columns.map((column, i) => ({
            column,
            value: term.value,
            termType: term.termType,
            type: i ? 'or' : 'and'
          }))
        })
      }
    },
    ...columns.map((dataIndex) => ({
      dataIndex,
      title: ['metadataId', 'id'].includes(dataIndex)
        ? 'ID'
        : t(labels[dataIndex] || 'AgentMapping.name'),
      search: { type: 'string' as const, defaultTermType: 'like', termTypeOptions: ['like', 'eq'] }
    }))
  ]
}

// 属性随设备映射一次返回。在本地使用 ConditionFilter 的已提交条件，而不是重新请求整份物模型。
export function propertyPredicate(terms: ConditionFilterTerm[]): (row: PropertyRule) => boolean {
  const groups: ((row: PropertyRule) => boolean)[][] = []
  for (const term of terms) {
    if (!groups.length || term.type === 'or') groups.push([])
    const group = groups[groups.length - 1]
    if (term.terms) {
      group.push(propertyPredicate(term.terms))
      continue
    }
    const exact = term.termType === 'eq',
      raw = String(term.value ?? '').toLocaleLowerCase()
    const text = exact ? raw : raw.slice(1, -1).replace(/\\([\\%])/g, '$1')
    group.push((row) => {
      const value = (term.column === 'metadataId' ? row.metadataId : row.metadataName)?.toLocaleLowerCase()
      return exact ? value === text : !!value?.includes(text)
    })
  }
  return (row) => !groups.length || groups.some((group) => group.every((test) => test(row)))
}

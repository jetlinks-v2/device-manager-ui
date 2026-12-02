import { cloneDeep } from 'lodash-es'
import { handlePureRecord } from '../Metadata/utils'
import type { ThingModelContext, ThingModelGroup, ThingModelItem, ThingModelFocus } from './types'

export const isFunctionFragmentFocus=(focus:ThingModelFocus)=>focus==='output'||focus==='add-input'||focus.startsWith('input:')

export function canEditModelItem(item: ThingModelItem, context: ThingModelContext, existing = !!item.id && context.immutableIds.includes(item.id)): boolean {
  if (context.readonly || (context.target === 'device' && item.expands?.isProduct)) return false
  return existing ? context.canEditExisting : context.canAdd
}

export function collectModelGroups(
  items: ThingModelItem[],
  context: Pick<ThingModelContext, 'kind' | 'target'>
): ThingModelGroup[] {
  const grouped = context.kind === 'properties' && items.some((item) => item.expands?.groupId)
  const groups = new Map<string, ThingModelGroup>()
  for (const item of items) {
    const id = grouped ? String(item.expands?.groupId || '') : ''
    let group = groups.get(id)
    if (!group) {
      group = {
        id,
        name: id ? String(item.expands?.groupName || id) : '',
        messages: cloneDeep(item.expands?.i18nMessages || {}),
        implicit: !id,
        inherited: false,
        items: [],
      }
      groups.set(id, group)
    }
    if (context.target === 'device' && item.expands?.isProduct) {
      group.inherited = true
      if (id) {
        group.name = String(item.expands?.groupName || id)
        group.messages = cloneDeep(item.expands?.i18nMessages || {})
      }
    }
    group.items.push(item)
  }
  const ungrouped = groups.get('')
  if (ungrouped && groups.size > 1) {
    groups.delete('')
    groups.set('', ungrouped)
  }
  return [...groups.values()]
}

export function assignModelGroup(item: ThingModelItem, group: ThingModelGroup): void {
  const expands = { ...item.expands }
  if (group.implicit) {
    delete expands.groupId
    delete expands.groupName
  } else {
    expands.groupId = group.id
    expands.groupName = group.name
  }
  const messages = cloneDeep(expands.i18nMessages || {})
  if (group.messages.groupName) messages.groupName = cloneDeep(group.messages.groupName)
  else delete messages.groupName
  if (Object.keys(messages).length) expands.i18nMessages = messages
  else delete expands.i18nMessages
  item.expands = expands
}

export function flattenModelGroups(groups: ThingModelGroup[]): ThingModelItem[] {
  return groups.flatMap((group) => group.items)
}

/** UI ordering must survive the existing sortsIndex serializer; unknown model expansions stay intact. */
export function serializeModelItems(items: ThingModelItem[]): ThingModelItem[] {
  return items.map((item, index) => ({ ...cleanItem(item), sortsIndex: items.length - index }))
}

function cleanItem(item: ThingModelItem): ThingModelItem {
  const row = handlePureRecord(cloneDeep(item))
  if (row.valueType) row.valueType = cleanType(row.valueType)
  if (row.output) row.output = cleanType(row.output)
  if (Array.isArray(row.inputs)) row.inputs = row.inputs.map(cleanItem)
  return row
}
function cleanType(value: Record<string, any>): Record<string, any> {
  const result = { ...value }
  if (Array.isArray(result.properties)) result.properties = result.properties.map(cleanItem)
  if (Array.isArray(result.elements)) result.elements = result.elements.map(handlePureRecord)
  if (result.elementType) result.elementType = cleanType(result.elementType)
  return result
}

export function modelUnitText(unit:unknown,units:ThingModelContext['unitOptions']=[],compact=false):string {
  if((typeof unit!=='string'&&typeof unit!=='number')||unit==='')return ''
  const option=units.find(item=>item.value===unit)
  return (compact?option?.symbol?.trim():undefined)||option?.label||String(unit)
}

export function modelTypeSummary(
  value: ThingModelItem['valueType'],
  t: (key: string, values: Record<string, string | number>) => string,
  units: ThingModelContext['unitOptions'] = [],
  includeUnit = true
): string[] {
  if (!value?.type) return []
  if (value.type === 'object') return [t('ThingModelEditor.objectFields', { count: value.properties?.length || 0 })]
  if (value.type === 'enum') return [t('ThingModelEditor.enumValues', { count: value.elements?.length || 0 })]
  if (value.type === 'array') return value.elementType?.type ? [String(value.elementType.type)] : []
  return [
    includeUnit ? modelUnitText(value.unit,units) : undefined,
    value.scale === undefined ? undefined : t('ThingModelEditor.scale', { value: value.scale }),
    value.expands?.maxLength === undefined
      ? undefined
      : t('ThingModelEditor.maxLength', { value: value.expands.maxLength }),
    value.type === 'boolean' ? [value.trueText, value.falseText].filter(Boolean).join(' / ') : undefined,
  ].filter((item): item is string => item !== undefined && item !== '')
}

export function matchesModelSearch(item: ThingModelItem, keyword: string): boolean {
  const query = keyword.trim().toLocaleLowerCase()
  if (!query) return true
  return [item.id, item.name, item.expands?.groupName,
    ...Object.values(item.expands?.i18nMessages?.name || {}),
    ...Object.values(item.expands?.i18nMessages?.groupName || {}),
  ].some(value => typeof value === 'string' && value.toLocaleLowerCase().includes(query))
}

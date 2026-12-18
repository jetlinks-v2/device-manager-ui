import { cloneDeep } from 'lodash-es'

export type PropertyConditionScalar = string | number | boolean | undefined
export interface PropertyConditionValue extends Record<string, unknown> {
  id?: string
  name?: string
  value?: PropertyConditionScalar | PropertyConditionScalar[]
  range?: boolean
}

export function createConditionValue(values: PropertyConditionValue[], name: (index: number) => string): PropertyConditionValue {
  const ids=new Set(values.map(item=>item.id)), names=new Set(values.map(item=>item.name))
  let index=1
  while(ids.has(`reference_${index}`) || names.has(name(index))) index++
  return {id:`reference_${index}`,name:name(index),range:false,value:undefined}
}

export function normalizeConditionValues(values: PropertyConditionValue[] = []): PropertyConditionValue[] {
  return cloneDeep(values).map(item => ({...item,value:item.range && typeof item.value==='string'?item.value.split(','):item.value}))
}

export function conditionValueError(item: PropertyConditionValue, type?: string): string | undefined {
  const values=item.range?(Array.isArray(item.value)?item.value:[]):[item.value]
  if(item.range && values.length!==2 || values.some(value=>value===undefined || value===null))return 'ThingModelEditor.conditionValueRequired'
  if(['int','long','float','double'].includes(type || '') && values.some(value=>typeof value!=='number' && typeof value!=='string' || value==='' || !Number.isFinite(Number(value))))return 'ThingModelEditor.conditionNumberRequired'
  if(type==='string' && values.some(value=>String(value).length>64))return 'Metrics.ValueItem.740699-8'
  if(item.range && (['int','long','float','double'].includes(type || '')?Number(values[0])>=Number(values[1]):String(values[0])>=String(values[1])))return 'Properties.OtherSetting.237457-27'
}

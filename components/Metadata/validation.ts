import Schema from 'async-validator'
import type {ValidateOption} from 'async-validator'
import {objectFieldRules} from './components/Object/rules'
import type {MetadataItem} from '../../views/device/Product/typings'

type Translate=(key:string)=>string
type EnumElement={value:unknown;text?:string}
export function booleanMappingError(value:Record<string,unknown>,t:Translate){
  const values=['trueText','trueValue','falseText','falseValue'].map(key=>value?.[key])
  if(values.some(item=>String(item??'').length>64))return t('Boolean.Item.779470-1')
  if(values.some(item=>item===undefined||item===null||item===''))return t('Boolean.Item.779470-2')
}
export function enumElementRules(rows:()=>EnumElement[],t:Translate,current?:EnumElement){
  return {
    value:[{asyncValidator:async(_rule:unknown,value:unknown,_callback:unknown,_source:unknown,options:ValidateOption)=>{
      if(value===undefined||value===null||value==='')throw new Error(t('Enum.ItemContent.497554-2'))
      if(String(value).length>64)throw new Error(t('Enum.ItemContent.497554-1'))
      const self=current||rows()[(options as ValidateOption&{index?:number}).index??-1]
      if(rows().some(row=>row!==self&&row.value===value))throw new Error(t('Enum.ItemContent.497554-3'))
    }}],
    text:[{required:true,message:t('Enum.ItemContent.497554-4')},{max:64,message:t('Enum.ItemContent.497554-1')}],
  }
}
/** Validate the full definition without mounting controls for collapsed or offscreen fields. */
export async function validateMetadataType(value:Record<string,any>,t:Translate):Promise<void>{
  await new Schema({valueType:objectFieldRules(()=>[],t).valueType}).validate({valueType:value})
  if(value.type==='boolean'){
    const error=booleanMappingError(value,t);if(error)throw new Error(error)
  }else if(value.type==='enum'){
    const elements:EnumElement[]=value.elements||[]
    for(const element of elements)await new Schema(enumElementRules(()=>elements,t,element)).validate(element)
  }else if(value.type==='object')await validateMetadataFields(value.properties||[],t)
  else if(value.type==='array')await validateMetadataType(value.elementType||{},t)
  if(value.unit!==undefined)await new Schema({unit:[{max:64}]}).validate({unit:value.unit})
}
export async function validateMetadataFields(rows:MetadataItem[],t:Translate):Promise<void>{
  const byId=new Map<string,MetadataItem[]>()
  for(const row of rows){const id=String(row.id??'');const bucket=byId.get(id);if(bucket)bucket.push(row);else byId.set(id,[row])}
  for(let index=0;index<rows.length;index++){
    const row=rows[index]
    try{await new Schema(objectFieldRules(()=>byId.get(String(row.id??''))||[],t,row)).validate(row);await validateMetadataType(row.valueType,t)}
    catch(error){const failure=error as Error&{path?:number[]};failure.path=[index,...(failure.path||[])];throw failure}
  }
}

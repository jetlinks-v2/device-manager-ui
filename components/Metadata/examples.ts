import type {MetadataItem} from '../../views/device/Product/typings'

/** Format examples only; never fill defaults or mutate the model. */
export function metadataExample(type:MetadataItem['valueType'],structured=false):string|undefined {
  let remaining=32
  const present=(value:unknown)=>value!==undefined&&value!==null&&value!==''
  const scalar=(value:unknown)=>typeof value==='string'?value.length<=64:typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value)
  function sample(value:MetadataItem['valueType'],depth=0):unknown {
    if(!value||--remaining<0||depth>4)return undefined
    // Unknown format/range constraints need an authored example, not a guessed value.
    if(['min','max','minimum','maximum','minLength','pattern','minItems','maxItems'].some(key=>value[key]!==undefined))return undefined
    switch(value.type){
      case 'int':case 'long':return 21
      case 'float':case 'double':
        if(value.scale!==undefined&&(!Number.isInteger(value.scale)||value.scale<0))return undefined
        return value.scale===0?21:21.5
      case 'string':{
        if(value.format)return undefined
        const length=value.maxLength??value.expands?.maxLength
        if(length!==undefined&&(!Number.isInteger(length)||length<0))return undefined
        return 'text'.slice(0,length??4)
      }
      case 'boolean':
        if(!['trueText','falseText','trueValue','falseValue'].every(key=>present(value[key])))return undefined
        return scalar(value.trueValue)&&scalar(value.falseValue)?value.trueValue:undefined
      case 'enum':{
        if(!Array.isArray(value.elements))return undefined
        for(let index=0;index<Math.min(value.elements.length,32);index++){const element=value.elements[index];if(present(element?.value)&&scalar(element.value))return element.value}
        return undefined
      }
      case 'object':{
        if(!structured||!Array.isArray(value.properties)||!value.properties.length)return undefined
        const entries:[string,unknown][]=[]
        for(const field of value.properties){
          if(typeof field?.id!=='string'||!field.id||field.id.length>64||entries.some(([id])=>id===field.id))return undefined
          const result=sample(field.valueType,depth+1)
          if(result===undefined)return undefined
          entries.push([field.id,result])
        }
        return Object.fromEntries(entries)
      }
      case 'array':{
        if(!structured)return undefined
        const result=sample(value.elementType,depth+1)
        return result===undefined?undefined:[result]
      }
      default:return undefined
    }
  }
  const value=sample(type)
  if(value===undefined)return undefined
  const text=JSON.stringify(value)
  // Long/deep schemas stay in the existing field tree; do not show a partial JSON value.
  return typeof text==='string'&&text.length<=160?text:undefined
}

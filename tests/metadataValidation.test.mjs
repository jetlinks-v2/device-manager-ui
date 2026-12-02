import assert from 'node:assert/strict'
import test from 'node:test'
import {createComponentLoader} from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
const {validateMetadataFields,validateMetadataType}=createComponentLoader()(new URL('../components/Metadata/validation.ts',import.meta.url).pathname)
const t=key=>key
const field=id=>({id,name:id,valueType:{type:'double',scale:0},expands:{custom:false}})

test('data validation covers collapsed nested arrays and identifies the exact invalid field without mutating a draft',async()=>{
  const rows=[{...field('items'),valueType:{type:'array',elementType:{type:'object',properties:[field('width'),field('height')]}}}]
  const before=structuredClone(rows)
  await validateMetadataFields(rows,t);assert.deepEqual(rows,before)
  rows[0].valueType.elementType.properties[1].id='width'
  await assert.rejects(()=>validateMetadataFields(rows,t),error=>{assert.deepEqual(error.path,[0,0]);return true})
  rows[0].valueType.elementType.properties[1].id='height'
  rows[0].valueType.elementType.properties[1].valueType={type:'array',elementType:{}}
  await assert.rejects(()=>validateMetadataFields(rows,t),error=>{assert.deepEqual(error.path,[0,1]);return true})
})

test('unmounted boolean and enum configurations retain zero and false and use shared validation',async()=>{
  await validateMetadataType({type:'boolean',trueText:'On',trueValue:false,falseText:'Off',falseValue:0},t)
  await assert.rejects(()=>validateMetadataType({type:'boolean',trueText:'On',trueValue:false,falseText:'Off'},t))
  await validateMetadataType({type:'enum',elements:[{text:'Off',value:'0'},{text:'On',value:'1'}]},t)
  await assert.rejects(()=>validateMetadataType({type:'enum',elements:[{text:'Off',value:'0'},{text:'On',value:'0'}]},t))
  await assert.rejects(()=>validateMetadataType({type:'enum',elements:[{text:'',value:'0'}]},t))
})

test('large structures validate directly from data without mounting or rewriting field controls',async t=>{
  const rows=Array.from({length:5000},(_,index)=>field(`field_${index}`)),started=performance.now()
  await validateMetadataFields(rows,key=>key)
  assert.equal(rows.length,5000);assert.equal(rows[4999].valueType.scale,0);assert.equal(rows[0].expands.custom,false)
  t.diagnostic(JSON.stringify({fields:rows.length,validateMs:Math.round(performance.now()-started)}))
})

test('enum values retain scalar types through nested validation while enforcing length, presence and uniqueness',async()=>{
  const enumType={type:'enum',elements:[{text:'Zero',value:0},{text:'Disabled',value:false},{text:'Boundary',value:'x'.repeat(64)}]}
  const rows=[{...field('payload'),valueType:{type:'array',elementType:{type:'object',properties:[{...field('mode'),valueType:enumType}]}}}]
  const before=structuredClone(rows)
  await validateMetadataFields(rows,t);assert.deepEqual(rows,before)
  for(const value of [0,false])await assert.rejects(()=>validateMetadataType({type:'enum',elements:[{text:'First',value},{text:'Duplicate',value}]},t),error=>error.errors[0].message==='Enum.ItemContent.497554-3')
  for(const value of [undefined,null,''])await assert.rejects(()=>validateMetadataType({type:'enum',elements:[{text:'Empty',value}]},t),error=>error.errors[0].message==='Enum.ItemContent.497554-2')
  await assert.rejects(()=>validateMetadataType({type:'enum',elements:[{text:'Too long',value:'x'.repeat(65)}]},t),error=>error.errors[0].message==='Enum.ItemContent.497554-1')
})

import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import test from 'node:test'
import {createComponentLoader} from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
const {validateMetadataFields,validateMetadataType}=createComponentLoader()(fileURLToPath(new URL('../../../jetlinks-web-core/src/components/Metadata/validation.ts',import.meta.url)))
const t=key=>key
const field=id=>({id,name:id,valueType:{type:'double',scale:0},expands:{custom:false}})

test('empty objects remain valid at the root, in declared fields and within array items without adding properties',async()=>{
  for(const object of [{type:'object'},{type:'object',properties:[]}]){
    const before=structuredClone(object)
    await validateMetadataType(object,t)
    await validateMetadataFields([{...field('payload'),valueType:object}],t)
    await validateMetadataType({type:'array',elementType:object},t)
    await validateMetadataType({type:'object',properties:[{...field('child'),valueType:object}]},t)
    assert.deepEqual(object,before)
  }
  await assert.rejects(()=>validateMetadataType({type:'object',properties:[{...field('bad'),valueType:{}}]},t))
  await assert.rejects(()=>validateMetadataFields([{...field('same'),valueType:{type:'object'}},{...field('same'),valueType:{type:'object'}}],t))
})

test('both import formats and property-table imports accept empty objects while checking declared fields',()=>{
  const load=createComponentLoader({'@jetlinks-web-core/utils/comm':{onlyMessage(){}}})
  const tableImport=load(fileURLToPath(new URL('../views/device/components/Metadata/Base/components/Import/util.ts',import.meta.url)))
  const modelImport=load(fileURLToPath(new URL('../views/device/components/Metadata/Import/valideta.ts',import.meta.url)))
  for(const object of [{type:'object'},{type:'object',properties:[]}]){
    assert.equal(tableImport.validateObject({valueType:object}),true)
    assert.equal(tableImport.validateArray({valueType:{type:'array',elementType:object}}),true)
    assert.equal(modelImport.testType(object,0),false)
    assert.equal(modelImport.testAliType({dataType:object},0),false)
  }
  const invalid={type:'object',properties:[{id:'unfinished',name:'Unfinished',valueType:{}}]}
  assert.equal(tableImport.validateObject({valueType:invalid}),false)
  assert.equal(modelImport.testType(invalid,0),true)
  assert.equal(modelImport.testAliType({dataType:invalid},0),true)
})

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

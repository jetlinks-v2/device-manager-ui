import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import {createComponentLoader} from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
const path=value=>fileURLToPath(new URL(value,import.meta.url))
const {metadataExample}=createComponentLoader()(path('../../../jetlinks-web-core/src/components/Metadata/examples.ts'))

test('format examples respect configured precision and length without changing metadata',()=>{
  const value={type:'double',scale:0,unit:'celsius',expands:{custom:false}},before=structuredClone(value)
  assert.equal(metadataExample(value),'21');assert.deepEqual(value,before)
  assert.equal(metadataExample({type:'double'}),'21.5')
  assert.equal(metadataExample({type:'string',expands:{maxLength:1}}),'"t"')
  assert.equal(metadataExample({type:'string',maxLength:0}),'""')
  for(const type of [{},{type:'future'},{type:'date',format:'custom'},{type:'password'},{type:'double',scale:-1},{type:'double',min:30},{type:'string',pattern:'[0-9]+'}])assert.equal(metadataExample(type),undefined)
})

test('boolean and enum examples use declared values including false and zero',()=>{
  assert.equal(metadataExample({type:'boolean',trueText:'On',trueValue:false,falseText:'Off',falseValue:0}),'false')
  assert.equal(metadataExample({type:'enum',elements:[{text:'Off',value:0}]}),'0')
  assert.equal(metadataExample({type:'boolean',trueText:'On',trueValue:false}),undefined)
  assert.equal(metadataExample({type:'enum',elements:[]}),undefined)
  assert.equal(metadataExample({type:'enum',elements:{legacy:true}}),undefined)
  assert.equal(metadataExample({type:'enum',elements:[null,{value:'x'.repeat(100000)}]}),undefined)
})

test('structured examples are on demand, complete and bounded',()=>{
  const value={type:'object',properties:[{id:'items',valueType:{type:'array',elementType:{type:'int'}}},{id:'name',valueType:{type:'string'}}]}
  assert.equal(metadataExample(value),undefined)
  assert.deepEqual(JSON.parse(metadataExample(value,true)),{items:[21],name:'text'})
  value.properties[1].valueType={type:'future'}
  assert.equal(metadataExample(value,true),undefined,'do not claim partial JSON as a complete example')
  let read=0
  const large={type:'object',properties:Array.from({length:1000},(_,i)=>({id:`field${i}`,get valueType(){read++;return{type:'int'}}}))}
  assert.equal(metadataExample(large),undefined);assert.equal(read,0)
  assert.equal(metadataExample(large,true),undefined);assert.ok(read<=33)
})

test('type descriptions follow the active translator while identifiers stay stable',()=>{
  const locale=vue.ref('en'),global={t:key=>`${locale.value}:${key}`}
  const {default:options,getTypeMap}=createComponentLoader({'@jetlinks-web-core/locales':{default:{global},__esModule:true}})(path('../../../jetlinks-web-core/src/components/Metadata/components/Type/data.ts'))
  const option=options.find(item=>item.value==='double');assert.match(option.label,/en:/)
  locale.value='ja';assert.match(option.label,/ja:/);assert.equal(option.value,'double')
  assert.match(getTypeMap(key=>`local:${key}`).double,/local:/)
})

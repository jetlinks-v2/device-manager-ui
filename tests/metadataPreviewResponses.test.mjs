import assert from 'node:assert/strict'
import test from 'node:test'
import {installMetadataPreviewResponses} from './metadataPreviewResponses.mjs'

test('preview responses intercept only fixture reads, retain zero/false schemas and can be removed',async()=>{
  let intercept,ejected,mode='success'
  const remove=installMetadataPreviewResponses({interceptors:{request:{use(fn){intercept=fn;return 7},eject(id){ejected=id}}}},()=>mode)
  for(const config of [{url:'/device/product/real/config-metadata/property/a/int',method:'get'},{url:'/device/product/thing-model-preview/config-metadata/property/a/int',method:'post'}])assert.equal(intercept(config),config)
  const request=()=>intercept({url:'/device/product/thing-model-preview/config-metadata/property/a/int',method:'get'})
  const first=await request().adapter({})
  assert.equal(first.data.success,true)
  const properties=first.data.result[1].properties
  assert.equal(properties.find(row=>row.property==='reportMode').type.elements[0].value,0)
  assert.equal(properties.find(row=>row.property==='samplingEnabled').type.falseValue,false)
  properties[0].name='Edited';assert.notEqual((await request().adapter({})).data.result[1].properties[0].name,'Edited')
  mode='error';assert.equal((await request().adapter({})).data.success,false)
  remove();assert.equal(ejected,7)
})

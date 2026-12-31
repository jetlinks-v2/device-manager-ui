import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import test from 'node:test'
const require=createRequire(import.meta.url), {build}=require('esbuild'), root=fileURLToPath(new URL('../',import.meta.url))
globalThis.window = { btoa, atob }
const modulesRoot=process.env.JETLINKS_RUNTIME_MODULES_DIR || path.dirname(root.replace(/\/$/,''))
const overview=path.join(modulesRoot,'authentication-manager-ui/api/overview.ts')
const {outputFiles}=await build({stdin:{contents:`export {getIotDeviceScopeTerms, getDeviceListScopeTerms, getProductDeviceListMenuCode} from './deviceListProvider.ts'; export {buildOverviewDeviceTerms} from ${JSON.stringify(overview)}`,resolveDir:root,loader:'ts'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',plugins:[{name:'stub',setup(b){
 b.onResolve({filter:/^@jetlinks-web\/core$/},()=>({path:'core',namespace:'stub'})); b.onResolve({filter:/^@jetlinks-web-core\/locales$/},()=>({path:'locale',namespace:'stub'})); b.onLoad({filter:/.*/,namespace:'stub'},()=>({contents:'export default {}; export const request={}',loader:'js'}))
}}]})
const mod={exports:{}};Function('module','exports','require',outputFiles[0].text)(mod,mod.exports,require)
test('private list scope equals overview counting scope and does not share mutable terms',()=>{
 const terms=mod.exports.getIotDeviceScopeTerms();assert.deepEqual(terms,mod.exports.buildOverviewDeviceTerms('iot'))
 assert.match(terms[0].value,/agent-device-gateway/);assert.match(terms[0].value,/media-plugin/);assert.match(terms[0].value,/onvif/)
 terms[0].value='mutated';assert.notEqual(mod.exports.getIotDeviceScopeTerms()[0].value,'mutated')
})

test('资源中心设备列表展示全量设备，产品数量下钻仍按接入方式区分边缘节点入口', () => {
  const { getDeviceListScopeTerms, getProductDeviceListMenuCode } = mod.exports
  const edge = ['agent-device-gateway', 'agent-media-device-gateway']
  const scope = getDeviceListScopeTerms()
  assert.deepEqual(scope, [])
  scope.push({ column: 'mutated', value: 'x' })
  assert.deepEqual(getDeviceListScopeTerms(), [])
  for (const id of edge) assert.equal(getProductDeviceListMenuCode(id), 'iot-user-edge-node-list')
  for (const id of ['mqtt', 'fixed-media', 'onvif', 'official-edge-gateway', undefined]) {
    assert.equal(getProductDeviceListMenuCode(id), 'iot-user-device-list')
  }
})

import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import test from 'node:test'
const require=createRequire(import.meta.url), {build}=require('esbuild'), root=fileURLToPath(new URL('../',import.meta.url))
globalThis.window = { btoa, atob }
const modulesRoot=process.env.JETLINKS_RUNTIME_MODULES_DIR || path.dirname(root.replace(/\/$/,''))
const overview=path.join(modulesRoot,'authentication-manager-ui/api/overview.ts')
const {outputFiles}=await build({stdin:{contents:`export {getIotDeviceScopeTerms} from './deviceListProvider.ts'; export {buildOverviewDeviceTerms} from ${JSON.stringify(overview)}`,resolveDir:root,loader:'ts'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',plugins:[{name:'stub',setup(b){
 b.onResolve({filter:/^@jetlinks-web\/core$/},()=>({path:'core',namespace:'stub'})); b.onResolve({filter:/^@jetlinks-web-core\/locales$/},()=>({path:'locale',namespace:'stub'})); b.onLoad({filter:/.*/,namespace:'stub'},()=>({contents:'export default {}; export const request={}',loader:'js'}))
}}]})
const mod={exports:{}};Function('module','exports','require',outputFiles[0].text)(mod,mod.exports,require)
test('private list scope equals overview counting scope and does not share mutable terms',()=>{
 const terms=mod.exports.getIotDeviceScopeTerms();assert.deepEqual(terms,mod.exports.buildOverviewDeviceTerms('iot'))
 assert.match(terms[0].value,/agent-device-gateway/);assert.match(terms[0].value,/media-plugin/);assert.match(terms[0].value,/onvif/)
 terms[0].value='mutated';assert.notEqual(mod.exports.getIotDeviceScopeTerms()[0].value,'mutated')
})

test('legacy device links resolve to all in both editions and preserve gateway', async () => {
 const vue=require('vue'), {transformSync}=require('esbuild'), fs=require('fs')
 const filename=path.join(root,'views/device/list/unified/useUnifiedDeviceList.ts')
 const code=transformSync(fs.readFileSync(filename,'utf8'),{loader:'ts',format:'cjs'}).code
 const run=(isPrivate,type)=>{
  const route=vue.reactive({path:'/resources/devices/list',query:type?{type}:{}}), seen=[]
  const scope=vue.effectScope(), mod={exports:{}}
  const mocks={
   '@jetlinks-web/utils':{getToken:()=> 'test-session'},
   'vue':vue,'vue-router':{useRoute:()=>route,useRouter:()=>({replace:()=>{}})},'vue-i18n':{useI18n:()=>({t:k=>k})},
   '@jetlinks-web-core/store':{useMenuStore:()=>({hasMenu:()=>true})},'@jetlinks-web-core/utils/deployment':{isPrivateDeployment:()=>isPrivate},
   '@jetlinks-web-core/utils/module-registry':{moduleRegistry:{getAllModuleIds:()=>['edge'],getResource:()=>({gateway:{id:'gateway',menuCode:'gateway',order:20,label:()=> 'gateway',terms:()=>[{column:'gateway'}]}})}},
   '../../../../api/device':{countDevice_api:async (_q,terms)=>{seen.push(terms);return 0},aggregateDevices_api:async (_q,terms)=>{seen.push(terms);return []},queryDeviceRows_api:async (_q,terms)=>{seen.push(terms);return []}},
   '../../../../api/device-library':{queryDeviceLibraryProductFilterOptions_api:async()=>[]},'../../../../api/deviceGroup':{queryRuntimeDevices_api:async()=>({data:[]})},
   '../hooks/useSupportedDeviceListProviders':{useSupportedDeviceListProviders:providers=>providers},
   '../hooks/useIotDeviceRouting':{isIotDeviceListEntry:()=>false,getIotDeviceListMenuCode:()=> 'iot-user-device-list',resolveIotProjectId:()=>'',buildIotDeviceDetailPath:()=>''},
   '../../../../deviceListProvider':{getIotDeviceScopeTerms:modScope},
   '../../../../deviceScope':{useDeviceScope:(base)=>({terms:vue.computed(()=>[]),scopeType:vue.ref('space'),scopeId:vue.ref(''),sidebarProps:vue.ref({areas:[],groups:[]}),ensureReady:async()=>{}})},
   '@jetlinks-web-core/components/ConditionFilter':{decodeConditionFilterQuery:()=>[],encodeConditionFilterQuery:()=>''},
   '../../../../deviceListFilter':{getDeviceListCommonFilterFields:()=>[],getDeviceListFilterFields:()=>[],getDeviceListSearchTerms:()=>[]},
  }
  const load=(id,from)=>{
   if(mocks[id]) return mocks[id]
   if(!id.startsWith('.')) return require(id)
   const source=path.resolve(path.dirname(from),id)+'.ts', child={exports:{}}
   const compiled=transformSync(fs.readFileSync(source,'utf8'),{loader:'ts',format:'cjs'}).code
   Function('require','module','exports',compiled)(next=>load(next,source),child,child.exports)
   return child.exports
  }
  Function('require','module','exports',code)(id=>load(id,filename),mod,mod.exports)
  const view=scope.run(()=>mod.exports.useUnifiedDeviceList()); return {view,seen,scope}
 }
 function modScope(){return mod.exports.getIotDeviceScopeTerms()}
 const oldWarn=console.warn;console.warn=()=>{}
 try {
  for(const [privateMode,type,expected] of [[true,'device','all'],[true,undefined,'all'],[false,'device','all'],[false,undefined,'all'],[false,'all','all'],[false,'gateway','gateway']]){
   const h=run(privateMode,type);await vue.nextTick();await new Promise(r=>setImmediate(r))
   assert.equal(h.view.activeType.value,expected)
   assert.equal(h.view.tabs.value.some(tab=>tab.key==='device'),expected==='device')
   const terms=expected==='gateway'?[{column:'gateway'}]:[]
   assert.deepEqual(h.view.baseTerms.value,terms)
   assert.ok(h.seen.some(value=>JSON.stringify(value??[])===JSON.stringify(terms)))
   h.scope.stop()
  }
 } finally {console.warn=oldWarn}
})

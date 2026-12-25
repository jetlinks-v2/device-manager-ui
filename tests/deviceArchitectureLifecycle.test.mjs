import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { Subject } from 'rxjs'
import { runtimeModules } from './helpers/runtimeModules.mjs'
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => {resolve=a; reject=b}); return {promise,resolve,reject} }
const settle = async () => { for(let i=0;i<5;i++) await vue.nextTick() }
const root = 'views/device/list/components/device-detail/'

// 运行生产 hook 和真实 Vue scope，只替换 HTTP、WebSocket 及浏览器调度边界。
function environment(t, api = {}, overrides = {}) {
  const activate=[], deactivate=[], frames=new Map(), storage=new Map()
  let id=0
  const old={raf:globalThis.requestAnimationFrame,caf:globalThis.cancelAnimationFrame,storage:globalThis.localStorage}
  globalThis.requestAnimationFrame=fn=>{frames.set(++id,fn);return id}
  globalThis.cancelAnimationFrame=key=>frames.delete(key)
  globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)}
  const modules=runtimeModules({vue:{...vue,onActivated:fn=>activate.push(fn),onDeactivated:fn=>deactivate.push(fn)},
    'ant-design-vue':{message:{success(){},error(){}}},
    '@jetlinks-web-core/store':{useAuthStore:()=>({hasPermission:()=>true})},
    '@jetlinks-web-core/components/ConditionFilter': {cloneTerms: terms => structuredClone(vue.toRaw(terms))},
    '@device-manager-ui/api/deviceDetail':{iotDeviceDetailRealApi:api},
    '../../services/iotDeviceDetailReal.service':{iotDeviceDetailRealApi:api,formatApiTime:String},...overrides})
  const scope=vue.effectScope()
  t.after(()=>{scope.stop();globalThis.requestAnimationFrame=old.raf;globalThis.cancelAnimationFrame=old.caf;globalThis.localStorage=old.storage})
  return {modules,scope,activate:()=>activate.forEach(fn=>fn()),deactivate:()=>deactivate.forEach(fn=>fn()),frames,
    flushFrames(){const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn())}}
}

test('latest request sessions reject stale writes and release loading on failure and disposal',async t=>{
  const e=environment(t), pending=[deferred(),deferred()], accepted=[]
  const request=e.scope.run(()=>e.modules.load('views/device/list/hooks/useDeviceRequestSession.ts').useDeviceRequestSession(()=> 'failed'))
  const older=request.run(()=>pending[0].promise,v=>accepted.push(v)), newer=request.run(()=>pending[1].promise,v=>accepted.push(v))
  pending[0].resolve('old');await older
  assert.deepEqual(accepted,[]);assert.equal(request.loading.value,true)
  pending[1].reject(new Error('offline'));await newer
  assert.equal(request.error.value,'offline');assert.equal(request.loading.value,false)
  const last=deferred(),work=request.run(()=>last.promise,v=>accepted.push(v))
  e.scope.stop();last.resolve('late');await work
  assert.deepEqual(accepted,[]);assert.equal(request.loading.value,false)
})

test('trace sessions load once and invalidate replies after switching, hiding and deactivation',async t=>{
  const calls=[],e=environment(t,{getDeviceSessions(id){const d=deferred();calls.push({id,...d});return d.promise}})
  const props=vue.reactive({device:{id:'a',status:'online'},hideSession:false,refreshKey:''})
  const view=e.scope.run(()=>e.modules.load(root+'useIotDeviceTraceSessions.ts').useIotDeviceTraceSessions(props))
  e.activate();assert.equal(calls.length,1)
  props.device={id:'b',status:'online'};await settle();assert.equal(calls.length,2)
  calls[0].resolve({status:200,result:[{address:'old'}]});await settle();assert.equal(view.displayAddress.value,'')
  calls[1].resolve({status:200,result:[{address:'new'}]});await settle();assert.equal(view.displayAddress.value,'new')
  const reload=view.loadSessions();props.hideSession=true;await settle();calls[2].resolve({status:200,result:[{address:'hidden'}]});await reload
  assert.equal(view.displayAddress.value,'')
  e.deactivate();props.hideSession=false;props.device={id:'c',status:'online'};await settle();assert.equal(calls.length,3)
})

test('KeepAlive owns one trace subscription and resumes only the current device',async t=>{
  const sockets=[],e=environment(t,{existsDeviceDebugLogSupport:async()=>({status:200,result:false})},{
    '@jetlinks-web/core':{wsClient:{getWebSocket(key,topic){const stream=new Subject();sockets.push({key,topic,stream});return stream}}},
    '@jetlinks-web/utils':{randomString:()=>String(Math.random())}})
  const props=vue.reactive({device:{id:'a',status:'online'},properties:[],commands:[],hideSession:true})
  const view=e.scope.run(()=>e.modules.load(root+'useIotDeviceTraceWorkspace.ts').useIotDeviceTraceWorkspace(props))
  e.activate();e.activate();assert.equal(sockets.length,1)
  sockets[0].stream.next({payload:{type:'span',traceId:'a',messageId:'response-1',startTime:1}});e.flushFrames();await settle()
  view.focusMessageTrace('response-1');assert.equal(view.detailOpen.value,true)
  e.deactivate();assert.equal(sockets[0].stream.observed,false)
  props.device={id:'b',status:'online'};await settle();assert.equal(sockets.length,1);assert.equal(view.detailOpen.value,false)
  e.activate();assert.equal(sockets.length,2);assert.equal(sockets[1].topic,'/debug/device/b/trace')
  view.toggleSubscribe();assert.equal(sockets[1].stream.observed,false)
  e.scope.stop();assert.equal(e.frames.size,0)
})

test('debug send prevents duplicates and ignores a reply for the previous device',async t=>{
  const calls=[],e=environment(t,{sendDeviceMessage(id,data){const d=deferred();calls.push({id,data,...d});return d.promise}})
  const props=vue.reactive({device:{id:'a',status:'online'},properties:[{identifier:'temperature',name:'Temperature',accessMode:'read'}],commands:[]})
  const view=e.scope.run(()=>e.modules.load(root+'useIotDeviceTraceDebug.ts').useIotDeviceTraceDebug(props))
  view.readPropertyIds.value=['temperature']
  const first=view.send();await view.send();assert.equal(calls.length,1)
  props.device={id:'b',status:'online'};await settle();calls[0].resolve({status:200,result:[{messageId:'old'}]});await first
  assert.equal(view.invokeResult.value,null);assert.deepEqual(view.readPropertyIds.value,[]);assert.equal(view.loading.value,false)
})

test('closing an alarm during validation prevents its handling request and duplicate submission',async t=>{
  const calls=[],validation=deferred(),e=environment(t,{handleAlarmByDevice:async body=>calls.push(body)})
  const props=vue.reactive({open:true,readonly:false,record:{id:'alarm-a'}}),events=[]
  const view=e.scope.run(()=>e.modules.load(root+'useIotDeviceAlarmHandleModal.ts').useIotDeviceAlarmHandleModal(props,(...args)=>events.push(args)))
  let validations=0;view.formRef.value={validate(){validations++;return validation.promise}}
  const first=view.handleSubmit();await view.handleSubmit();assert.equal(validations,1)
  props.open=false;validation.resolve();await first
  assert.deepEqual(calls,[]);assert.deepEqual(events,[]);assert.equal(view.loading.value,false)
})

test('historical property data cannot refill a closed detail modal',async t=>{
  const calls=[],e=environment(t,{queryPropertyData(){const d=deferred();calls.push(d);return d.promise}})
  const props=vue.reactive({open:true,deviceId:'device',property:{identifier:'temperature',name:'Temperature',dataType:'double',valueType:{type:'double'}},tone:'normal'})
  const view=e.scope.run(()=>e.modules.load(root+'useIotDevicePropertyDetailModal.ts').useIotDevicePropertyDetailModal(props))
  await settle();assert.equal(calls.length,1)
  props.open=false;await settle();calls[0].resolve({result:{total:1,data:[{value:0,timestamp:1}]}});await settle()
  assert.deepEqual(view.detailRows.value,[]);assert.equal(view.pageTotal.value,0);assert.equal(view.loading.value,false)
  props.open=true;await settle();assert.equal(calls.length,2)
  calls[1].resolve({result:{total:1,data:[{value:0,timestamp:1}]}});await settle()
  view.openRowDetail(view.detailRows.value[0])
  assert.equal(view.selectedDetailRow.value.raw.value,0)
  props.open=false
  assert.equal(view.selectedDetailRow.value,null);assert.deepEqual(view.detailRows.value,[])
  assert.equal(view.pageTotal.value,0);assert.equal(view.loading.value,false)
})

test('location ignores older devices and an inline location invalidates a pending lookup',async t=>{
  const calls=[],e=environment(t,{queryDeviceGeo(params){const d=deferred();calls.push({params,...d});return d.promise}})
  const props=vue.reactive({device:{id:'a',name:'A'}})
  const view=e.scope.run(()=>e.modules.load(root+'useIotDeviceLocationCard.ts').useIotDeviceLocationCard(props))
  props.device={id:'b',name:'B'}
  assert.equal(calls.length,2)
  calls[1].resolve({result:{features:[{geometry:{coordinates:[121,31]}}]}});await settle()
  assert.deepEqual(view.mapPoint.value.lnglat,[121,31])
  calls[0].resolve({result:{features:[{geometry:{coordinates:[1,2]}}]}});await settle()
  assert.deepEqual(view.mapPoint.value.lnglat,[121,31]);assert.equal(view.loading.value,false)
  props.device={id:'c',name:'C'}
  props.device={id:'c',name:'C',longitude:0,latitude:0}
  calls[2].resolve({result:{features:[{geometry:{coordinates:[90,45]}}]}});await settle()
  assert.deepEqual(view.mapPoint.value.lnglat,[0,0]);assert.equal(calls.length,3);assert.equal(view.loading.value,false)
})

test('legacy diagnosis selects functions and submits zero/false inputs only once',async t=>{
  const calls=[],pending=deferred(),store=vue.reactive({current:{id:'device',metadata:JSON.stringify({properties:[{id:'readonly',expands:{type:['read']}}],functions:[{id:'run',inputs:[{id:'zero',valueType:{type:'int'}},{id:'flag',valueType:{type:'boolean'}}]}]})}})
  const e=environment(t,{}, {
    '../../../../../../../store/instance':{useInstanceStore:()=>store},
    '../../../../../../../api/instance':{executeFunctions(...args){calls.push(args);return pending.promise},readProperties:async()=>{},settingProperties:async()=>{}},
  })
  const view=e.scope.run(()=>e.modules.load('views/device/Instance/Detail/Diagnose/Message/Function/useDeviceDiagnosisFunction.ts').useDeviceDiagnosisFunction(()=>{}))
  view.modelRef.type='INVOKE_FUNCTION';assert.deepEqual(view._properties.value.map(item=>item.id),['run'])
  view.funcChange('run');view.modelRef.function='run';view.modelRef.inputs[0].value=0;view.modelRef.inputs[1].value=false
  view.formRef.value={validate:async()=>({})};view.inputsRef.value={onSave:async()=>true}
  const first=view.saveBtn();await view.saveBtn();await settle()
  assert.equal(calls.length,1);assert.deepEqual(calls[0],['device','run',{zero:0,flag:false}])
  pending.resolve();assert.equal(await first,true);assert.equal(view.saving.value,false)
})

import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { cloneDeep, omit, isEqual } from 'lodash-es'
import { createComponentLoader, createComponentRenderer, walk, flush, passthrough } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

const path = value => fileURLToPath(new URL(value, import.meta.url))
const folder = '../views/device/components/Metadata/Base/components/Properties/'
const schema = [{name:'Storage',properties:[
  {property:'storageType',name:'Storage mode',type:{type:'enum',elements:[{text:'Direct',value:'direct'},{text:'Ignore',value:'ignore'},{text:'JSON',value:'json-string'}]}},
  {property:'limit',name:'Limit',description:'Maximum saved values',type:{type:'int'}},
  {property:'enabled',name:'Enabled',type:{type:'boolean'}},
  {property:'source',name:'Source',type:{type:'string'}},
]}]
function setup(options={},initialState={}) {
  const calls=[], state={loadError:false,writeError:false,invalid:false,...initialState}
  const props=vue.reactive({inline:true,target:'product',metadataType:'properties',id:'temperature',type:'object',record:{},
    value:{source:'device',isKeyMetric:false,groupName:'Original',unknown:{zero:0}},...options})
  const product=vue.reactive({current:{id:'product'}}), device=vue.reactive({current:{id:'device'}})
  const loader=createComponentLoader({
    vue:{...vue,inject:()=>props.target},'vue-i18n':{useI18n:()=>({t:key=>key})},'lodash-es':{cloneDeep,omit,isEqual},
    '../../../../../../../store/product':{useProductStore:()=>product},
    '../../../../../../../store/instance':{useInstanceStore:()=>device},
    '../../../../../../../api/product':{getMetadataConfig:async()=>{calls.push('load');return state.read?state.read():state.loadError?{success:false,message:'Read failed'}:{success:true,result:cloneDeep(schema)}},getMetadataDeviceConfig:async()=>{calls.push('load-device');return {success:true,result:cloneDeep(schema)}}},
    '../../../../../../../../../jetlinks-web-core/src/components/Metadata/context':{useTableWrapper:()=>undefined},
    './hooks':{useMetrics:()=>({metrics:vue.ref([]),metricsQuery:async()=>{calls.push('metrics-read')},metricsUpdate:async()=>{calls.push('metrics');if(state.writeError)throw Error('Write failed')}})},
  })
  const {usePropertyOtherSettings}=loader(path(folder+'usePropertyOtherSettings.ts'))
  const scope=vue.effectScope(),settings=scope.run(()=>usePropertyOtherSettings(props,(...event)=>calls.push(event)))
  return {props,calls,state,settings,product,device,dispose:()=>scope.stop()}
}

test('inline settings load on demand, preserve unrelated edits and apply false and zero without duplicate overview settings',async t=>{
  const f=setup();t.after(f.dispose)
  await flush()
  assert.equal(f.calls.filter(call=>call==='load').length,1)
  f.settings.configValue.value.storageType='ignore';f.settings.configValue.value.limit=0;f.settings.configValue.value.enabled=false
  f.settings.configValue.value.source='manual'
  f.props.value.isKeyMetric=true;f.props.value.groupName='Moved group'
  assert.equal(await f.settings.apply(),true)
  const value=f.calls.find(call=>Array.isArray(call)&&call[0]==='update:value')[1]
  assert.equal(value.limit,0);assert.equal(value.enabled,false);assert.equal(value.storageType,'ignore')
  assert.equal(value.source,'device');assert.equal(value.isKeyMetric,true);assert.equal(value.groupName,'Moved group')
  assert.deepEqual(value.unknown,{zero:0});assert.equal(f.props.value.storageType,undefined)
  assert.equal(f.settings.modalVisible.value,true,'applying inline settings keeps the continuous editor open')
})

test('failed reads and metric writes retain the inline draft and can be retried; readonly never applies',async t=>{
  const f=setup({target:'device',type:'double'});t.after(f.dispose)
  f.settings.modalVisible.value=true;await flush()
  f.settings.configValue.value.limit=0
  f.settings.metricsRef.value={getData:async()=>[{id:'hot',value:0}]}
  f.state.writeError=true
  assert.equal(await f.settings.apply(),false)
  assert.equal(f.settings.error.value,'Write failed');assert.equal(f.settings.modalVisible.value,true)
  assert.equal(f.calls.filter(Array.isArray).length,0);assert.equal(f.settings.configValue.value.limit,0)
  f.state.writeError=false;assert.equal(await f.settings.apply(),true)
  const before=f.calls.length;f.props.readonly=true;assert.equal(await f.settings.apply(),false);assert.equal(f.calls.length,before)
  const p=setup({},{loadError:true});t.after(p.dispose)
  p.settings.modalVisible.value=true;await flush()
  assert.equal(p.settings.visible.value,false);assert.equal(p.settings.error.value,'Read failed')
  assert.equal(await p.settings.apply(),false)
  p.state.loadError=false;await p.settings.load();assert.equal(p.settings.visible.value,true)
})

test('restoring inline settings resets the reference editor from the host baseline before reloading metadata',async t=>{
  const original=[{id:'range',name:'Range',range:true,value:[0,80]}]
  const f=setup({type:'double',value:{metrics:original,unknown:false}});t.after(f.dispose);await flush()
  let restored
  f.settings.metricsRef.value={dirty:true,reset:value=>{restored=cloneDeep(value)}}
  f.settings.configValue.value.limit=42
  f.settings.cancel();await flush()
  assert.deepEqual(restored,original);assert.equal(f.settings.configValue.value.limit,undefined);assert.equal(f.settings.configValue.value.unknown,false)
})

test('inherited definitions show references before explicit device configuration and block readonly writes',async t=>{
  const f=setup({target:'device',type:'double',isProduct:true,definitionReadonly:true});t.after(f.dispose);await flush()
  f.settings.metrics.value=[{id:'range',name:'Range',range:true,value:[0,80]}]
  let restored
  f.settings.metricsRef.value={dirty:true,getData:async()=>[{id:'zero',name:'Zero',value:0}],reset:value=>{restored=cloneDeep(value)}}
  assert.equal(f.settings.readonly.value,true)
  assert.equal(await f.settings.apply(),false)
  assert.equal(f.calls.includes('metrics'),false)
  f.settings.editReferences();assert.equal(f.settings.readonly.value,false)
  f.settings.cancel();await flush()
  assert.deepEqual(restored,[{id:'range',name:'Range',range:true,value:[0,80]}])
  assert.equal(f.settings.readonly.value,true)
  f.settings.editReferences();assert.equal(await f.settings.apply(),true)
  assert.ok(f.calls.includes('metrics'));assert.equal(f.settings.readonly.value,true)
  for(const restrictions of [{readonly:true},{disabled:true},{isProduct:false},{target:'product'},{type:'string'}]) {
    const denied=setup({target:'device',type:'double',isProduct:true,definitionReadonly:true,...restrictions});t.after(denied.dispose);await flush()
    denied.settings.editReferences();assert.equal(denied.settings.readonly.value,true)
    assert.equal(await denied.settings.apply(),false);assert.equal(denied.calls.includes('metrics'),false)
  }
})

test('only supported, unset property storage defaults to direct without changing the draft', async t => {
  const f = setup(); t.after(f.dispose)
  await flush()
  const group = f.settings.config.value[0]
  assert.equal(f.settings.settingModelValue(group, 0), 'direct')
  assert.equal(f.settings.settingValue(group, 0), 'Direct')
  assert.equal(f.settings.configValue.value.storageType, undefined)
  assert.equal(f.settings.dirty.value, false)
  f.settings.configValue.value.limit = 0
  assert.equal(await f.settings.apply(), true)
  assert.equal(f.calls.find(call => Array.isArray(call) && call[0] === 'update:value')[1].storageType, undefined)
  for (const storageType of ['ignore', 'json-string']) {
    const saved = setup({ value: { storageType } }); t.after(saved.dispose)
    await flush()
    assert.equal(saved.settings.settingModelValue(saved.settings.config.value[0], 0), storageType)
    assert.equal(saved.settings.dirty.value, false)
  }
  const restricted = cloneDeep(group)
  restricted.properties[0].type.elements.shift()
  assert.equal(f.settings.settingModelValue(restricted, 0), undefined)
})

test('the same dynamic controls render inside the card or the existing modal, with readonly enforcement',async t=>{
  for(const inline of [true,false]) for(const readonly of [false,true]) {
    const f=setup({inline,readonly});t.after(f.dispose)
    const Modal=passthrough('modal')
    const load=createComponentLoader({
      'vue-i18n':{useI18n:()=>({t:key=>key})},'ant-design-vue':{Modal},
      '@jetlinks-web-core/components/Editable/index.vue':{default:passthrough('choice'),__esModule:true},
      '../../../../../../../../../jetlinks-web-core/src/components/Metadata/components/BooleanSelect/index.vue':{default:passthrough('boolean-choice'),__esModule:true},
      './usePropertyOtherSettings':{usePropertyOtherSettings:()=>f.settings},
      './Metrics/Metrics.vue':{default:passthrough('metrics'),__esModule:true},
      './components/CardItem.vue':{default:passthrough('overview'),__esModule:true},
      '@jetlinks-web-core/components/DocumentHelp':{default:passthrough('help'),__esModule:true},
    })
    const Component=load(path(folder+'OtherSetting.vue')).default,view=createComponentRenderer()
    const app=view.renderer.createApp({render:()=>vue.h(Component,{...f.props})})
    for(const [name,tag] of Object.entries({'j-permission-button':'button','a-button':'button','a-spin':'spin','a-alert':'alert','a-collapse':'collapse','a-collapse-panel':'panel','a-tooltip':'tooltip','a-select':'select','j-value-item':'value','j-empty':'empty',AIcon:'icon'}))app.component(name,passthrough(tag))
    app.mount(view.root);t.after(()=>app.unmount())
    f.settings.modalVisible.value=true;await flush()
    assert.equal(walk(view.root,node=>node.type==='modal').length,inline?0:1)
    if (readonly) assert.ok(walk(view.root,node=>node.text==='Direct').length)
    else assert.ok(walk(view.root,node=>node.type===(inline?'choice':'select')&&node.props.value==='direct').length)
    assert.equal(walk(view.root,node=>node.type==='value').length,readonly||inline?0:3)
    assert.equal(walk(view.root,node=>node.type==='overview').length,!inline&&!readonly?1:0)
    assert.ok(walk(view.root,node=>node.type==='label'&&node.children.some(child=>child.text==='Limit')).length)
    if(inline){
      f.settings.config.value=[{name:'Single field group',properties:[schema[0].properties[1]]}];await flush()
      assert.equal(walk(view.root,node=>node.type==='h4').length,0,'a single dynamic setting should not repeat its group heading')
      assert.ok(walk(view.root,node=>node.type==='label'&&node.children.some(child=>child.text==='Limit')).length)
    }
  }
})

test('late configuration and validation results cannot apply to a changed property',async t=>{
  const f=setup({inline:false});t.after(f.dispose)
  let resolveRead
  f.state.read=()=>new Promise(resolve=>resolveRead=resolve)
  f.settings.modalVisible.value=true;await vue.nextTick()
  f.state.read=undefined;f.props.id='other';await flush()
  resolveRead({success:true,result:[{name:'Old property',properties:[]}]});await flush()
  assert.equal(f.settings.config.value[0].name,'Storage')
  let resolveValidation
  f.settings.metricsRef.value={getData:()=>new Promise(resolve=>resolveValidation=resolve)}
  const pending=f.settings.apply()
  f.props.id='third';await vue.nextTick();resolveValidation([])
  assert.equal(await pending,false)
  assert.equal(f.calls.filter(Array.isArray).length,0)
})

test('inline restore resets only settings, remains open and disabled cards never request configuration',async t=>{
  const f=setup();t.after(f.dispose);await flush()
  f.settings.configValue.value.limit=10
  f.settings.cancel();await flush()
  assert.equal(f.settings.configValue.value.limit,undefined)
  assert.equal(f.settings.modalVisible.value,true)
  assert.equal(f.calls.filter(Array.isArray).length,0)
  const disabled=setup({disabled:true});t.after(disabled.dispose);await flush()
  assert.equal(disabled.calls.length,0)
})

test('typing an identifier preserves dynamic settings and refreshes once after field acceptance',async t=>{
  const f=setup({metadataType:'functions'});t.after(f.dispose);await flush()
  f.settings.configValue.value.limit=99
  f.props.identifierEditing=true;await flush()
  for(const id of ['', 't', 'te', 'test']){
    f.props.id=id;await flush()
    assert.equal(f.calls.filter(call=>call==='load').length,1)
    assert.equal(f.settings.config.value.length,1)
    assert.ok(f.settings.showContent.value,'empty input must not hide loaded settings')
    assert.equal(f.settings.configValue.value.limit,99)
    assert.equal(await f.settings.apply(),false,'the old schema must not apply to a draft identifier')
  }
  let resolveRead
  f.state.read=()=>new Promise(resolve=>resolveRead=resolve)
  f.props.identifierEditing=false;await flush()
  assert.equal(f.calls.filter(call=>call==='load').length,2)
  assert.equal(f.settings.visible.value,true);assert.equal(f.settings.config.value.length,1)
  assert.equal(f.settings.configValue.value.limit,99)
  assert.equal(await f.settings.apply(),false)
  resolveRead({success:true,result:cloneDeep(schema)});await flush()
  assert.equal(f.settings.ready.value,true);assert.equal(await f.settings.apply(),true)
  assert.equal(f.calls.find(call=>Array.isArray(call)&&call[0]==='update:value')[1].limit,99)
  f.props.identifierEditing=true;await flush();f.props.identifierEditing=false;await flush()
  assert.equal(f.calls.filter(call=>call==='load').length,2,'focus without a rename does not reload settings')
})

test('metric reads from a cancelled definition load cannot overwrite the active settings',async()=>{
  let resolveRead
  const loader=createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:key=>key})},'@jetlinks-web/hooks':{useRequest:()=>({})},
    '../../../../../../../api/instance':{queryMetric:()=>new Promise(resolve=>resolveRead=resolve)},
    '../../../../../../../store/product':{useProductStore:()=>({current:{id:'product'}})},
    '../../../../../../../store/instance':{useInstanceStore:()=>({current:{id:'device'}})},
  })
  const {useMetrics}=loader(path(folder+'hooks.ts'))
  const metrics=useMetrics({target:'device',record:{id:'point',expands:{}}})
  let current=true
  const pending=metrics.metricsQuery(()=>current);current=false
  resolveRead({success:true,result:[{id:'old'}]});await pending
  assert.deepEqual(metrics.metrics.value,[])
  const next=metrics.metricsQuery();resolveRead({success:true,result:[{id:'current'}]});await next
  assert.deepEqual(metrics.metrics.value,[{id:'current'}])
})

test('a failed rename refresh retains its draft and can reload the new definition',async t=>{
  const f=setup({metadataType:'functions'});t.after(f.dispose);await flush()
  f.settings.configValue.value.limit=99;f.props.identifierEditing=true;await flush()
  f.props.id='newId';f.state.loadError=true;f.props.identifierEditing=false;await flush()
  assert.equal(f.settings.ready.value,false);assert.equal(f.settings.visible.value,true)
  assert.equal(f.settings.config.value.length,1);assert.equal(f.settings.configValue.value.limit,99)
  assert.equal(f.settings.error.value,'Read failed');assert.equal(await f.settings.apply(),false)
  f.state.loadError=false;await f.settings.load()
  assert.equal(f.settings.ready.value,true);assert.equal(f.settings.configValue.value.limit,99)
})

test('the production Base host forwards identifier editing to dynamic settings',async t=>{
  const typing=vue.ref(false),record=vue.reactive({id:'call',expands:{custom:false}})
  const Editor=vue.defineComponent({setup:(_, {slots})=>()=>vue.h('editor',slots['extension-settings']?.({record,identifierEditing:typing.value}))})
  const Settings=vue.defineComponent({props:['identifierEditing','value'],setup:props=>()=>vue.h('settings',{typing:props.identifierEditing,value:props.value})})
  const load=createComponentLoader({
    '../../../../../components/ThingModelEditor/index.vue':{default:Editor,__esModule:true},
    './components':{OtherSetting:Settings,Source:passthrough('source')},
    './components/Import':{Import:passthrough('import')},
    './hooks/useModelEditor':{useModelEditor:()=>({dataSource:vue.ref([record]),editor:vue.ref(),loading:vue.ref(false),saveError:vue.ref(''),context:vue.ref({kind:'functions',readonly:false,canAdd:true}),columns:[],authorized:true,save(){},importMetadata(){},jumpProduct(){}})},
  })
  const Base=load(path('../views/device/components/Metadata/Base/Base.vue')).default,view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Base,{type:'functions',target:'product'})})
  app.config.globalProperties.$t=key=>key
  app.mount(view.root);t.after(()=>app.unmount())
  assert.equal(walk(view.root,node=>node.type==='settings')[0].props.typing,false)
  typing.value=true;await flush()
  assert.equal(walk(view.root,node=>node.type==='settings')[0].props.typing,true)
  assert.deepEqual(record.expands,{custom:false},'UI editing state is not serialized into expands')
})

test('unified inline mode syncs storage and metrics into the host draft, registers validation and restores on external revert',async t=>{
  let registeredValidator
  const f=setup({
    inline:true,
    target:'product',
    type:'double',
    value:{source:'device',isKeyMetric:false,storageType:'direct',metrics:[]},
    register:fn=>{registeredValidator=fn;return()=>{registeredValidator=undefined}},
  })
  t.after(f.dispose)
  await flush()

  assert.equal(f.settings.unifiedInline.value,true)
  assert.equal(f.settings.showLocalFooter.value,false)
  assert.equal(typeof registeredValidator,'function')

  f.settings.updateSetting('storageType','ignore')
  const storageUpdate=f.calls.filter(c=>Array.isArray(c)&&c[0]==='update:value').at(-1)[1]
  assert.equal(storageUpdate.storageType,'ignore')
  assert.equal(storageUpdate.source,'device')
  Object.assign(f.props.value,storageUpdate)
  await flush()

  const nextMetric=[{id:'high',name:'High',range:false,value:80}]
  f.settings.updateMetricsDraft(nextMetric)
  const metricUpdate=f.calls.filter(c=>Array.isArray(c)&&c[0]==='update:value').at(-1)[1]
  assert.deepEqual(metricUpdate.metrics,nextMetric)
  f.props.value={...f.props.value,...metricUpdate}
  await flush()
  assert.deepEqual(f.settings.metricsDisplay.value,nextMetric)

  // Simulate restoreItem / discardAll reverting props.value back to baseline.
  f.props.value={source:'device',isKeyMetric:false,storageType:'direct',metrics:[]}
  await flush()
  assert.equal(f.settings.configValue.value.storageType,'direct')
  assert.deepEqual(f.settings.metricsDisplay.value,[])

  f.settings.metricsRef.value={getData:async()=>{throw {errorFields:[{errors:['Invalid metric range']}]}}}
  await assert.rejects(
    ()=>registeredValidator(),
    err=>err.field==='metrics' && err.message==='Invalid metric range' && err.focus==='details'
  )
})

test('OtherSetting suppresses local Teleport apply footer in unified inline mode but keeps it for inherited readonly device references',async t=>{
  const renderOtherSetting=async(options,setupHooks)=>{
    const f=setup(options);t.after(f.dispose)
    const targetEl=vue.ref(null)
    const Teleport=vue.defineComponent({props:['to','disabled'],setup:(p,{slots})=>()=>vue.h('portal',{to:p.to,disabled:p.disabled},slots.default?.())})
    const load=createComponentLoader({
      vue:{...vue,Teleport},
      'vue-i18n':{useI18n:()=>({t:key=>key})},'ant-design-vue':{Modal:passthrough('modal')},
      '@jetlinks-web-core/components/Editable/index.vue':{default:passthrough('choice'),__esModule:true},
      '../../../../../../../../../jetlinks-web-core/src/components/Metadata/components/BooleanSelect/index.vue':{default:passthrough('boolean-choice'),__esModule:true},
      './usePropertyOtherSettings':{usePropertyOtherSettings:()=>f.settings},
      './Metrics/Metrics.vue':{default:passthrough('metrics'),__esModule:true},
      './components/CardItem.vue':{default:passthrough('overview'),__esModule:true},
      '@jetlinks-web-core/components/DocumentHelp':{default:passthrough('help'),__esModule:true},
    })
    const Component=load(path(folder+'OtherSetting.vue')).default,view=createComponentRenderer()
    const app=view.renderer.createApp({render:()=>vue.h(Component,{...f.props,actionsTarget:targetEl.value})})
    for(const [name,tag] of Object.entries({'j-permission-button':'button','a-button':'button','a-spin':'spin','a-alert':'alert','a-collapse':'collapse','a-collapse-panel':'panel','a-tooltip':'tooltip','a-select':'select','j-value-item':'value','j-empty':'empty',AIcon:'icon'}))app.component(name,passthrough(tag))
    app.mount(view.root);t.after(()=>app.unmount())
    await flush()
    if(setupHooks)await setupHooks(f)
    await flush()
    return {f,view}
  }

  const editable=await renderOtherSetting({inline:true,target:'product',type:'double',definitionReadonly:false})
  assert.equal(editable.f.settings.showLocalFooter.value,false)
  assert.equal(walk(editable.view.root,node=>node.type==='portal').length,0,'normal inline mode must not teleport a conflicting local apply button')

  const inherited=await renderOtherSetting(
    {inline:true,target:'device',type:'double',isProduct:true,definitionReadonly:true},
    async f=>{f.settings.editReferences()}
  )
  assert.equal(inherited.f.settings.showLocalFooter.value,true)
  assert.equal(walk(inherited.view.root,node=>node.type==='portal').length,1,'inherited readonly device references keep local save footer')
  assert.ok(walk(inherited.view.root,node=>node.text==='ThingModelEditor.saveDeviceReferences').length)
})

test('inherited readonly device reference editing reports extension editing state and local saved feedback',async t=>{
  const editingEvents=[]
  const f=setup({
    inline:true,target:'device',type:'double',isProduct:true,definitionReadonly:true,
    onExtensionEditing:active=>editingEvents.push(active),
  })
  t.after(f.dispose)
  await flush()
  assert.equal(editingEvents.at(-1),false)
  assert.equal(f.settings.justSavedReferences.value,false)
  f.settings.metricsRef.value={dirty:true,getData:async()=>[{id:'max',name:'Max',value:80}],reset(){}}
  f.settings.editReferences();await flush()
  assert.equal(editingEvents.at(-1),true)
  assert.equal(await f.settings.apply(),true);await flush()
  assert.equal(editingEvents.at(-1),false)
  assert.equal(f.settings.justSavedReferences.value,true)
})


test('leaving an expanded device or product configuration does not fetch without an owner', async t=>{
  for (const target of ['device','product']) {
    const f=setup({target,type:'double'}); t.after(f.dispose)
    await flush()
    assert.equal(f.settings.visible.value,true)
    const before=f.calls.slice()
    f[target].current={}
    await flush()
    assert.deepEqual(f.calls,before)
    assert.equal(f.settings.visible.value,false)
    assert.equal(f.settings.loading.value,false)
  }
})

test('device metric settings never request an absent owner or publish a late read after leaving', async()=>{
  const device=vue.reactive({current:{id:'device-1'}})
  const calls=[]
  let complete
  const loader=createComponentLoader({vue,'vue-i18n':{useI18n:()=>({t:key=>key})},'@jetlinks-web/hooks':{},
    '../../../../../../../store/product':{},'../../../../../../../store/instance':{useInstanceStore:()=>device},
    '../../../../../../../api/instance':{
      queryMetric:(...args)=>{calls.push(args);return new Promise(resolve=>{complete=resolve})},
      saveMetric:()=>assert.fail('must not save without an owner'),
    },
  })
  const {useMetrics}=loader(path(folder+'hooks.ts'))
  const {metrics,metricsQuery,metricsUpdate}=useMetrics({target:'device',record:{id:'liquidlevel',expands:{metrics:[{id:'fallback'}]}}})
  const loading=metricsQuery()
  device.current={}
  await metricsQuery()
  await assert.rejects(metricsUpdate(), /settingsApplyFailed/)
  complete({success:true,result:[{id:'old'}]})
  await loading
  assert.deepEqual(calls,[['device-1','liquidlevel']])
  assert.deepEqual(metrics.value,[])
})

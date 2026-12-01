import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { cloneDeep, omit } from 'lodash-es'
import { createComponentLoader, createComponentRenderer, walk, flush, passthrough } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

const path = value => new URL(value, import.meta.url).pathname
const folder = '../views/device/components/Metadata/Base/components/Properties/'
const schema = [{name:'Storage',properties:[
  {property:'storageType',name:'Storage mode',type:{type:'enum',elements:[{text:'Ignore',value:'ignore'}]}},
  {property:'limit',name:'Limit',description:'Maximum saved values',type:{type:'int'}},
  {property:'enabled',name:'Enabled',type:{type:'boolean'}},
  {property:'source',name:'Source',type:{type:'string'}},
]}]
function setup(options={}) {
  const calls=[], state={loadError:false,writeError:false,invalid:false}
  const props=vue.reactive({inline:true,target:'product',metadataType:'properties',id:'temperature',type:'object',record:{},
    value:{source:'device',isKeyMetric:false,groupName:'Original',unknown:{zero:0}},...options})
  const loader=createComponentLoader({
    vue:{...vue,inject:()=>props.target},'vue-i18n':{useI18n:()=>({t:key=>key})},'lodash-es':{cloneDeep,omit},
    '../../../../../../../store/product':{useProductStore:()=>({current:{id:'product'}})},
    '../../../../../../../store/instance':{useInstanceStore:()=>({current:{id:'device'}})},
    '../../../../../../../api/product':{getMetadataConfig:async()=>{calls.push('load');return state.read?state.read():state.loadError?{success:false,message:'Read failed'}:{success:true,result:cloneDeep(schema)}},getMetadataDeviceConfig:async()=>({success:true,result:cloneDeep(schema)})},
    '../../../../../../../components/Metadata/context':{useTableWrapper:()=>undefined},
    './hooks':{useMetrics:()=>({metrics:vue.ref([]),metricsQuery:async()=>{},metricsUpdate:async()=>{calls.push('metrics');if(state.writeError)throw Error('Write failed')}})},
  })
  const {usePropertyOtherSettings}=loader(path(folder+'usePropertyOtherSettings.ts'))
  const scope=vue.effectScope(),settings=scope.run(()=>usePropertyOtherSettings(props,(...event)=>calls.push(event)))
  return {props,calls,state,settings,dispose:()=>scope.stop()}
}

test('inline settings load on demand, preserve unrelated edits and apply false and zero without duplicate overview settings',async t=>{
  const f=setup();t.after(f.dispose)
  assert.deepEqual(f.calls,[])
  f.settings.modalVisible.value=true;await flush()
  assert.equal(f.calls.filter(call=>call==='load').length,1)
  f.settings.configValue.value.storageType='ignore';f.settings.configValue.value.limit=0;f.settings.configValue.value.enabled=false
  f.settings.configValue.value.source='manual'
  f.props.value.isKeyMetric=true;f.props.value.groupName='Moved group'
  assert.equal(await f.settings.apply(),true)
  const value=f.calls.find(call=>Array.isArray(call)&&call[0]==='update:value')[1]
  assert.equal(value.limit,0);assert.equal(value.enabled,false);assert.equal(value.storageType,'ignore')
  assert.equal(value.source,'device');assert.equal(value.isKeyMetric,true);assert.equal(value.groupName,'Moved group')
  assert.deepEqual(value.unknown,{zero:0});assert.equal(f.props.value.storageType,undefined)
  assert.equal(f.settings.modalVisible.value,false)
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
  const p=setup();t.after(p.dispose);p.state.loadError=true
  p.settings.modalVisible.value=true;await flush()
  assert.equal(p.settings.visible.value,false);assert.equal(p.settings.error.value,'Read failed')
  assert.equal(await p.settings.apply(),false)
  p.state.loadError=false;await p.settings.load();assert.equal(p.settings.visible.value,true)
})

test('the same dynamic controls render inside the card or the existing modal, with readonly enforcement',async t=>{
  for(const inline of [true,false]) for(const readonly of [false,true]) {
    const f=setup({inline,readonly});t.after(f.dispose)
    const Modal=passthrough('modal')
    const load=createComponentLoader({
      'vue-i18n':{useI18n:()=>({t:key=>key})},'ant-design-vue':{Modal},
      '@jetlinks-web-core/components/Editable/index.vue':{default:passthrough('choice'),__esModule:true},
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
    assert.equal(walk(view.root,node=>node.type==='value').length,readonly?0:3)
    assert.equal(walk(view.root,node=>node.type==='overview').length,!inline&&!readonly?1:0)
    assert.ok(walk(view.root,node=>node.type==='label'&&node.children.some(child=>child.text==='Limit')).length)
  }
})

test('late configuration and validation results cannot apply to a changed property',async t=>{
  const f=setup();t.after(f.dispose)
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

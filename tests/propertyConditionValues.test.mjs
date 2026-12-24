import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import Schema from 'async-validator'
const Validator=Schema.default || Schema
import { get } from 'lodash-es'
import { createComponentLoader, createComponentRenderer, walk, flush, passthrough } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
const path = value => fileURLToPath(new URL(value, import.meta.url))
const folder='../views/device/components/Metadata/Base/components/Properties/Metrics/'
const {createConditionValue,normalizeConditionValues,conditionValueError}=createComponentLoader()(path(folder+'conditionValues.ts'))

test('new reference values start with unique editable names and identifiers, while the actual value remains required',()=>{
  const name=index=>`Reference ${index}`
  const values=[{id:'reference_1',name:'Custom'},{id:'custom',name:'Reference 2'}]
  const created=createConditionValue(values,name)
  assert.deepEqual(created,{id:'reference_3',name:'Reference 3',range:false,value:undefined})
  assert.equal(conditionValueError(created,'double'),'ThingModelEditor.conditionValueRequired')
  assert.equal(values.length,2)
})

test('condition values preserve legacy ranges, false, zero and unknown configuration without changing input data',()=>{
  const original=[{id:'zero',value:0,range:false,expands:{custom:false}},{id:'off',value:false},{id:'range',range:true,value:'0,10'}]
  const copy=normalizeConditionValues(original)
  assert.deepEqual(copy.map(item=>item.value),[0,false,['0','10']])
  copy[0].expands.custom=true;assert.equal(original[0].expands.custom,false)
  assert.equal(original[2].value,'0,10')
  for(const [item,type,error] of [[copy[0],'double',undefined],[copy[1],'boolean',undefined],[copy[2],'double',undefined],[{range:true,value:[0,0]},'double','Properties.OtherSetting.237457-27'],[{range:true,value:[0,undefined]},'double','ThingModelEditor.conditionValueRequired'],[{value:'bad'},'int','ThingModelEditor.conditionNumberRequired']])assert.equal(conditionValueError(item,type),error)
})

function mount(value,readonly=false,type='double') {
  const view=createComponentRenderer(),props=vue.reactive({value,readonly,type}),validations=[]
  const Form=vue.defineComponent({props:['model'],setup:(props,{slots,expose})=>{
    expose({clearValidate:()=>{},validateFields:async fields=>{validations.push(fields)},validate:async()=>{
      for(const field of walk(view.root,node=>node.type==='form-item'))if(field.props.rules){
        const schema=new Validator({value:field.props.rules})
        await schema.validate({value:get(props.model,field.props.name)})
      }
    }})
    return()=>vue.h('form',slots.default?.())
  }})
  const Input=vue.defineComponent({props:['value','label'],emits:['update:value'],setup:(props,{emit})=>()=>vue.h('input-name',{value:props.value,label:props.label,onPick:value=>emit('update:value',value)})})
  const Choice=vue.defineComponent({props:['value','componentProps'],emits:['change'],setup:(props,{emit})=>()=>vue.h('choice',{value:props.value,onPick:value=>emit('change',value)})})
  const Value=vue.defineComponent({props:['value','label'],emits:['update:value'],setup:(props,{emit})=>()=>vue.h('condition-input',{value:props.value,label:props.label,onPick:value=>emit('update:value',value)})})
  const load=createComponentLoader({'vue-i18n':{useI18n:()=>({t:key=>key})},'@jetlinks-web-core/components/Editable/index.vue':{default:Choice,__esModule:true},'@jetlinks-web-core/components/Editable/InputEditable.vue':{default:Input,__esModule:true},'./item.vue':{default:Value,__esModule:true}})
  const Component=load(path(folder+'Metrics.vue')).default,component=vue.ref()
  const app=view.renderer.createApp({render:()=>vue.h(Component,{...props,ref:component})})
  app.component('a-form',Form)
  for(const [name,tag] of Object.entries({'a-form-item':'form-item','a-button':'button','a-tooltip':'tooltip',AIcon:'icon'}))app.component(name,passthrough(tag))
  app.mount(view.root)
  return{view,props,component,validations,dispose:()=>app.unmount()}
}

test('inline conditions validate names, reference identifiers and ranges, and return an isolated full draft',async t=>{
  const input=[{id:'hot',name:'High',range:false,value:0,expands:{custom:1}},{id:'cold',name:'Low',range:false,value:10}]
  const f=mount(input);t.after(f.dispose)
  walk(f.view.root,node=>node.type==='choice')[0].props.onPick('range');await flush()
  const values=walk(f.view.root,node=>node.type==='condition-input')
  values[0].props.onPick(0);values[1].props.onPick(80);await flush()
  const saved=await f.component.value.getData()
  assert.deepEqual(saved[0].value,[0,80]);assert.equal(input[0].range,false);assert.equal(input[0].value,0)
  saved[0].expands.custom=2;assert.equal(input[0].expands.custom,1)
  const ids=walk(f.view.root,node=>node.type==='input-name'&&node.props.label==='ThingModelEditor.conditionId')
  ids[0].props.onPick('cold');await flush();await assert.rejects(f.component.value.getData())
  ids[0].props.onPick('valid-id');await flush();await f.component.value.getData()
  walk(f.view.root,node=>node.type==='condition-input')[1].props.onPick(0);await flush();await assert.rejects(f.component.value.getData())
})

test('readonly and empty condition lists have no write controls or empty table',async t=>{
  for(const value of [[],[{id:'off',name:'Off',value:false}]]){
    const f=mount(value,true,'boolean');t.after(f.dispose)
    assert.equal(walk(f.view.root,node=>['choice','condition-input','input-name','button','table'].includes(node.type)).length,0)
    if(value.length)assert.ok(walk(f.view.root,node=>node.text==='false').length)
  }
})

test('range inputs validate after leaving the whole expression, not between endpoints or in readonly mode',async t=>{
  const f=mount([{id:'range',name:'Range',range:true,value:[0,undefined]}]);t.after(f.dispose)
  const expression=walk(f.view.root,node=>node.props.class==='condition-expression')[0]
  expression.props.onFocusout({currentTarget:{contains:()=>true},relatedTarget:{}})
  assert.deepEqual(f.validations,[])
  expression.props.onFocusout({currentTarget:{contains:()=>false},relatedTarget:null});await flush()
  assert.deepEqual(f.validations,[[['items',0,'value']]])
  f.props.readonly=true;await flush()
  walk(f.view.root,node=>node.props.class==='condition-expression')[0].props.onFocusout({currentTarget:{contains:()=>false},relatedTarget:null})
  assert.equal(f.validations.length,1)
})

test('restoring references resets an edited draft even when the host baseline has not changed',async t=>{
  const original=[{id:'range',name:'Range',range:true,value:[0,80],expands:{flag:false}}]
  const f=mount(original);t.after(f.dispose)
  walk(f.view.root,node=>node.type==='condition-input')[1].props.onPick(81);await flush()
  assert.equal(f.component.value.dirty,true)
  f.component.value.reset(original);await flush()
  assert.deepEqual((await f.component.value.getData())[0].value,[0,80]);assert.equal(f.component.value.dirty,false)
  const result=await f.component.value.getData();result[0].expands.flag=true;assert.equal(original[0].expands.flag,false)
})

test('inline boolean input retains the actual false or zero option value',async t=>{
  const Choice=vue.defineComponent({props:['value','componentProps'],emits:['update:value','change'],setup:(props,{emit})=>()=>vue.h('choice',{value:props.value,onPick:value=>{emit('update:value',value);emit('change',value)}})})
  const load=createComponentLoader({'vue-i18n':{useI18n:()=>({t:key=>key})},'@jetlinks-web-core/components/Editable/index.vue':{default:Choice,__esModule:true},'ant-design-vue':{Form:{useInjectFormItemContext:()=>({onFieldChange(){}})}},'../../../../../../../../components/Metadata/context':{useTableWrapper:()=>undefined}})
  const Input=load(path(folder+'item.vue')).default,view=createComponentRenderer(),value=vue.ref(false)
  const options=vue.ref([{label:'No',value:false},{label:'Yes',value:true}])
  const app=view.renderer.createApp({setup(){vue.provide('metricsType','boolean');return()=>vue.h(Input,{inline:true,value:value.value,options:options.value,'onUpdate:value':next=>value.value=next})}})
  app.mount(view.root);t.after(()=>app.unmount())
  const picker=()=>walk(view.root,node=>node.type==='choice')[0]
  assert.equal(picker().props.value,'false');picker().props.onPick('false');await flush();assert.equal(value.value,false)
  options.value=[{label:'No',value:0},{label:'Yes',value:1}];picker().props.onPick(0);await flush();assert.equal(value.value,0)
})

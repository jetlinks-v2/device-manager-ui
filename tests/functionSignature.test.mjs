import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { createComponentLoader, createComponentRenderer, walk, flush, passthrough, textContent } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
const path = value => fileURLToPath(new URL(value, import.meta.url))

test('signature fragments route to their editor, preserve all parameters and expose readonly syntax',async t=>{
  let idFocus=0
  const Input=vue.defineComponent({props:['value','textStyle','placeholder'],setup:(props,{expose})=>{expose({edit:async()=>idFocus++});return()=>vue.h('identifier-editor',{value:props.value,style:props.textStyle,placeholder:props.placeholder})}})
  const load=createComponentLoader({
    '@jetlinks-web-core/locales': { default: { global: { t: key => key } }, __esModule: true },
    'vue-i18n':{useI18n:()=>({t:key=>key==='Base.columns.448718-42'?'Object':key,locale:vue.ref('en')})},
    '@jetlinks-web-core/components/I18n':{i18nText:value=>value},
    '@jetlinks-web-core/components/Editable/InputEditable.vue':{default:Input,__esModule:true},
  })
  const Signature=load(path('../../../jetlinks-web-core/src/components/Metadata/SectionEditor/FunctionSignature.vue')).default
  const record=vue.reactive({id:'StartPushStreaming',inputs:[{id:'channel',name:'通道ID'},{id:'stream',name:'流ID'}],output:{type:'object'}})
  const editing=vue.reactive({active:false,focus:'details',request:0}),editable=vue.ref(true),opened=[],view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Signature,{record,editing,editable:editable.value,onOpen:focus=>opened.push(focus)})})
  app.component('AIcon',passthrough('icon'));app.mount(view.root);t.after(()=>app.unmount())
  assert.match(textContent(view.root),/StartPushStreaming\(通道ID, 流ID\): Object/)
  const buttons=()=>walk(view.root,node=>node.type==='button')
  buttons()[0].props.onClick();buttons()[2].props.onClick();buttons()[3].props.onClick();buttons()[4].props.onClick()
  assert.deepEqual(opened,['id','input:1','add-input','output'])
  editing.active=true;editing.focus='id';editing.request++;await flush();assert.equal(idFocus,1)
  const identifier=()=>walk(view.root,node=>node.type==='identifier-editor')[0]
  const width=identifier().props.style.width
  assert.equal(identifier().props.style['--input-editable-height'],'28px')
  assert.equal(identifier().props.placeholder,'Metadata.field.identifierLabel')
  record.id='';await flush();assert.equal(identifier().props.style.width,width,'clearing must not resize the signature slot')
  record.id='A'.repeat(64);editing.request++;await flush();assert.equal(identifier().props.style.width,width,'typing or refocusing must not reflow the signature')
  editing.active=false;await flush();editing.active=true;await flush();assert.equal(identifier().props.style.width,'32ch','a new edit session can size for the accepted identifier')
  record.id='StartPushStreaming'
  record.inputs=[];delete record.output;editable.value=false;await flush()
  assert.match(textContent(view.root),/StartPushStreaming\(\): ThingModelEditor.functionNoOutput/)
  assert.equal(buttons().length,0)
  record.inputs={legacy:true};await flush();assert.match(textContent(view.root),/\(\): ThingModelEditor.functionNoOutput/)
})

test('signature selection opens shared fields once and coordinates with field selection',async t=>{
  const selected=[],added=[];let focusedReturn=0
  const Fields=vue.defineComponent({props:['value'],emits:['update:value','select'],setup(props,{emit,expose}){
    expose({validate:async()=>true,editAt:async index=>selected.push(index),add:()=>{added.push(true);const next=[...props.value,{id:'new',name:'New',valueType:{type:'int'}}];emit('update:value',next);emit('select',next.length-1)}})
    return()=>vue.h('shared-fields',{onSelect:index=>emit('select',index)})
  }})
  const Type=vue.defineComponent({setup:(_, {expose})=>{expose({focus:()=>focusedReturn++});return()=>vue.h('return-type')}})
  const shell=passthrough('type-parameters')
  const load=createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:key=>key})},
    '../components/Type/Parameters.vue':{default:shell,__esModule:true},
    '../components/Object/InlineFields.vue':{default:Fields,__esModule:true},
    './ModelDefinition.vue':{default:shell,__esModule:true},
    '../components/Type/index.vue':{default:Type,__esModule:true},
    './ModelItemControls.vue':{default:shell,__esModule:true},
    './useReadonlyMetadata':{useReadonlyMetadata:()=>({readonlyValue:()=>''})},
  })
  const Editor=load(path('../../../jetlinks-web-core/src/components/Metadata/SectionEditor/ModelItemFields.vue')).default
  const record=vue.reactive({inputs:[{id:'a'},{id:'b'}],output:{type:'int'},expands:{}}),editing=vue.reactive({active:true,focus:'input:1',request:1}),editable=vue.ref(true),view=createComponentRenderer()
  const renderTick=vue.ref(0)
  const app=view.renderer.createApp({render:()=>{renderTick.value;return vue.h(Editor,{record,index:0,context:{kind:'functions'},editing:{...editing},editable:editable.value,register:()=>()=>{},onFocus:focus=>editing.focus=focus})}})
  app.component('a-tooltip',passthrough('tooltip'));app.component('AIcon',passthrough('icon'))
  app.mount(view.root);t.after(()=>app.unmount());await flush();assert.deepEqual(selected,[1])
  renderTick.value++;await flush();assert.deepEqual(selected,[1],'a host dirty-state render must not reopen or refocus the selected editor')
  for(const node of walk(view.root,()=>true))node.scrollIntoView=()=>{}
  editing.focus='add-input';editing.request++;await flush()
  assert.equal(added.length,1,'signature add must not loop when selection synchronizes')
  assert.equal(record.inputs.length,3);assert.equal(editing.focus,'input:2');assert.equal(selected.at(-1),2)
  editing.focus='output';editing.request++;await flush();assert.equal(focusedReturn,1)
  walk(view.root,node=>node.type==='shared-fields')[0].props.onSelect(0);await flush();assert.equal(editing.focus,'input:0')
  editable.value=false;await flush();const before=selected.length
  editing.focus='input:1';editing.request++;await flush();assert.equal(selected.length,before)
  record.inputs=[];await flush();assert.match(textContent(view.root),/ThingModelEditor.functionNoInputs/)
})

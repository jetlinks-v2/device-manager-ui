import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { createComponentLoader, createComponentRenderer, walk, flush, passthrough } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

const path = value => new URL(value, import.meta.url).pathname
const presentation = createComponentLoader()(path('../components/Metadata/presentation.ts'))

test('model cards distinguish function inputs/returns and event payloads, limit previews and handle missing definitions', async t => {
  const shell=passthrough('span')
  const load=createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:key=>key,locale:vue.ref('zh')})},
    '@jetlinks-web-core/components/Editable/InputEditable.vue':{default:shell,__esModule:true},
    '@jetlinks-web-core/components/InlineEditSurface':{default:passthrough('surface'),useEditorDismiss(){},__esModule:true},
    '@jetlinks-web-core/components/I18n':{I18nTextEditable:shell,I18nTextField:shell,i18nText:value=>value},
    './useReadonlyMetadata':{useReadonlyMetadata:()=>({readonlyValue:(record,field)=>record[field]?.type || ''})},
    '../Metadata':{TypeSelect:shell,getMetadataTypeLabel:presentation.getMetadataTypeLabel},
  })
  const Card=load(path('../components/ThingModelEditor/ThingModelRow.vue')).default
  const fields=Array.from({length:5},(_,index)=>({id:`f${index}`,name:`Field ${index}`,expands:{}}))
  const context=vue.reactive({kind:'functions',target:'product',readonly:false,canAdd:true})
  const state=vue.reactive({key:'one',item:{id:'call',name:'Call',inputs:fields,output:{type:'boolean'},expands:{}},active:false,visited:false,editable:true,sortable:false,filtering:false,error:'',focus:'name',request:0,dirty:false,existing:true})
  const opened=[],view=createComponentRenderer(),app=view.renderer.createApp({render:()=>vue.h(Card,{context,state,onOpen:value=>opened.push(value)},{type:()=>vue.h('summary','5 fields'),source:()=>vue.h('summary','async')})})
  for(const [name,tag] of Object.entries({AIcon:'icon','a-tooltip':'tooltip','a-button':'button','a-dropdown':'dropdown','a-menu':'menu','a-menu-item':'item','a-tag':'tag'}))app.component(name,passthrough(tag))
  app.mount(view.root);t.after(()=>app.unmount())
  const text=()=>walk(view.root,()=>true).map(node=>node.text).join(' ')
  assert.match(text(),/functionInputs/);assert.match(text(),/functionOutput/);assert.match(text(),/boolean/)
  assert.match(text(),/Field 2/);assert.doesNotMatch(text(),/Field 3/);assert.match(text(),/\+2/)
  const configure=walk(view.root,node=>node.type==='button'&&node.props['aria-label']==='ThingModelEditor.configure')[0]
  configure.props.onClick();assert.deepEqual(opened,['name'])
  state.item.inputs=[];delete state.item.output;await flush()
  assert.match(text(),/functionNoInputs/);assert.match(text(),/functionNoOutput/)
  state.item.inputs={legacy:true};await flush();assert.match(text(),/functionNoInputs/)
  context.kind='events';state.item.valueType={type:'object',properties:fields};state.item.expands.level='warn';await flush()
  assert.ok(walk(view.root,node=>String(node.props.class).includes('level-warn')).length)
  assert.match(text(),/Field 2/);assert.doesNotMatch(text(),/functionInputs|Field 3/)
  state.item.valueType.properties=[];await flush();assert.match(text(),/eventNoFields/)
})

test('metadata icons keep existing type meanings and safely represent unknown definitions and sources', () => {
  const expected = {
    int:'NumberOutlined',long:'NumberOutlined',float:'NumberOutlined',double:'NumberOutlined',
    string:'FontSizeOutlined',boolean:'CheckCircleOutlined',enum:'UnorderedListOutlined',date:'CalendarOutlined',
    file:'FileOutlined',array:'BarsOutlined',object:'ProfileOutlined',geoPoint:'EnvironmentOutlined',password:'LockOutlined',
  }
  for (const [type, icon] of Object.entries(expected)) assert.equal(presentation.getMetadataTypeIcon(type), icon)
  for (const type of [undefined,'','future','constructor']) assert.equal(presentation.getMetadataTypeIcon(type), 'QuestionCircleOutlined')
  assert.equal(presentation.getMetadataSourceIcon('device'), 'ApiOutlined')
  assert.equal(presentation.getMetadataSourceIcon('manual'), 'EditOutlined')
  assert.equal(presentation.getMetadataSourceIcon('rule'), 'FunctionOutlined')
  assert.equal(presentation.getMetadataSourceIcon('constructor'), 'QuestionCircleOutlined')
  assert.equal(presentation.getMetadataTypeLabel('boolean',key=>key),'PropertyRules.metadata.type.boolean')
  assert.equal(presentation.getMetadataTypeLabel('double',key=>key),'PropertyRules.metadata.type.number')
  assert.equal(presentation.getMetadataTypeLabel('constructor',key=>key),'PropertyRules.metadata.type.unknown')
})

test('boolean selectors can explicitly show an unset response mode while preserving legacy defaults and false/zero values', async t => {
  const Select=vue.defineComponent({props:['value'],emits:['update:value','change'],setup:(props,{emit})=>()=>vue.h('boolean-picker',{value:props.value,onPick:value=>{emit('update:value',value);emit('change',value)}})})
  const load=createComponentLoader({
    'ant-design-vue/lib/select':{selectProps:()=>({})},
    '@jetlinks-web-core/locales':{global:{t:key=>key}},
    '../../context':{useTableWrapper:()=>undefined},
  })
  const BooleanSelect=load(path('../components/Metadata/components/BooleanSelect/index.vue')).default
  const value=vue.ref(),allowUnset=vue.ref(true),trueValue=vue.ref(true),falseValue=vue.ref(false),view=createComponentRenderer(),updates=[]
  const app=view.renderer.createApp({render:()=>vue.h(BooleanSelect,{value:value.value,allowUnset:allowUnset.value,trueValue:trueValue.value,falseValue:falseValue.value,'onUpdate:value':next=>{value.value=next;updates.push(next)}})})
  app.component('a-select',Select);app.mount(view.root);t.after(()=>app.unmount())
  const picker=()=>walk(view.root,node=>node.type==='boolean-picker')[0]
  assert.equal(picker().props.value,undefined);assert.deepEqual(updates,[])
  picker().props.onPick('false');await flush();assert.equal(value.value,false);assert.equal(picker().props.value,'false')
  picker().props.onPick(undefined);await flush();assert.equal(value.value,undefined);assert.equal(picker().props.value,undefined)
  value.value='';allowUnset.value=false;await flush();assert.equal(picker().props.value,'true')
  value.value=0;allowUnset.value=true;await flush();assert.equal(picker().props.value,undefined,'unknown values must not masquerade as a configured boolean')
  trueValue.value=1;falseValue.value=0;await flush();assert.equal(picker().props.value,0,'configured zero must remain a real choice')
})

test('inline units preserve zero, custom values and clearing without mutating picker values or changing legacy controls', async t => {
  let changes = 0
  const Select = vue.defineComponent({
    props:['value','bordered','allowClear'], emits:['update:value','change'],
    setup:(props,{emit})=>()=>vue.h('unit-picker',{
      value:props.value,bordered:props.bordered,allowClear:props.allowClear,
      onPick:value=>{emit('update:value',value);emit('change',value)},
    }),
  })
  const load = createComponentLoader({
    'ant-design-vue':{Select,Form:{useInjectFormItemContext:()=>({onFieldChange(){changes++}})}},
    '../../context':{useTableWrapper:()=>undefined},
    '../../../../views/device/components/Metadata/Base/columns':{useGetUnit:()=>vue.ref([{value:'percent',label:'%'}])},
  })
  const Unit = load(path('../components/Metadata/components/UnitSelect/index.vue')).default
  const value = vue.ref(0), inline = vue.ref(true), view = createComponentRenderer()
  const app = view.renderer.createApp({render:()=>vue.h(Unit,{value:value.value,inline:inline.value,'onUpdate:value':next=>value.value=next})})
  app.config.globalProperties.$t = key=>key
  app.mount(view.root);t.after(()=>app.unmount())
  const picker = ()=>walk(view.root,node=>node.type==='unit-picker')[0]
  assert.deepEqual(picker().props.value,[0])
  assert.equal(picker().props.bordered,false)
  const chosen = ['percent','custom/s']
  picker().props.onPick(chosen);await flush()
  assert.deepEqual(chosen,['percent','custom/s'])
  assert.equal(value.value,'custom/s')
  assert.deepEqual(picker().props.value,['custom/s'])
  picker().props.onPick([]);await flush()
  assert.equal(value.value,undefined)
  assert.deepEqual(picker().props.value,[])
  assert.equal(changes,2)
  inline.value=false;await flush()
  assert.equal(picker().props.bordered,true)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { createComponentLoader, createComponentRenderer, walk, flush, passthrough } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

const path = value => new URL(value, import.meta.url).pathname
const presentation = createComponentLoader()(path('../components/Metadata/presentation.ts'))
const inlinePicker=vue.defineComponent({props:['value','componentProps'],emits:['change'],setup:(props,{emit})=>()=>vue.h('inline-picker',{value:props.value,options:props.componentProps?.options,onPick:value=>emit('change',value)})})
function loadModelControl() {
  const shell=passthrough('field')
  return createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:key=>key})},
    '@jetlinks-web-core/components/Editable/index.vue':{default:inlinePicker,__esModule:true},
    '../Metadata':{...presentation,EditTableFormItem:shell,TypeSelect:shell,BooleanSelect:vue.defineComponent({props:{value:null,allowUnset:Boolean},setup:props=>()=>vue.h('response-picker',{value:props.value,allowUnset:props.allowUnset})})},
    './model':{modelTypeSummary:()=>[]},
    '../../views/device/data':{EventLevel:[]},
    './useReadonlyMetadata':{useReadonlyMetadata:()=>({readonlyValue:(record,field)=>field==='valueType'?record.valueType.type:record.expands.source})},
  })(path('../components/ThingModelEditor/ModelItemControls.vue')).default
}

test('model toolbar preserves host actions and removes irrelevant controls in empty and readonly states', async t => {
  const load=createComponentLoader({'vue-i18n':{useI18n:()=>({t:key=>key})},'ant-design-vue':{Modal:{info(){}}}})
  const Toolbar=load(path('../components/ThingModelEditor/ThingModelToolbar.vue')).default
  const context=vue.reactive({kind:'properties',readonly:false,canAdd:true})
  const state=vue.reactive({search:'',count:1,total:3,filtering:false,fullscreen:false,empty:false,dirty:false})
  const actions=[],view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Toolbar,{context,state,onAdd:()=>actions.push('add'),onAddGroup:()=>actions.push('group')},{
    'primary-action':()=>vue.h('save-action'),
    'import-options':()=>vue.h('import-option'),
    'more-options':()=>vue.h('host-option'),
  })})
  const Dropdown=vue.defineComponent({setup:(_, {slots})=>()=>vue.h('dropdown',[slots.default?.(),slots.overlay?.()])})
  app.component('a-dropdown',Dropdown)
  for(const [name,tag] of Object.entries({AIcon:'icon','a-button':'button','a-input':'input','a-menu':'menu','a-menu-item':'item'}))app.component(name,passthrough(tag))
  app.mount(view.root);t.after(()=>app.unmount())
  assert.equal(walk(view.root,node=>node.type==='save-action').length,1)
  assert.equal(walk(view.root,node=>node.type==='import-option').length,1)
  assert.equal(walk(view.root,node=>node.type==='host-option').length,1)
  walk(view.root,node=>node.type==='button'&&node.props['aria-label']==='ThingModelEditor.add.properties')[0].props.onClick()
  const group=walk(view.root,node=>node.type==='item'&&node.children.some(child=>child.text==='ThingModelEditor.addGroup'))[0]
  assert.ok(group);group.props.onClick();assert.deepEqual(actions,['add','group'])
  state.empty=true;await flush()
  assert.equal(walk(view.root,node=>node.type==='input'||node.type==='save-action').length,0,'empty guidance should not repeat search or a save action')
  state.dirty=true;await flush();assert.equal(walk(view.root,node=>node.type==='save-action').length,1,'deleting the final definition must still be savable')
  state.empty=false;context.readonly=true;await flush()
  assert.equal(walk(view.root,node=>node.type==='import-option').length,0)
  assert.equal(walk(view.root,node=>node.type==='save-action').length,0)
  assert.equal(walk(view.root,node=>node.type==='button'&&node.props['aria-label']==='ThingModelEditor.add.properties').length,0)
  state.empty=true;await flush();assert.equal(walk(view.root,node=>node.type==='dropdown').length,0,'readonly empty state needs no action toolbar')
})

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
  configure.props.onClick();assert.deepEqual(opened,['details'],'opening configuration should leave the name in its reading state')
  state.item.inputs=[];delete state.item.output;await flush()
  assert.match(text(),/functionNoInputs/);assert.match(text(),/functionNoOutput/)
  state.item.inputs={legacy:true};await flush();assert.match(text(),/functionNoInputs/)
  context.kind='events';state.item.valueType={type:'object',properties:fields};state.item.expands.level='warn';await flush()
  assert.ok(walk(view.root,node=>String(node.props.class).includes('level-warn')).length)
  assert.match(text(),/Field 2/);assert.doesNotMatch(text(),/functionInputs|Field 3/)
  state.item.valueType.properties=[];await flush();assert.match(text(),/eventNoFields/)
})

test('host source configuration stays in the property configuration section and is removed for other kinds', async t => {
  const shell=passthrough('parameters')
  const load=createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:key=>key})},
    './TypeParameters.vue':{default:shell,__esModule:true},
    './ModelDefinition.vue':{default:shell,__esModule:true},
    '../Metadata/components/Object/Item.vue':{default:shell,__esModule:true},
    './useReadonlyMetadata':{useReadonlyMetadata:()=>({readonlyValue:()=>''})},
  })
  const Fields=load(path('../components/ThingModelEditor/ModelItemFields.vue')).default
  const context=vue.reactive({kind:'properties'}),record=vue.reactive({id:'rule',valueType:{type:'double'},expands:{source:'rule',type:['report']}})
  const view=createComponentRenderer(),app=view.renderer.createApp({render:()=>vue.h(Fields,{context,record,index:0,editable:true,editing:{active:true,focus:'details',request:1},register:()=>()=>{}},{'source-settings':()=>vue.h('rule-configuration')})})
  for(const [name,tag] of Object.entries({AIcon:'icon','a-tooltip':'tooltip','a-checkbox-group':'modes'}))app.component(name,passthrough(tag))
  app.mount(view.root);t.after(()=>app.unmount())
  const extension=walk(view.root,node=>node.type==='rule-configuration')[0]
  assert.ok(extension);assert.equal(extension.parent.type,'section')
  context.kind='functions';record.inputs=[];await flush()
  assert.equal(walk(view.root,node=>node.type==='rule-configuration').length,0)
})

test('model type and source icons belong to their values and an unset source is not a help button', async t => {
  const Control=loadModelControl()
  const field=vue.ref('type'),record=vue.reactive({id:'a',name:'A',valueType:{type:'double'},expands:{}}),view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Control,{field:field.value,record,index:0,context:{kind:'properties'},editable:true,editing:{active:false,focus:'details',request:0}})})
  app.component('AIcon',passthrough('icon'));app.mount(view.root);t.after(()=>app.unmount())
  const icon=walk(view.root,node=>node.type==='icon')[0]
  assert.equal(icon.props.type,'NumberOutlined');assert.match(icon.parent.props.class,/model-cell-value/)
  assert.equal(walk(view.root,node=>node.type==='button').length,0)
  field.value='source';await flush()
  assert.equal(walk(view.root,node=>node.type==='icon').length,0)
  assert.ok(walk(view.root,node=>node.text==='ThingModelEditor.sourceUnset').length)
  record.expands.source='device';await flush()
  assert.equal(walk(view.root,node=>node.type==='icon')[0].props.type,'ApiOutlined')
})

test('response modes explain their effect on hover without extra text or guessing missing values', async t => {
  const Control=loadModelControl(),view=createComponentRenderer()
  const record=vue.reactive({id:'call',name:'Call',async:true,expands:{}}),editing=vue.reactive({active:false,focus:'details',request:0})
  const app=view.renderer.createApp({render:()=>vue.h(Control,{field:'source',record,index:0,context:{kind:'functions'},editable:true,editing})})
  app.component('AIcon',passthrough('icon'));app.component('a-tooltip',passthrough('tooltip'));app.mount(view.root);t.after(()=>app.unmount())
  const text=()=>walk(view.root,()=>true).map(node=>node.text).join(' ')
  for(const [value,icon,label,hint] of [[true,'ClockCircleOutlined','responseAsync','async'],[false,'SwapOutlined','responseSync','sync'],...[undefined,null,0,'false'].map(value=>[value,undefined,'responseUnset','unset'])]) {
    record.async=value;await flush()
    assert.equal(walk(view.root,node=>node.type==='icon')[0]?.props.type,icon)
    assert.match(text(),new RegExp(`ThingModelEditor.${label}`))
    assert.ok(walk(view.root,node=>node.type==='tooltip'&&node.props.title===`ThingModelEditor.responseHint.${hint}`).length,'response explanation must be available on hover')
    assert.deepEqual(walk(view.root,node=>node.type==='tooltip')[0].props.trigger,['hover','focus'])
    assert.equal(walk(view.root,node=>node.type==='p').length,0,'hints must not add another row')
    assert.equal(record.async,value,'reading the mode must not manufacture a boolean')
  }
  record.async=false;editing.active=true;await flush()
  const picker=walk(view.root,node=>node.type==='response-picker')[0]
  assert.equal(picker.props.value,false);assert.equal(picker.props.allowUnset,true)
})

test('property sources use the shared inline choice and preserve the source access defaults',async t=>{
  const Control=loadModelControl(),view=createComponentRenderer(),record=vue.reactive({id:'a',name:'A',expands:{source:'device',type:['report']}})
  const app=view.renderer.createApp({render:()=>vue.h(Control,{field:'source',record,index:0,context:{kind:'properties'},editable:true,editing:{active:true,focus:'details',request:0}})})
  app.component('AIcon',passthrough('icon'));app.component('a-tooltip',passthrough('tooltip'));app.mount(view.root);t.after(()=>app.unmount())
  const picker=walk(view.root,node=>node.type==='inline-picker')[0]
  assert.equal(picker.props.value,'device');assert.equal(picker.props.options[0].icon,'ApiOutlined')
  picker.props.onPick('manual');await flush();assert.equal(record.expands.source,'manual');assert.deepEqual(record.expands.type,['write'])
})

test('new floating point types use two decimal places and restoring a type preserves explicit zero and legacy unset precision', async t => {
  const Select=vue.defineComponent({props:['value','options'],emits:['change'],setup:(props,{emit})=>()=>vue.h('type-picker',{value:props.value,onPick:value=>emit('change',value)})})
  const load=createComponentLoader({
    '@jetlinks-web-core/components/DocumentHelp':{default:passthrough('help'),__esModule:true},
    '@jetlinks-web-core/components/Editable/index.vue':{default:inlinePicker,__esModule:true},
    '@jetlinks-web-core/components/SelectOption/index.vue':{default:passthrough('option'),__esModule:true},
    'ant-design-vue/lib/select':{selectProps:()=>({})},
    './data':{default:[{value:'double',label:'Double'},{value:'float',label:'Float'}],__esModule:true},
    '../../presentation':presentation,
    '../../context':{useTableWrapper:()=>vue.ref(null)},
    '../utils':{BooleanValueMap:()=>({})},
  })
  const Type=load(path('../components/Metadata/components/Type/index.vue')).default
  const value=vue.ref({type:undefined}),inline=vue.ref(false),drafts=new Map(),view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Type,{value:value.value,inline:inline.value,drafts,'onUpdate:value':next=>value.value=next})})
  app.component('a-select',Select);app.config.globalProperties.$t=key=>key;app.mount(view.root);t.after(()=>app.unmount())
  const choose=async type=>{walk(view.root,node=>node.type===(inline.value?'inline-picker':'type-picker'))[0].props.onPick(type);await flush()}
  await choose('double');assert.equal(value.value.scale,2)
  value.value.scale=0;await choose('float');assert.equal(value.value.scale,2)
  await choose('double');assert.equal(value.value.scale,0)
  delete value.value.scale;await choose('float');await choose('double');assert.equal(value.value.scale,undefined)
  inline.value=true;await flush();await choose('float');await choose('double');assert.equal(value.value.scale,undefined)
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
    '@jetlinks-web-core/components/Editable/index.vue':{default:inlinePicker,__esModule:true},
    '../../context':{useTableWrapper:()=>undefined},
  })
  const BooleanSelect=load(path('../components/Metadata/components/BooleanSelect/index.vue')).default
  const value=vue.ref(),inline=vue.ref(false),allowUnset=vue.ref(true),trueValue=vue.ref(true),falseValue=vue.ref(false),view=createComponentRenderer(),updates=[]
  const app=view.renderer.createApp({render:()=>vue.h(BooleanSelect,{value:value.value,inline:inline.value,allowUnset:allowUnset.value,trueValue:trueValue.value,falseValue:falseValue.value,'onUpdate:value':next=>{value.value=next;updates.push(next)}})})
  app.component('a-select',Select);app.mount(view.root);t.after(()=>app.unmount())
  const picker=()=>walk(view.root,node=>node.type==='boolean-picker')[0]
  assert.equal(picker().props.value,undefined);assert.deepEqual(updates,[])
  picker().props.onPick('false');await flush();assert.equal(value.value,false);assert.equal(picker().props.value,'false')
  picker().props.onPick(undefined);await flush();assert.equal(value.value,undefined);assert.equal(picker().props.value,undefined)
  value.value='';allowUnset.value=false;await flush();assert.equal(picker().props.value,'true')
  value.value=0;allowUnset.value=true;await flush();assert.equal(picker().props.value,undefined,'unknown values must not masquerade as a configured boolean')
  trueValue.value=1;falseValue.value=0;await flush();assert.equal(picker().props.value,0,'configured zero must remain a real choice')
  inline.value=true;await flush();const choice=walk(view.root,node=>node.type==='inline-picker')[0];assert.equal(choice.props.value,0)
  choice.props.onPick(1);await flush();assert.equal(value.value,1)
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

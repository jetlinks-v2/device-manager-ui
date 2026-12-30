import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { createComponentLoader as baseLoader, createComponentRenderer, walk, flush, passthrough } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

function createComponentLoader(stubs={},...args){
  stubs['@jetlinks-web-core/locales'] ||= { default: { global: { t: key => key, locale: vue.ref('zh') } }, __esModule: true }
  const base=stubs['../Metadata']
  if(base){
    for(const [name,path]of Object.entries({TypeSelect:'../components/Type/index.vue',BooleanSelect:'../components/BooleanSelect/index.vue',EditTableFormItem:'../TableFormItem.vue'}))if(base[name])stubs[path]={default:base[name],__esModule:true}
    stubs['../presentation']=base
  }
  for(const [key,value]of Object.entries(stubs))if(key.startsWith('../Metadata/'))stubs[key.replace('../Metadata/','../')]=value
  return baseLoader(stubs,...args)
}
const policy=t=>({eventLevelOptions:[{value:'ordinary',label:t('device.data.751276-19')},{value:'warn',label:t('device.data.751276-20')},{value:'urgent',label:t('device.data.751276-21')}],sourceOptions:[{value:'device',label:t('device.data.751276-13')},{value:'manual',label:t('device.data.751276-14')}],showAccessModes:true,onSourceChange:(item,source)=>item.expands.type=source==='manual'?['write']:['report']})

const path = value => fileURLToPath(new URL(value, import.meta.url))

test('model groups reuse native collapse, keep body drafts and separate title/actions from toggling',async t=>{
  const Name=vue.defineComponent({props:['value','disabled'],emits:['change'],setup:(props,{emit})=>()=>vue.h('group-name',{value:props.value,disabled:props.disabled,onRename:value=>emit('change',value)})})
  const Group=createComponentLoader({'vue-i18n':{useI18n:()=>({t:key=>key})},'@jetlinks-web-core/components/I18n':{I18nTextEditable:Name}})(path('../../../jetlinks-web-core/src/components/Metadata/SectionEditor/ThingModelGroup.vue')).default
  const group=vue.reactive({id:'cpu',name:'CPU',messages:{},implicit:false,inherited:false,items:[{id:'usage'}]}),context=vue.reactive({kind:'properties',readonly:false,canAdd:true}),state=vue.reactive({grouped:true,expanded:false,filtering:false,sortable:true,editable:true}),events=[]
  const view=createComponentRenderer(),app=view.renderer.createApp({render:()=>vue.h(Group,{group,context,state,onToggle:()=>events.push('toggle'),onRename:(...args)=>events.push(args),onAdd:()=>events.push('add')},{default:()=>vue.h('group-body')})})
  app.component('a-collapse',vue.defineComponent({props:['activeKey','collapsible'],emits:['change'],setup:(props,{slots,emit})=>()=>vue.h('collapse',{...props,onChange:value=>emit('change',value)},slots.default?.())}))
  app.component('a-collapse-panel',vue.defineComponent({props:{forceRender:Boolean},setup:(props, {slots})=>()=>vue.h('panel',{...props},[slots.header?.(),slots.extra?.(),slots.default?.()])}))
  app.component('a-button',passthrough('button'));app.component('AIcon',passthrough('icon'))
  app.mount(view.root);t.after(()=>app.unmount());await flush()
  const collapse=()=>walk(view.root,node=>node.type==='collapse')[0]
  assert.deepEqual(collapse().props.activeKey,[]);assert.equal(collapse().props.collapsible,'icon')
  assert.equal(walk(view.root,node=>node.type==='panel')[0].props.forceRender,true,'collapsed groups keep their body mounted')
  const body=walk(view.root,node=>node.type==='group-body')[0]
  const messages={groupName:{en:'CPU'}}
  walk(view.root,node=>node.type==='group-name')[0].props.onRename({value:'Processor',i18nMessages:messages});await flush()
  assert.deepEqual(events,[['Processor',messages]])
  walk(view.root,node=>node.type==='button'&&node.props['aria-label']==='ThingModelEditor.add.properties')[0].props.onClick();assert.equal(events.at(-1),'add')
  collapse().props.onChange(['cpu']);assert.equal(events.at(-1),'toggle')
  state.expanded=true;await flush();assert.deepEqual(collapse().props.activeKey,['cpu']);assert.equal(walk(view.root,node=>node.type==='group-body')[0],body)
  state.expanded=false;state.filtering=true;await flush();assert.deepEqual(collapse().props.activeKey,['cpu'],'search reveals matching groups independently of saved expansion')
  group.inherited=true;await flush();assert.equal(walk(view.root,node=>node.type==='group-name')[0].props.disabled,true)
  assert.equal(walk(view.root,node=>node.type==='button'&&node.props['aria-label']==='ThingModelEditor.dragGroup')[0].props.disabled,true)
  assert.equal(walk(view.root,node=>node.type==='button'&&node.props['aria-label']==='ThingModelEditor.removeGroup').length,0)
  context.readonly=true;state.sortable=false;await flush();assert.equal(walk(view.root,node=>node.type==='button').length,0)
  state.grouped=false;await flush();assert.equal(walk(view.root,node=>node.type==='collapse').length,0);assert.equal(walk(view.root,node=>node.type==='group-body').length,1)
})

test('empty fields use a contextual name and do not present a help icon as a data type',async t=>{
  const record=vue.reactive({name:'',id:'',valueType:{},expands:{}})
  const stubs={'vue-i18n':{useI18n:()=>({t:key=>key,locale:vue.ref('zh')})},'@jetlinks-web-core/components/I18n':{i18nText:value=>value}},load=createComponentLoader(stubs)
  stubs['./FieldIdentity.vue']=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/FieldIdentity.vue'))
  const Summary=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/FieldSummary.vue')).default,view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Summary,{record,kind:'functions',fallbackName:'参数2'})})
  app.component('AIcon',passthrough('icon'));app.mount(view.root);t.after(()=>app.unmount())
  const text=()=>walk(view.root,()=>true).map(node=>node.text).join(' ')
  assert.match(text(),/参数2/)
  assert.equal(walk(view.root,node=>node.type==='icon'&&node.props.type==='QuestionCircleOutlined').length,0)
  record.name='通道';await flush();assert.match(text(),/通道/);assert.doesNotMatch(text(),/参数2/)
})
const presentation = createComponentLoader()(path('../../../jetlinks-web-core/src/components/Metadata/presentation.ts'))
const inlinePicker=vue.defineComponent({props:['value','componentProps'],emits:['change'],setup:(props,{emit})=>()=>vue.h('inline-picker',{value:props.value,options:props.componentProps?.options,allowClear:props.componentProps?.allowClear,placeholder:props.componentProps?.placeholder,onPick:value=>emit('change',value)})})
const eventData=createComponentLoader({'@jetlinks-web-core/utils/utils':{isNoCommunity:false},'@jetlinks-web-core/locales':{default:{global:{t:key=>key}},__esModule:true}})(path('../views/device/data.ts'))
function loadModelControl(translate=key=>key) {
  const shell=passthrough('field')
  const Control=createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:translate})},
    '@jetlinks-web-core/components/Editable/index.vue':{default:inlinePicker,__esModule:true},
    '../Metadata':{...presentation,EditTableFormItem:shell,TypeSelect:shell,BooleanSelect:vue.defineComponent({props:{value:null,allowUnset:Boolean},setup:props=>()=>vue.h('response-picker',{value:props.value,allowUnset:props.allowUnset})})},
    './model':{modelTypeSummary:()=>[]},
    '../../views/device/data':eventData,
    './useReadonlyMetadata':{useReadonlyMetadata:()=>({readonlyValue:(record,field)=>field==='valueType'?record.valueType.type:record.expands.source})},
  })(path('../../../jetlinks-web-core/src/components/Metadata/SectionEditor/ModelItemControls.vue')).default
  return vue.defineComponent({inheritAttrs:false,setup:(_,{attrs})=>()=>vue.h(Control,{...attrs,context:{...policy(translate),...attrs.context}})})
}

test('model toolbar preserves host actions and removes irrelevant controls in empty and readonly states', async t => {
  const load=createComponentLoader({'vue-i18n':{useI18n:()=>({t:key=>key})},'ant-design-vue':{Modal:{info(){}}}})
  const Toolbar=load(path('../../../jetlinks-web-core/src/components/Metadata/SectionEditor/ThingModelToolbar.vue')).default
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
  const Surface=vue.defineComponent({props:['open','options'],setup:(props,{slots})=>()=>vue.h('surface',{open:props.open,options:props.options},props.open?slots.default?.():slots.display?.())})
  const load=createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:key=>key,locale:vue.ref('zh')})},
    '@jetlinks-web-core/components/Editable/InputEditable.vue':{default:shell,__esModule:true},
    '@jetlinks-web-core/components/InlineEditSurface':{default:Surface,useEditorDismiss(){},__esModule:true},
    '@jetlinks-web-core/components/I18n':{I18nTextEditable:shell,I18nTextField:shell,i18nText:value=>value},
    './useReadonlyMetadata':{useReadonlyMetadata:()=>({readonlyValue:(record,field)=>record[field]?.type || ''})},
    './FunctionSignature.vue':{default:vue.defineComponent({props:['record','editing','editable'],setup:props=>()=>vue.h('function-signature',{record:props.record,editing:props.editing})}),__esModule:true},
    '../Metadata':{TypeSelect:shell,getMetadataTypeLabel:presentation.getMetadataTypeLabel,getMetadataTypeIcon:presentation.getMetadataTypeIcon},
  })
  const Card=load(path('../../../jetlinks-web-core/src/components/Metadata/SectionEditor/ThingModelRow.vue')).default
  const fields=Array.from({length:5},(_,index)=>({id:`f${index}`,name:`Field ${index}`,expands:{}}))
  const context=vue.reactive({kind:'functions',target:'product',readonly:false,canAdd:true,...policy(key=>key),isInherited:item=>context.target==='device'&&!!item.expands.isProduct,inheritedLabel:'ThingModelEditor.inherited',inheritedHint:'ThingModelEditor.inheritedHint'})
  const state=vue.reactive({key:'one',item:{id:'call',name:'Call',inputs:fields,output:{type:'boolean'},expands:{}},active:false,visited:false,editable:true,sortable:false,filtering:false,error:'',focus:'name',request:0,dirty:false,existing:true})
  const opened=[],closed=[],moved=[],view=createComponentRenderer(),app=view.renderer.createApp({render:()=>vue.h(Card,{context,state,onOpen:value=>opened.push(value),onClose:()=>closed.push(true),onMove:event=>moved.push(event)},{type:()=>vue.h('summary','5 fields'),source:()=>vue.h('summary','async'),'extension-settings':()=>vue.h('extension-settings')})})
  for(const [name,tag] of Object.entries({AIcon:'icon','a-tooltip':'tooltip','a-button':'button','a-dropdown':'dropdown','a-menu':'menu','a-menu-item':'item','a-tag':'tag'}))app.component(name,passthrough(tag))
  app.mount(view.root);t.after(()=>app.unmount())
  const text=()=>walk(view.root,()=>true).map(node=>node.text).join(' ')
  const surface=()=>walk(view.root,node=>node.type==='surface'&&node.props.options)[0]
  assert.equal(surface().props.options.placement,'cover','editing uses the common card cover surface')
  assert.equal(walk(view.root,node=>node.type==='function-signature')[0].props.record.inputs.length,5)
  assert.equal(walk(view.root,node=>node.type==='function-signature')[0].props.record.output.type,'boolean')
  assert.doesNotMatch(text(),/\/\//)
  const signature=walk(view.root,node=>node.type==='function-signature')[0]
  assert.ok(signature.parent===walk(view.root,node=>node.type==='summary'&&node.text==='async')[0].parent.parent,'return mode belongs beside the function signature inside the shared popover host')
  state.sortable=true;await flush()
  const drag=walk(view.root,node=>node.type==='button'&&node.props['aria-label']==='ThingModelEditor.drag')[0]
  assert.match(drag.parent.props.class,/model-actions/)
  const key={key:'ArrowDown'};drag.props.onKeydown(key);assert.deepEqual(moved,[key])
  state.filtering=true;await flush();drag.props.onKeydown(key);assert.equal(moved.length,1,'filtering still blocks ordering')
  state.filtering=false;await flush()
  const configure=walk(view.root,node=>node.type==='button'&&node.props['aria-label']==='ThingModelEditor.configure')[0]
  configure.props.onClick();assert.deepEqual(opened,['details'],'opening configuration should not focus a particular field')
  state.active=true;state.visited=true;state.focus='output';await flush()
  assert.equal(walk(view.root,node=>node.type==='extension-settings').length,0,'fragment editing does not mount full-card extensions')
  state.focus='details';await flush()
  assert.equal(walk(view.root,node=>node.type==='extension-settings').length,1,'full-card configuration mounts extensions once')
  for(const focus of ['source','input:0','output']){
    state.focus=focus;await flush()
    assert.ok(walk(view.root,node=>node.props.open===true).length,'field selection must keep an expanded card open')
    assert.equal(walk(view.root,node=>node.type==='extension-settings').length,1)
  }
  const description=walk(view.root,node=>node.props.field==='description')[0]
  assert.ok(description,'the card exposes its shared description editor at the bottom')
  assert.match(description.parent.props.class,/model-description-editor/)
  assert.equal(walk(view.root,node=>node.type==='button'&&node.children.some(child=>child.text==='ThingModelEditor.addDescription')).length,0,'description entry is not a footer action')
  state.active=false;await flush()
  state.item.inputs=[];delete state.item.output;await flush()
  assert.equal(walk(view.root,node=>node.type==='function-signature')[0].props.record.inputs.length,0)
  assert.equal(walk(view.root,node=>node.type==='function-signature')[0].props.record.output,undefined)
  state.item.inputs={legacy:true};await flush();assert.deepEqual(walk(view.root,node=>node.type==='function-signature')[0].props.record.inputs,{legacy:true})
  context.kind='events';state.item.valueType={type:'object',properties:fields};state.item.expands.level='warn';await flush()
  assert.ok(walk(view.root,node=>String(node.props.class).includes('level-warn')).length)
  assert.match(text(),/Field 2/);assert.doesNotMatch(text(),/functionInputs|Field 3/)
  state.item.valueType.properties=[];await flush();assert.match(text(),/eventNoFields/)
  context.kind='properties';state.active=false;state.item.valueType={type:'double',unit:'celsius',scale:0};context.unitOptions=[{value:'celsius',label:'摄氏度',symbol:'°C'}];await flush()
  const unit=walk(view.root,node=>String(node.props.class).includes('model-unit'))[0]
  assert.equal(unit.text,'°C');assert.match(unit.parent.props.class,/model-name-primary/)
  state.active=true;await flush();assert.equal(walk(view.root,node=>String(node.props.class).includes('model-unit')).length,1,'editing retains one unit beside the title')
  delete state.item.valueType.unit;await flush();assert.equal(walk(view.root,node=>String(node.props.class).includes('model-unit')).length,0,'unconfigured units do not leave a placeholder')
  for(const kind of ['properties','functions','events','tags']){
    context.kind=kind;context.target='device';state.item.expands.isProduct=true;state.active=true;state.focus='details';state.visited=true;state.editable=false;state.sortable=false;await flush()
    assert.equal(walk(view.root,node=>node.type==='tag').length,1,`${kind} has one inheritance label`)
    assert.equal(surface().props.options.placement,'cover',`${kind} viewing uses the same card surface as editing`)
    assert.ok(walk(view.root,node=>node.type==='p'&&node.text==='ThingModelEditor.inheritedHint').length)
    assert.equal(walk(view.root,node=>node.props.field==='description').length,0,'readonly descriptions have no editing instance')
  }
  state.active=false;await flush()
  const reading=walk(view.root,node=>String(node.props.class).includes('is-viewable'))[0]
  assert.equal(walk(reading,node=>node.type==='button'&&String(node.props.class).includes('model-view-value')).length,2,'readonly title and identifier are keyboard accessible view entries')
  const count=opened.length;reading.props.onClick();assert.equal(opened.length,count+1);assert.equal(opened.at(-1),'details')
  state.active=true;await flush()
  const viewing=walk(view.root,node=>String(node.props.class).includes('is-viewable'))[0]
  const triggers=walk(viewing,node=>node.type==='button'&&String(node.props.class).includes('model-view-value'))
  assert.equal(triggers.length,2);assert.ok(triggers.every(node=>node.props['aria-expanded']===true),'the floating title and identifier remain toggle buttons')
  viewing.props.onClick();assert.equal(closed.length,1);assert.equal(opened.length,count+1,'a repeated click closes without reopening')
  state.active=false;await flush();walk(view.root,node=>String(node.props.class).includes('is-viewable'))[0].props.onClick();assert.equal(opened.length,count+2,'the same entry can open again after closing')
})

test('host source configuration stays in the property configuration section and is removed for other kinds', async t => {
  const shell=passthrough('parameters')
  const load=createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:key=>key,locale:vue.ref('zh')})},
    '../Metadata/components/Type/Parameters.vue':{default:shell,__esModule:true},
    '../Metadata':{TypeSelect:shell,getMetadataTypeIcon:presentation.getMetadataTypeIcon,getMetadataTypeLabel:presentation.getMetadataTypeLabel},
    './ModelDefinition.vue':{default:shell,__esModule:true},
    '../Metadata/components/Object/InlineFields.vue':{default:shell,__esModule:true},
    './useReadonlyMetadata':{useReadonlyMetadata:()=>({readonlyValue:()=>''})},
  })
  const Fields=load(path('../../../jetlinks-web-core/src/components/Metadata/SectionEditor/ModelItemFields.vue')).default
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

test('event severity follows the active language and distinguishes missing and unknown legacy values without rewriting them',async t=>{
  const language=vue.ref('zh'),translate=key=>`${language.value}:${key}`
  const data=createComponentLoader({'@jetlinks-web-core/utils/utils':{isNoCommunity:false},'@jetlinks-web-core/locales':{default:{global:{t:translate}},__esModule:true}})(path('../views/device/data.ts'))
  const Control=loadModelControl(translate),view=createComponentRenderer(),record=vue.reactive({id:'event',name:'Event',expands:{}})
  const app=view.renderer.createApp({render:()=>vue.h(Control,{field:'source',record,index:0,context:{kind:'events'},editable:true,editing:{active:true,focus:'details',request:0}})})
  app.component('AIcon',passthrough('icon'));app.component('a-tooltip',passthrough('tooltip'));app.mount(view.root);t.after(()=>app.unmount())
  const {useReadonlyMetadata}=createComponentLoader({'vue-i18n':{useI18n:()=>({t:translate})},'../Metadata/components/Type/data':{getTypeMap:()=>({}),getTypeLabel:value=>value},'../../views/device/data':data})(path('../../../jetlinks-web-core/src/components/Metadata/SectionEditor/useReadonlyMetadata.ts'))
  const {readonlyValue}=useReadonlyMetadata(()=> 'events',()=>policy(translate))
  for(const locale of ['zh','en','ja']){
    language.value=locale;await flush()
    const picker=walk(view.root,node=>node.type==='inline-picker')[0]
    assert.equal(picker.props.placeholder,`${locale}:ThingModelEditor.eventLevelUnset`)
    assert.deepEqual(picker.props.options.map(({value,icon})=>[value,icon]),[['ordinary','BellOutlined'],['warn','WarningOutlined'],['urgent','AlertOutlined']])
    assert.equal(picker.props.options[1].label,`${locale}:device.data.751276-20`)
    assert.equal(data.EventLevel[1].label,`${locale}:device.data.751276-20`,'existing array consumers must also see current translations')
    assert.equal(data.getEventLevelMap().warn,`${locale}:device.data.751276-20`)
    assert.equal(readonlyValue(record,'expands'),`${locale}:ThingModelEditor.eventLevelUnset`)
    for(const level of ['ordinary','warn','urgent'])assert.equal(readonlyValue({expands:{level}},'expands'),picker.props.options.find(option=>option.value===level).label)
    assert.equal(readonlyValue({expands:{level:'legacy-critical'}},'expands'),'legacy-critical')
    assert.deepEqual(record.expands,{},'reading and opening options must not apply a severity')
  }
})

test('new floating point types use two decimal places and restoring a type preserves explicit zero and legacy unset precision', async t => {
  const Select=vue.defineComponent({props:['value','options','allowClear'],emits:['change'],setup:(props,{emit})=>()=>vue.h('type-picker',{value:props.value,allowClear:props.allowClear,onPick:value=>emit('change',value)})})
  const load=createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:key=>key})},
    '@jetlinks-web-core/components/DocumentHelp':{default:passthrough('help'),__esModule:true},
    '@jetlinks-web-core/components/Editable/index.vue':{default:inlinePicker,__esModule:true},
    '@jetlinks-web-core/components/SelectOption/index.vue':{default:passthrough('option'),__esModule:true},
    'ant-design-vue/lib/select':{selectProps:()=>({allowClear:{type:Boolean,default:undefined}})},
    './data':{default:[{value:'double',label:'Double'},{value:'float',label:'Float'}],getTypeMap:()=>({}),getTypeLabel:value=>value,__esModule:true},
    '../../presentation':presentation,
    '../../context':{useTableWrapper:()=>vue.ref(null)},
    '../utils':{BooleanValueMap:()=>({})},
  })
  const Type=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Type/index.vue')).default
  const value=vue.ref({type:undefined}),inline=vue.ref(false),allowClear=vue.ref(),drafts=new Map(),view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Type,{value:value.value,inline:inline.value,allowClear:allowClear.value,drafts,'onUpdate:value':next=>value.value=next})})
  app.component('a-select',Select);app.config.globalProperties.$t=key=>key;app.mount(view.root);t.after(()=>app.unmount())
  const choose=async type=>{walk(view.root,node=>node.type===(inline.value?'inline-picker':'type-picker'))[0].props.onPick(type);await flush()}
  assert.equal(walk(view.root,node=>node.type==='type-picker')[0].props.allowClear,true,'legacy consumers retain their existing clear action')
  allowClear.value=false;await flush();assert.equal(walk(view.root,node=>node.type==='type-picker')[0].props.allowClear,false)
  await choose('double');assert.equal(value.value.scale,2)
  value.value.scale=0;await choose('float');assert.equal(value.value.scale,2)
  await choose('double');assert.equal(value.value.scale,0)
  delete value.value.scale;await choose('float');await choose('double');assert.equal(value.value.scale,undefined)
  inline.value=true;await flush();await choose('float');await choose('double');assert.equal(value.value.scale,undefined)
  assert.equal(walk(view.root,node=>node.type==='inline-picker')[0].props.allowClear,false,'required inline type choices honor allowClear=false')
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
  assert.equal(presentation.getMetadataTypeLabel(undefined,key=>key),'ThingModelEditor.typeUnset')
  assert.equal(presentation.getMetadataTypeLabel('',key=>key),'ThingModelEditor.typeUnset')
})

test('readonly definitions explain missing values and retain translated nested descriptions without writing defaults',async t=>{
  const locale=vue.ref('ja'),value=vue.ref({type:'object',properties:[{id:'temperature',name:'Temperature',description:'Target temperature',valueType:{type:'double',scale:0},expands:{semanticId:'urn:example:temperature',i18nMessages:{description:{ja:'設定する温度'}}}}]})
  const original=structuredClone(vue.toRaw(value.value))
  const stubs={
    'vue-i18n':{useI18n:()=>({t:key=>key,locale})},
    '@jetlinks-web-core/components/I18n':{i18nText:(fallback,messages,language)=>messages?.[language]||fallback||''},
    '../Metadata/components/Type/data':{getTypeMap:()=>({double:'Double'}),getTypeLabel:value=>value==='double'?'Double':value},
    './model':{modelTypeSummary:()=>[]},
    'vue-draggable-plus':{VueDraggable:passthrough('tree-list')},
  },load=createComponentLoader(stubs)
  stubs['./FieldIdentity.vue']=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/FieldIdentity.vue'))
  stubs['./FieldSummary.vue']=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/FieldSummary.vue'))
  stubs['./FieldDescription.vue']=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/FieldDescription.vue'))
  stubs['../components/Object/FieldTree.vue']=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/FieldTree.vue'))
  const Definition=load(path('../../../jetlinks-web-core/src/components/Metadata/SectionEditor/ModelDefinition.vue')).default,view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Definition,{value:value.value})});app.component('AIcon',passthrough('icon'));app.mount(view.root);t.after(()=>app.unmount())
  const text=()=>walk(view.root,()=>true).map(node=>node.text).join(' ')
  assert.match(text(),/設定する温度/);assert.doesNotMatch(text(),/Target temperature/)
  locale.value='en';await flush();assert.match(text(),/Target temperature/)
  assert.equal(walk(view.root,node=>['input','select','textarea','button'].includes(node.type)).length,0)
  assert.deepEqual(value.value,original)
  let branch={type:'object',properties:[{id:'deep',name:'Deep field',valueType:{type:'double',scale:0}}]}
  for(let level=0;level<6;level++)branch={type:'object',properties:[{id:`branch${level}`,name:`Branch ${level}`,valueType:branch}]}
  value.value=branch;await flush()
  for(let level=0;level<6;level++){
    const toggle=walk(view.root,node=>node.type==='button'&&node.props['aria-expanded']===false)[0]
    assert.ok(toggle);toggle.props.onClick();await flush()
  }
  assert.match(text(),/Deep field/)
  assert.equal(walk(view.root,node=>['input','select','textarea'].includes(node.type)||node.props.class?.includes('metadata-tree-drag')).length,0)
  value.value={};await flush();assert.match(text(),/ThingModelEditor.typeUnset/)
  const {useReadonlyMetadata}=createComponentLoader({'vue-i18n':{useI18n:()=>({t:key=>key})},'../Metadata/components/Type/data':{getTypeMap:()=>({}),getTypeLabel:value=>value},'../../views/device/data':eventData})(path('../../../jetlinks-web-core/src/components/Metadata/SectionEditor/useReadonlyMetadata.ts'))
  const {readonlyValue}=useReadonlyMetadata(()=> 'functions')
  assert.equal(readonlyValue({inputs:[]},'inputs'),'ThingModelEditor.functionNoInputs')
  assert.equal(readonlyValue({inputs:{legacy:true}},'inputs'),'ThingModelEditor.functionNoInputs')
  assert.equal(readonlyValue({},'valueType'),'ThingModelEditor.typeUnset')
  for(const async of [undefined,null,0,'false'])assert.equal(readonlyValue({async},'async'),'ThingModelEditor.responseUnset')
  assert.equal(readonlyValue({async:false},'async'),'ThingModelEditor.responseSync')
})

test('optional type choice explicitly offers no return value and restores the prior zero/false mapping',async t=>{
  const load=createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:key=>key})},
    '@jetlinks-web-core/components/DocumentHelp':{default:passthrough('help'),__esModule:true},
    '@jetlinks-web-core/components/Editable/index.vue':{default:inlinePicker,__esModule:true},
    '@jetlinks-web-core/components/SelectOption/index.vue':{default:passthrough('option'),__esModule:true},
    'ant-design-vue/lib/select':{selectProps:()=>({})},
    './data':{default:[{value:'boolean',label:'Boolean'},{value:'double',label:'Double'}],getTypeMap:()=>({}),getTypeLabel:value=>value,__esModule:true},
    '../../presentation':presentation,
    '../../context':{useTableWrapper:()=>vue.ref(null)},
    '../utils':{BooleanValueMap:()=>({trueText:'On',trueValue:1,falseText:'Off',falseValue:0})},
  })
  const Type=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Type/index.vue')).default
  const original={type:'boolean',trueText:'On',trueValue:false,falseText:'Off',falseValue:0,expands:{custom:false}}
  const value=vue.ref(structuredClone(original)),view=createComponentRenderer(),drafts=new Map()
  const app=view.renderer.createApp({render:()=>vue.h(Type,{inline:true,emptyLabel:'No return value',value:value.value,drafts,'onUpdate:value':next=>value.value=next})})
  app.config.globalProperties.$t=key=>key;app.mount(view.root);t.after(()=>app.unmount())
  const picker=()=>walk(view.root,node=>node.type==='inline-picker')[0]
  assert.equal(picker().props.options[0].value,'');assert.equal(picker().props.options[0].displayLabel,'No return value')
  picker().props.onPick('');await flush()
  assert.equal(value.value.type,undefined,'the UI empty option must not become a model type')
  assert.equal(picker().props.value,'')
  picker().props.onPick('boolean');await flush()
  assert.deepEqual(vue.toRaw(value.value),original)
})

test('boolean selectors can explicitly show an unset response mode while preserving legacy defaults and false/zero values', async t => {
  const Select=vue.defineComponent({props:['value'],emits:['update:value','change'],setup:(props,{emit})=>()=>vue.h('boolean-picker',{value:props.value,onPick:value=>{emit('update:value',value);emit('change',value)}})})
  const load=createComponentLoader({
    'ant-design-vue/lib/select':{selectProps:()=>({})},
    '@jetlinks-web-core/locales':{global:{t:key=>key}},
    '@jetlinks-web-core/components/Editable/index.vue':{default:inlinePicker,__esModule:true},
    '../../context':{useTableWrapper:()=>undefined},
  })
  const BooleanSelect=load(path('../../../jetlinks-web-core/src/components/Metadata/components/BooleanSelect/index.vue')).default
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
    '@jetlinks-web-core/components/Editable/index.vue':{default:vue.defineComponent({props:['value','componentProps'],emits:['change'],setup:(props,{emit})=>()=>vue.h(Select,{...props.componentProps,value:props.value,onChange:value=>emit('change',value)})}),__esModule:true},
    '../../context':{useTableWrapper:()=>undefined,useGetUnit:()=>vue.ref([{value:'percent',label:'%'}])},
  })
  const Unit = load(path('../../../jetlinks-web-core/src/components/Metadata/components/UnitSelect/index.vue')).default
  const value = vue.ref(0), inline = vue.ref(true), view = createComponentRenderer()
  const app = view.renderer.createApp({render:()=>vue.h(Unit,{value:value.value,inline:inline.value,'onUpdate:value':next=>value.value=next})})
  app.config.globalProperties.$t = key=>key
  app.mount(view.root);t.after(()=>app.unmount())
  const picker = ()=>walk(view.root,node=>node.type==='unit-picker')[0]
  assert.equal(picker().props.value,0)
  assert.equal(picker().props.bordered,undefined,'inline mode delegates its appearance to the public editor')
  const chosen = 'custom/s'
  picker().props.onPick(chosen);await flush()
  assert.equal(value.value,'custom/s')
  assert.equal(picker().props.value,'custom/s')
  picker().props.onPick(undefined);await flush()
  assert.equal(value.value,undefined)
  assert.equal(picker().props.value,undefined)
  assert.equal(changes,2)
  inline.value=false;await flush()
  assert.equal(picker().props.bordered,true)
})

test('readonly scalar properties omit duplicate definition and readwrite blocks while structured enum properties keep details', async t => {
  const shell=passthrough('definition')
  const load=createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:key=>key,locale:vue.ref('zh')})},
    '../Metadata/components/Type/Parameters.vue':{default:passthrough('parameters'),__esModule:true},
    '../Metadata':{TypeSelect:passthrough('type-select'),getMetadataTypeIcon:presentation.getMetadataTypeIcon,getMetadataTypeLabel:presentation.getMetadataTypeLabel},
    './ModelDefinition.vue':{default:shell,__esModule:true},
    '../Metadata/components/Object/InlineFields.vue':{default:passthrough('inline-fields'),__esModule:true},
    './useReadonlyMetadata':{useReadonlyMetadata:()=>({readonlyValue:()=>'device'})},
  })
  const Fields=load(path('../../../jetlinks-web-core/src/components/Metadata/SectionEditor/ModelItemFields.vue')).default
  const context=vue.reactive({kind:'properties',showAccessModes:true})
  const record=vue.reactive({id:'cpu',valueType:{type:'double',scale:2},expands:{isProduct:true,source:'device',type:['report']}})
  const view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Fields,{context,record,index:0,editable:false,editing:{active:true,focus:'details',request:1},register:()=>()=>{}})})
  for(const [name,tag] of Object.entries({AIcon:'icon','a-tooltip':'tooltip','a-checkbox-group':'modes'}))app.component(name,passthrough(tag))
  app.mount(view.root);t.after(()=>app.unmount())
  assert.equal(walk(view.root,node=>node.type==='definition').length,0,'readonly scalar property must not repeat its type definition')
  assert.equal(walk(view.root,node=>node.text==='ThingModelEditor.readwrite').length,0,'readonly property must not repeat read/write summary')
  record.valueType={type:'enum',elements:[{text:'Idle',value:'0'}]}
  await flush()
  assert.equal(walk(view.root,node=>node.type==='definition').length,1,'readonly enum property keeps structured choices')
  assert.equal(walk(view.root,node=>node.type==='definition')[0].props['details-only'],true)
})

test('expanded readonly property controls prefer real parameter summary over synthetic example', async t => {
  const shell=passthrough('field')
  const Control=createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:key=>key})},
    '@jetlinks-web-core/components/Editable/index.vue':{default:inlinePicker,__esModule:true},
    '../Metadata':{...presentation,EditTableFormItem:shell,TypeSelect:shell,BooleanSelect:shell},
    './model':{modelTypeSummary:(_v,_t,units,includeUnit)=>[...(includeUnit&&units?.length?[units[0].label]:[]),'scale:2']},
    './useReadonlyMetadata':{useReadonlyMetadata:()=>({readonlyValue:(record,field)=>field==='valueType'?record.valueType.type:record.expands.source})},
  })(path('../../../jetlinks-web-core/src/components/Metadata/SectionEditor/ModelItemControls.vue')).default
  const record=vue.reactive({id:'cpu',name:'CPU',valueType:{type:'double',scale:2,unit:'percent'},expands:{source:'device',type:['report']}})
  const editing=vue.reactive({active:false,focus:'details',request:0})
  const view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Control,{field:'type',record,index:0,context:{kind:'properties',unitOptions:[{value:'percent',label:'百分比(%)',symbol:'%'}]},editable:false,editing})})
  for(const [name,tag] of Object.entries({AIcon:'icon','a-tooltip':'tooltip'}))app.component(name,passthrough(tag))
  app.mount(view.root);t.after(()=>app.unmount())
  assert.equal(walk(view.root,node=>String(node.props?.class||'').includes('model-example')).length,1,'collapsed card retains example')
  editing.active=true;await flush()
  assert.equal(walk(view.root,node=>String(node.props?.class||'').includes('model-example')).length,0,'expanded readonly card hides placeholder example when real summary exists')
  assert.ok(walk(view.root,node=>String(node.props?.class||'').includes('model-cell-summary')&&node.text.includes('百分比(%)')).length)
})

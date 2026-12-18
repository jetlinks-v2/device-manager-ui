import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import SchemaModule from 'async-validator'
import { createComponentLoader as baseLoader, createComponentRenderer, walk, flush, passthrough } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

const createComponentLoader = (stubs = {}, ...args) => { stubs['@jetlinks-web-core/locales'] ||= { default: { global: { t: key => key, locale: vue.ref('zh') } }, __esModule: true }; return baseLoader(stubs, ...args) }
const path=value=>fileURLToPath(new URL(value,import.meta.url))
const Schema=SchemaModule.default||SchemaModule
const {objectFieldRules}=createComponentLoader()(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/rules.ts'))
const field=(id,type='double')=>({id,name:id,expands:{custom:false,i18nMessages:{name:{ja:'温度'}}},valueType:{type,scale:0,custom:{zero:0,flag:false}}})
const FormItem=vue.defineComponent({setup:(_, {slots,expose})=>{expose({clearValidate(){}});return()=>vue.h('form-item',slots.default?.())}})

test('inline enums share available width and retain typed values and row identity without publishing table markers',async t=>{
  let changes=0
  const Input=vue.defineComponent({props:['value','label'],emits:['update:value'],setup:(props,{emit})=>()=>vue.h('enum-input',{value:props.value,label:props.label,onEdit:value=>emit('update:value',value)})})
  const Table=vue.defineComponent({props:['columns','dataSource','serial'],setup(props,{slots,expose}){
    expose({validate:async()=>props.dataSource})
    return()=>vue.h('enum-table',{columns:props.columns,rows:props.dataSource},props.dataSource.map((record,index)=>vue.h('enum-row',{key:index},[slots.bodyCell?.({column:{key:'value'},record,index}),slots.bodyCell?.({column:{key:'text'},record,index})])))
  }})
  const load=createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:key=>key})},
    'ant-design-vue':{Form:{useInjectFormItemContext:()=>({onFieldChange(){changes++}})}},
    '@jetlinks-web-core/components/Editable/InputEditable.vue':{default:Input,__esModule:true},
    '@jetlinks-web-core/components/VirtualTable':{default:Table,__esModule:true},
    '../../TableFormItem.vue':{default:passthrough('form-item'),__esModule:true},
  })
  const Content=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Enum/ItemContent.vue')).default
  const {handleColumnsWidth}=load(path('../../../jetlinks-web-core/src/components/Metadata/utils.ts'))
  const original=[{value:0,text:'Off',custom:{flag:false}},{value:false,text:'Disabled'}],value=vue.ref(structuredClone(original)),inline=vue.ref(true),events=[],view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Content,{value:value.value,inline:inline.value,'onUpdate:value':next=>{events.push(next);value.value=structuredClone(next)}})})
  app.config.globalProperties.$t=key=>key;app.component('a-button',passthrough('button'));app.component('AIcon',passthrough('icon'))
  app.mount(view.root);t.after(()=>app.unmount());await flush()
  const table=()=>walk(view.root,node=>node.type==='enum-table')[0],inputs=()=>walk(view.root,node=>node.type==='enum-input')
  assert.equal(events.length,0);assert.deepEqual(vue.toRaw(value.value),original,'opening the table cannot mutate the host draft with internal row keys')
  for(const width of [204,240,400])assert.ok(handleColumnsWidth(table().props.columns,width).slice(0,2).every(column=>column.width-24>=48),'both inputs keep usable width at the inline minimum')
  assert.equal(inputs()[0].props.value,'0');assert.equal(inputs()[2].props.value,'false')
  const first=inputs()[0],local=table().props.rows[0]
  first.props.onEdit('02');await flush()
  assert.equal(events.length,1);assert.equal(changes,1);assert.equal(inputs()[0],first);assert.equal(table().props.rows[0],local,'host echoes must not replace the focused row')
  assert.deepEqual(events[0],[{value:'02',text:'Off',custom:{flag:false}},{value:false,text:'Disabled'}])
  assert.deepEqual(original,[{value:0,text:'Off',custom:{flag:false}},{value:false,text:'Disabled'}])
  inline.value=false;await flush();assert.equal(table().props.columns[1].width,150,'legacy tables retain their original column contract')
})

test('legacy and inline object fields share identifier and type constraints without rejecting zero or false',async()=>{
  const rows=[field('a'),field('b')]
  const legacy=new Schema(objectFieldRules(()=>rows,key=>key))
  assert.ok(await legacy.validate(rows[0],{index:0}))
  for(const item of rows)assert.ok(await new Schema(objectFieldRules(()=>rows,key=>key,item)).validate(item))
  rows[1].id='a'
  await assert.rejects(()=>legacy.validate(rows[0],{index:0}),error=>error.errors[0].message==='Object.index.371533-8')
  await assert.rejects(()=>new Schema(objectFieldRules(()=>rows,key=>key,rows[1])).validate(rows[1]))
  rows[1].id='bad-id';await assert.rejects(()=>legacy.validate(rows[1],{index:1}))
  rows[1].id='b'
  for(const valueType of [{type:'enum',elements:[]},{type:'array',elementType:{}},{type:'date'},{type:'file',bodyType:{}}]){
    rows[1].valueType=valueType;await assert.rejects(()=>legacy.validate(rows[1],{index:1}))
  }
  rows[1].valueType={type:'boolean',trueText:'On',trueValue:1,falseText:'Off',falseValue:0}
  assert.ok(await legacy.validate(rows[1],{index:1}))
  assert.equal(rows[0].valueType.scale,0);assert.equal(rows[0].expands.custom,false)
})

test('inline fields preserve drafts and translations through host echoes, drag, keyboard ordering and nested validation',async t=>{
  let nestedValid=true,validated=0,currentValid=true,pendingValidation,idFocused=0,typeFocused=0
  const validatedPaths=[],focusedSelectors=[]
  const Parameters=vue.defineComponent({props:['value','kind','level'],setup(props,{expose}){expose({async validate(){validated++;if(!nestedValid)throw Error('Invalid nested value');return true}});return()=>vue.h('type-parameters',{value:props.value,kind:props.kind,level:props.level})}})
  const Name=vue.defineComponent({props:['value','i18nMessages','field','editRequest'],emits:['update:value','update:i18nMessages'],setup:(props,{emit})=>()=>vue.h(props.field==='description'?'entry-description':'entry-name',{value:props.value,messages:props.i18nMessages,request:props.editRequest,onEdit:value=>emit('update:value',value),onTranslate:value=>emit('update:i18nMessages',value)})})
  const Input=vue.defineComponent({props:['value'],emits:['update:value'],setup(props,{emit,expose}){expose({edit(){idFocused++}});return()=>vue.h('entry-id',{value:props.value,onEdit:value=>emit('update:value',value)})}})
  const Type=vue.defineComponent({props:['value','allowClear'],setup(props,{expose}){expose({focus(){typeFocused++}});return()=>vue.h('entry-type',{value:props.value,allowClear:props.allowClear})}})
  const Draggable=vue.defineComponent({props:['modelValue'],emits:['update:modelValue'],setup:(props,{emit,slots})=>()=>vue.h('drag-list',{rows:props.modelValue,onDrop:value=>emit('update:modelValue',value)},slots.default?.())})
  const Layer=vue.defineComponent({setup:(_, {slots})=>()=>slots.default?.({current:true})})
  const Form=vue.defineComponent({setup:(_, {slots,expose})=>{expose({validate:async()=>true,validateFields:async paths=>{validatedPaths.push(paths);if(pendingValidation)await pendingValidation;if(!currentValid)throw Error('Incomplete item');return true}});return()=>vue.h('form',{ref:element=>{if(element)element.querySelector=selector=>({scrollIntoView(){},focus(){focusedSelectors.push(selector)}})}},slots.default?.())}})
  const stubs={
    'vue-i18n':{useI18n:()=>({t:key=>key,locale:vue.ref('zh')})},
    'vue-draggable-plus':{VueDraggable:Draggable},
    '@jetlinks-web-core/components/Editable/InputEditable.vue':{default:Input,__esModule:true},
    '@jetlinks-web-core/components/I18n':{I18nTextEditable:Name,i18nText:value=>value},
    '../Type/Parameters.vue':{default:Parameters,__esModule:true},
    '../Type/index.vue':{default:Type,__esModule:true},
    '../EditorLayer.vue':{default:Layer,__esModule:true},
  }
  const load=createComponentLoader(stubs)
  stubs['./FieldIdentity.vue']=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/FieldIdentity.vue'))
  stubs['./FieldDescription.vue']=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/FieldDescription.vue'))
  stubs['./FieldSummary.vue']={default:load(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/FieldSummary.vue')).default,__esModule:true}
  const Inline=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/InlineFields.vue')).default
  const original=[field('a'),field('b','string')],value=vue.ref(structuredClone(original)),events=[],editor=vue.ref(),view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Inline,{ref:editor,value:value.value,type:'functions',purpose:'inputs',level:2,'onUpdate:value':next=>{events.push(next);value.value=structuredClone(next)}})})
  app.component('a-form',Form)
  app.component('a-form-item',FormItem)
  for(const [name,tag]of Object.entries({'a-tooltip':'tooltip','a-checkbox':'checkbox','a-button':'button',AIcon:'icon'}))app.component(name,passthrough(tag))
  app.mount(view.root);t.after(()=>app.unmount());await flush()
  assert.equal(events.length,0,'opening existing fields must not write defaults into the draft')
  const editingRows=()=>walk(view.root,node=>node.type==='article'&&String(node.props.class).includes('is-editing'))
  assert.equal(editingRows().length,0,'existing fields start as readable summaries')
  walk(view.root,node=>node.type==='checkbox')[0].props['onUpdate:checked'](true);await flush()
  assert.equal(value.value[0].expands.required,true);assert.equal(editingRows().length,0,'required can change without opening the name editor')
  walk(view.root,node=>node.type==='button'&&String(node.props.class).includes('metadata-field-cell--id'))[0].props.onClick();await flush()
  assert.equal(idFocused,1);assert.equal(walk(view.root,node=>node.type==='entry-name')[0].props.request,0)
  await walk(view.root,node=>node.type==='button'&&node.props['aria-label']==='Metadata.field.done')[0].props.onClick();await flush()
  assert.ok(focusedSelectors.at(-1).endsWith('[data-field-focus="id"]'),'completing an identifier returns focus to its rebuilt summary button')
  walk(view.root,node=>node.type==='button'&&String(node.props.class).includes('metadata-identity-type-value'))[0].props.onClick();await flush()
  assert.equal(typeFocused,1);assert.equal(walk(view.root,node=>node.type==='entry-name')[0].props.request,0,'type selection must not request name focus')
  assert.equal(walk(view.root,node=>node.type==='entry-type')[0].props.allowClear,false)
  await walk(view.root,node=>node.type==='button'&&node.props['aria-label']==='Metadata.field.done')[0].props.onClick();await flush()
  assert.ok(focusedSelectors.at(-1).endsWith('[data-field-focus="valueType"]'),'completing type selection returns focus to the type button')
  walk(view.root,node=>node.type==='button'&&String(node.props.class).includes('metadata-field-cell--name'))[0].props.onClick();await flush()
  assert.equal(editingRows().length,1,'a row click activates only that field')
  assert.equal(walk(view.root,node=>node.type==='entry-name').length,1,'only visited field editors mount inputs')
  const descriptions=walk(view.root,node=>node.type==='entry-description')
  assert.equal(descriptions.length,1,'only the current field mounts a description editor')
  descriptions[0].props.onEdit('Target value sent to the device, for example 20.');await flush()
  descriptions[0].props.onTranslate({...value.value[0].expands.i18nMessages,description:{ja:'設定する温度'}});await flush()
  assert.equal(value.value[0].description,'Target value sent to the device, for example 20.')
  assert.equal(value.value[0].expands.i18nMessages.description.ja,'設定する温度')
  walk(view.root,node=>node.type==='entry-name')[0].props.onEdit('Edited');await flush()
  assert.equal(value.value[0].name,'Edited');assert.equal(value.value[0].valueType.scale,0)
  assert.deepEqual(value.value[0].valueType.custom,{zero:0,flag:false});assert.equal(value.value[0].expands.custom,false)
  assert.deepEqual(value.value[0].expands.i18nMessages.name,{ja:'温度'})
  assert.equal(original[0].name,'a','an inline draft must not mutate the source snapshot')
  const names=walk(view.root,node=>node.type==='entry-name')
  const drag=walk(view.root,node=>node.type==='drag-list')[0]
  const currentRows=walk(view.root,node=>node.type==='form-item'&&node.props.name?.[2]==='name').map(node=>node.props.rules).length
  assert.equal(currentRows,1)
  drag.props.onDrop([drag.props.rows[1],drag.props.rows[0]]);await flush()
  assert.deepEqual(value.value.map(row=>row.id),['b','a']);assert.ok(walk(view.root,node=>node.type==='entry-name').includes(names[0]),'dragging must retain mounted field drafts')
  const handles=walk(view.root,node=>node.type==='button'&&node.props['aria-label']==='Metadata.field.drag')
  handles[1].props.onKeydown({key:'ArrowUp',preventDefault(){},stopPropagation(){}});await flush()
  assert.deepEqual(value.value.map(row=>row.id),['a','b'])
  assert.equal(value.value[0].name,'Edited')
  assert.equal(value.value[0].description,'Target value sent to the device, for example 20.')
  assert.equal(value.value[0].expands.i18nMessages.description.ja,'設定する温度')
  nestedValid=false;await assert.rejects(()=>editor.value.validate(),/Invalid nested value/)
  nestedValid=true;assert.equal((await editor.value.validate()).length,2);assert.ok(validated>=2)
  walk(view.root,node=>node.type==='button'&&node.props['aria-label']==='Metadata.field.addParameter')[0].props.onClick();await flush()
  assert.equal(value.value.length,3);assert.equal(value.value[2].expands.required,false)
  assert.equal(editingRows().length,1,'a new field becomes the only active editor')
  const done=()=>walk(view.root,node=>node.type==='button'&&node.props['aria-label']==='Metadata.field.done')[0]
  currentValid=false;await done().props.onClick();await flush()
  assert.equal(editingRows().length,1,'an incomplete item stays open')
  currentValid=true;await done().props.onClick();await flush()
  assert.equal(editingRows().length,0,'done returns to the summary without discarding the draft')
  assert.deepEqual(validatedPaths.at(-1),[['rows',2,'name'],['rows',2,'id'],['rows',2,'valueType']])
  nestedValid=false;await assert.rejects(()=>editor.value.validate());await flush()
  assert.equal(editingRows().length,1,'full validation opens a hidden invalid field')
  nestedValid=true
  let release
  pendingValidation=new Promise(resolve=>release=resolve)
  const completing=done().props.onClick()
  walk(view.root,node=>node.type==='button'&&String(node.props.class).includes('metadata-field-cell--name'))[0].props.onClick();await flush()
  const nextItem=editingRows()[0].props['data-field-key']
  release();await completing;await flush()
  assert.equal(editingRows()[0].props['data-field-key'],nextItem,'a late completion cannot close the next item')
})

test('structure entry keeps parent identity readable and returns invalid identity to its original inline editor',async t=>{
  let valid=true,validations=0
  const stubs={
    vue:{...vue,Teleport:vue.defineComponent({setup:(_, {slots})=>()=>vue.h('portal',slots.default?.())}),Transition:passthrough('transition'),vShow:{...vue.vShow,beforeMount(element,binding,vnode){element.getClientRects=()=>[];vue.vShow.beforeMount(element,binding,vnode)}}},
    'vue-i18n':{useI18n:()=>({t:key=>key,locale:vue.ref('zh')})},
    'vue-draggable-plus':{VueDraggable:passthrough('drag-list')},
    './FieldIdentity.vue':{default:passthrough('identity-input'),__esModule:true},
    './FieldSummary.vue':{default:vue.defineComponent({props:{readonly:Boolean},setup:props=>()=>vue.h('identity-summary',{readonly:props.readonly})}),__esModule:true},
    './FieldDescription.vue':{default:passthrough('description'),__esModule:true},
    '../Type/Parameters.vue':{default:vue.defineComponent({setup:(_, {expose})=>{expose({validate:async()=>true});return()=>vue.h('child-fields')}}),__esModule:true},
  },load=createComponentLoader(stubs)
  const {createMetadataEditorNavigation,METADATA_EDITOR_NAVIGATION,METADATA_EDITOR_PARENT}=load(path('../../../jetlinks-web-core/src/components/Metadata/components/editorNavigation.ts'))
  stubs['../EditorLayer.vue']=load(path('../../../jetlinks-web-core/src/components/Metadata/components/EditorLayer.vue'))
  const Inline=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/InlineFields.vue')).default
  const navigation=createMetadataEditorNavigation(),root={id:'root',label:()=> 'Result',validate:async()=>true},editor=vue.ref(),view=createComponentRenderer()
  navigation.target.value={scrollTop:0}
  const record=field('payload','object'),before=structuredClone(record)
  const app=view.renderer.createApp({setup(){vue.provide(METADATA_EDITOR_NAVIGATION,navigation);vue.provide(METADATA_EDITOR_PARENT,root);return()=>vue.h(Inline,{ref:editor,value:[record],type:'functions'})}})
  app.component('a-form',vue.defineComponent({setup:(_, {slots,expose})=>{expose({validateFields:async()=>{validations++;if(!valid)throw Error('Invalid identity')}});return()=>vue.h('form',slots.default?.())}}))
  for(const [name,tag]of Object.entries({'a-button':'button',AIcon:'icon'}))app.component(name,passthrough(tag))
  app.mount(view.root);t.after(()=>app.unmount())
  navigation.show(root);await editor.value.configurePath([0]);await flush()
  assert.equal(navigation.current.value.focusTarget,'fields');assert.equal(validations,0,'opening fields does not validate or activate the parent name')
  assert.equal(walk(view.root,node=>node.type==='identity-summary'&&node.props.readonly).length,1)
  const heading=walk(view.root,node=>node.type==='header'&&String(node.props.class).includes('metadata-field-heading')).at(-1)
  assert.equal(heading.style.display,'none','identity controls stay mounted for validation but are hidden from structure editing')
  valid=false;await navigation.finish();await flush()
  assert.equal(navigation.current.value.inline,true);assert.equal(navigation.layer.value,root)
  assert.equal(navigation.current.value.focusTarget,undefined)
  assert.notEqual(heading.style.display,'none','a failed parent identity returns to its editable source row')
  assert.deepEqual(record,before,'entry and validation do not alter the model')
})

test('nested input objects use field wording while retaining required configuration',async t=>{
  const stubs={
    'vue-i18n':{useI18n:()=>({t:key=>key,locale:vue.ref('zh')})},
    'vue-draggable-plus':{VueDraggable:passthrough('drag-list')},
    '../EditorLayer.vue':{default:vue.defineComponent({setup:(_, {slots})=>()=>slots.default?.({current:true,inline:true})}),__esModule:true},
    '@jetlinks-web-core/components/I18n':{I18nTextEditable:passthrough('name'),i18nText:value=>value},
  },load=createComponentLoader(stubs)
  stubs['./FieldIdentity.vue']=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/FieldIdentity.vue'))
  const Inline=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/InlineFields.vue')).default
  const view=createComponentRenderer(),editor=vue.ref(),value=vue.ref([])
  const app=view.renderer.createApp({render:()=>vue.h(Inline,{ref:editor,value:value.value,type:'functions',purpose:'inputs',level:3,'onUpdate:value':next=>{value.value=next}})})
  app.component('a-form',passthrough('form'));app.component('a-form-item',FormItem);app.component('a-tooltip',passthrough('tooltip'));app.component('a-button',passthrough('button'));app.component('a-checkbox',passthrough('checkbox'));app.component('AIcon',passthrough('icon'))
  app.mount(view.root);t.after(()=>app.unmount())
  assert.equal(walk(view.root,node=>node.type==='p')[0].text,'Metadata.field.empty')
  assert.equal(walk(view.root,node=>node.type==='button')[0].props['aria-label'],'Metadata.field.add')
  editor.value.add();await flush()
  assert.equal(value.value[0].expands.required,false)
  assert.equal(walk(view.root,node=>node.type==='checkbox').length,1,'nested input fields still configure whether a value is required')
})

test('shared type parameters accept empty objects and still require array item types',async t=>{
  const Fields=vue.defineComponent({setup:(_, {expose})=>{expose({validate:async()=>true});return()=>vue.h('object-fields')}})
  const load=createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:key=>key})},
    '../fieldEditor':{useFieldEditor:()=>Fields},
    'async-validator':{default:Schema,__esModule:true},
  })
  const Parameters=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Type/Parameters.vue')).default
  const value=vue.ref({type:'object',properties:[]}),editor=vue.ref(),view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Parameters,{ref:editor,value:value.value,kind:'functions'})})
  app.component('a-form',vue.defineComponent({setup:(_, {slots,expose})=>{expose({validate:async()=>true});return()=>vue.h('form',slots.default?.())}}))
  app.component('a-form-item',passthrough('form-item'));app.mount(view.root);t.after(()=>app.unmount())
  assert.equal(await editor.value.validate(),true)
  assert.equal(walk(view.root,node=>node.props.role==='alert').length,0)
  value.value.properties.push(field('payload'));await flush();assert.equal(await editor.value.validate(),true)
  value.value={type:'array',elementType:{type:'object',properties:[]}};await flush()
  assert.equal(await editor.value.validate(),true)
  value.value.elementType={};await flush()
  await assert.rejects(()=>editor.value.validate())
  value.value.elementType={type:'object',properties:[field('item')]};await flush();assert.equal(await editor.value.validate(),true)
})

test('inline object identity defers child editors, validates hidden structures and mounts only on explicit access',async t=>{
  let mounts=0,validations=0
  const paths=[]
  const Fields=vue.defineComponent({setup:(_, {expose})=>{mounts++;expose({validate:async()=>{validations++;return true},configurePath:async path=>paths.push(path),editPath:async path=>paths.push(path)});return()=>vue.h('object-fields')}})
  const load=createComponentLoader({'vue-i18n':{useI18n:()=>({t:key=>key})},'../fieldEditor':{useFieldEditor:()=>Fields},'async-validator':{default:Schema,__esModule:true}})
  const Parameters=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Type/Parameters.vue')).default
  const value=vue.ref({type:'object',properties:Array.from({length:1000},(_,index)=>field(`field${index}`))}),editor=vue.ref(),view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Parameters,{ref:editor,value:value.value,kind:'functions',structure:false})})
  app.component('AIcon',passthrough('icon'));app.component('a-form',vue.defineComponent({setup:(_, {slots,expose})=>{expose({validate:async()=>true});return()=>vue.h('form',slots.default?.())}}))
  app.mount(view.root);t.after(()=>app.unmount())
  assert.equal(mounts,0,'editing object identity must not mount a thousand child controls')
  assert.equal(await editor.value.validate(),true);assert.equal(mounts,0,'validating a hidden valid branch works directly on data')
  value.value.properties[999].name='';await flush()
  await assert.rejects(()=>editor.value.validate());assert.equal(mounts,1);assert.equal(validations,1,'an invalid hidden branch mounts its existing error owner')
  await editor.value.configurePath([999]);assert.deepEqual(paths,[[999]])
  await editor.value.editPath([998]);assert.deepEqual(paths,[[999],[998]]);assert.equal(mounts,1,'structure navigation and identity editing share one editor instance')
})

test('boolean mappings notify their parent once and preserve configured zero and false values',async t=>{
  let fieldChanges=0
  const Input=vue.defineComponent({props:['value','label'],emits:['update:value'],setup:(props,{emit})=>()=>vue.h('mapping-input',{value:props.value,label:props.label,onEdit:value=>emit('update:value',value)})})
  const load=createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:key=>key})},
    'ant-design-vue':{Form:{useInjectFormItemContext:()=>({onFieldChange(){fieldChanges++}})}},
    '@jetlinks-web-core/components/Editable/InputEditable.vue':{default:Input,__esModule:true},
  })
  const Mapping=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Boolean/ItemContext.vue')).default
  const values={trueText:'On',trueValue:false,falseText:'Off',falseValue:0},updates=[],view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Mapping,{inline:true,value:values,'onUpdate:value':value=>updates.push(structuredClone(value))})})
  app.component('a-form-item-rest',passthrough('form-rest'));app.component('a-input',passthrough('input'));app.mount(view.root);t.after(()=>app.unmount())
  const inputs=walk(view.root,node=>node.type==='mapping-input')
  assert.equal(inputs.find(node=>node.props.label==='Boolean.Item.trueValue').props.value,'false');assert.equal(inputs.find(node=>node.props.label==='Boolean.Item.falseValue').props.value,'0');assert.equal(fieldChanges,0)
  inputs.find(node=>node.props.label==='Boolean.Item.trueText').props.onEdit('Enabled');await flush()
  assert.equal(fieldChanges,1);assert.equal(updates[0].trueValue,false);assert.equal(updates[0].falseValue,0)
})

test('object editor keeps legacy table consumers and routes inline input purpose without two editing instances',async t=>{
  const Table=vue.defineComponent({props:['dataSource','columns'],setup(props,{expose}){expose({validate:async()=>props.dataSource});return()=>vue.h('legacy-table',{rows:props.dataSource})}})
  const Inline=vue.defineComponent({props:['value','purpose'],setup(props,{expose}){expose({validate:async()=>props.value});return()=>vue.h('inline-fields',{purpose:props.purpose,rows:props.value})}})
  const load=createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:key=>key,locale:vue.ref('zh')})},
    '../../Table.vue':{default:Table,__esModule:true},
    './InlineFields.vue':{default:Inline,__esModule:true},
  })
  const ObjectEditor=load(path('../components/Metadata/components/Object/Item.vue')).default
  const inline=vue.ref(false),value=vue.ref([field('a')]),editor=vue.ref(),view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(ObjectEditor,{ref:editor,value:value.value,inline:inline.value,type:'functions',purpose:'inputs'})})
  app.component('a-button',passthrough('button'));app.component('AIcon',passthrough('icon'))
  app.mount(view.root);t.after(()=>app.unmount());await flush()
  assert.equal(walk(view.root,node=>node.type==='legacy-table').length,1)
  assert.equal((await editor.value.validate())[0].id,'a')
  inline.value=true;await flush()
  assert.equal(walk(view.root,node=>node.type==='legacy-table').length,0)
  assert.equal(walk(view.root,node=>node.type==='inline-fields')[0].props.purpose,'inputs')
  value.value=[field('b')];await flush();inline.value=false;await flush()
  assert.equal((await editor.value.validate())[0].id,'b')
})

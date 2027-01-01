import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'
import * as vue from 'vue'
import * as lodash from 'lodash-es'
import Schema from 'async-validator'
const runtimeRoot = process.env.JETLINKS_RUNTIME_UI_ROOT
const { createComponentLoader, createComponentRenderer, flush } = await import(runtimeRoot
  ? pathToFileURL(`${runtimeRoot}/jetlinks-web-core/tests/helpers/componentRuntime.mjs`)
  : new URL('../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs', import.meta.url))

function compile(path,dependencies,globals={}) {
  const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText
  const exports={}
  const aliases={...dependencies}
  for(const [key,value]of Object.entries(dependencies))if(key.startsWith('../Metadata/'))aliases[key.replace('../Metadata/','../')]=value
  const require=id=>{
    if(id in aliases)return aliases[id]
    if(id==='vue')return vue
    if(id==='./hooks/useMetadataUnits')return {useUnit:()=>({unitOptions:vue.ref([])}),useSaveUnit:()=>({unitOptions:vue.ref([])})}
    if(id.startsWith('@jetlinks-web-core/components/Metadata/'))return compile('../../../jetlinks-web-core/src/components/Metadata/'+id.slice('@jetlinks-web-core/components/Metadata/'.length)+(/\.ts$/.test(id)?'':'.ts'),dependencies,globals)
    if(id==='../components/Object/rules')return createComponentLoader()(fileURLToPath(new URL('../../../jetlinks-web-core/src/components/Metadata/components/Object/rules.ts',import.meta.url)))
    if(id==='./context' && path.includes('useThingModelEditor'))return createComponentLoader({'../../views/device/data':{getEventLevels:()=>[]},'../Metadata/defaults':defaults})(fileURLToPath(new URL('../components/ThingModelEditor/context.ts',import.meta.url)))
    assert.fail(`Missing test boundary: ${id}`)
  }
  new Function('require','exports',...Object.keys(globals),code)(require,exports,...Object.values(globals))
  return exports
}
const utils=compile('../components/Metadata/utils.ts',{'lodash-es':lodash})
const model=compile('../components/ThingModelEditor/model.ts',{'lodash-es':lodash,'../Metadata/utils':utils})
const coreModel=compile('../../../jetlinks-web-core/src/components/Metadata/SectionEditor/model.ts',{'lodash-es':lodash,'../utils':utils})
const defaults=compile('../components/Metadata/defaults.ts',{})
const metadataConsts=compile('../components/Metadata/consts.ts',{})
const metadataContext=compile('../components/Metadata/context.ts',{vue,'./consts':metadataConsts},{inject:vue.inject,computed:vue.computed})

test('resizing metadata columns does not overwrite the reusable column definitions',()=>{
  const columns=[Object.freeze({dataIndex:'id'}),Object.freeze({dataIndex:'name'}),Object.freeze({dataIndex:'type',width:240})]
  const narrow=utils.handleColumnsWidth(columns,600)
  const wide=utils.handleColumnsWidth(columns,1000)
  assert.deepEqual(narrow.map(column=>column.width),[180,180,240])
  assert.deepEqual(wide.map(column=>column.width),[380,380,240])
  assert.deepEqual(columns,[{dataIndex:'id'},{dataIndex:'name'},{dataIndex:'type',width:240}])
})
const context={target:'product',kind:'properties',scope:'product:one:properties',readonly:false,canAdd:true,canEditExisting:true,immutableIds:['a','b']}
const row=(id,group)=>({id,name:id,valueType:{type:'double',scale:0},expands:{source:'device',type:['report'],...(group?{groupId:group,groupName:group}:{}),custom:{zero:0,flag:false}}})

test('unit summaries use dictionary labels, refresh with late options and preserve custom units and zero precision',()=>{
  const value={type:'double',unit:'percent',scale:0},t=(key,values)=>`${key}:${values.value}`
  assert.deepEqual(model.modelTypeSummary(value,t),['percent','ThingModelEditor.scale:0'])
  assert.deepEqual(model.modelTypeSummary(value,t,[{value:'percent',label:'百分比 (%)'}]),['百分比 (%)','ThingModelEditor.scale:0'])
  assert.equal(value.unit,'percent','display labels must not replace stored unit IDs')
  assert.equal(model.modelTypeSummary({...value,unit:'custom/s'},t,[{value:'percent',label:'%'}])[0],'custom/s')
})
test('compact property units use declared symbols without guessing from labels or changing stored IDs',()=>{
  const options=[{value:'celsius',label:'温度单位：摄氏度',symbol:'°C'}],value={type:'double',unit:'celsius',scale:0},t=(key,values)=>`${key}:${values.value}`
  assert.equal(model.modelUnitText('celsius',options,true),'°C')
  assert.equal(model.modelUnitText('celsius',[],true),'celsius')
  assert.equal(model.modelUnitText('custom/s',options,true),'custom/s')
  assert.equal(model.modelUnitText(0,options,true),'0')
  for(const unit of [undefined,null,''])assert.equal(model.modelUnitText(unit,options,true),'')
  assert.deepEqual(model.modelTypeSummary(value,t,options,false),['ThingModelEditor.scale:0'])
  assert.equal(value.unit,'celsius')
})

test('search matches names, identifiers, groups and translations without changing the complete model',()=>{
  const items=[{...row('CPU','system'),name:'使用率',expands:{...row('CPU','system').expands,i18nMessages:{name:{en:'CPU usage'},groupName:{ja:'システム'}}}},row('other')]
  const before=structuredClone(items)
  for(const query of [' cpu ','使用率','SYSTEM','システム'])assert.deepEqual(items.filter(item=>model.matchesModelSearch(item,query)),[items[0]])
  assert.equal(items.filter(item=>model.matchesModelSearch(item,'')).length,2)
  assert.equal(items.filter(item=>model.matchesModelSearch(item,'absent')).length,0)
  assert.deepEqual(items,before)
  assert.deepEqual(model.serializeModelItems(items).map(item=>item.id),['CPU','other'])
})

test('group round trip preserves unknown extensions, zero/false, translations and drag ordering',()=>{
  const groups=model.collectModelGroups([row('a','one'),row('b','two'),row('c')],context)
  groups[1].messages={groupName:{en:'Power',ja:'電源'}}
  const item=groups[0].items.pop();groups[1].items.push(item);model.assignModelGroup(item,groups[1])
  const saved=model.serializeModelItems(model.flattenModelGroups(groups))
  assert.deepEqual(saved.map(item=>item.id),['b','a','c'])
  assert.deepEqual(saved.map(item=>item.sortsIndex),[3,2,1])
  assert.equal(saved[1].valueType.scale,0)
  assert.deepEqual(saved[1].expands.custom,{zero:0,flag:false})
  assert.deepEqual(saved[1].expands.i18nMessages.groupName,{en:'Power',ja:'電源'})
  model.assignModelGroup(item,groups[2]);assert.equal(item.expands.groupId,undefined)
  assert.equal(item.expands.i18nMessages?.groupName,undefined)
})
test('inheritance and separate insert/update permissions are enforced',()=>{
  assert.equal(model.canEditModelItem({...row('a'),expands:{isProduct:true}},{...context,target:'device'}),false)
  assert.equal(model.canEditModelItem(row('a'),{...context,canEditExisting:false}),false)
  assert.equal(model.canEditModelItem(row('c'),{...context,canEditExisting:false}),true)
  assert.equal(model.canEditModelItem(row('a'),{...context,canAdd:false}),true)
  assert.equal(model.canEditModelItem(row('c'),{...context,readonly:true}),false)
})
test('identifier edits retain original update permissions and use the complete-model duplicate validation',async t=>{
  const fixture=mountEditor([row('a'),row('b')],{canAdd:false});t.after(fixture.dispose);await flush()
  const item=fixture.editor.rows.value[0]
  item.id='renamed';await flush()
  assert.equal(fixture.editor.canEdit(item),true,'renaming an existing definition still uses update permission')
  fixture.editor.accept()
  fixture.props.context.immutableIds=['renamed','b'];await flush()
  assert.equal(fixture.editor.canEdit(item),true)
  item.id='b';await flush()
  const columns=compile('../views/device/components/Metadata/Base/columns.tsx',{
    '../../../../../api/instance':{},'lodash-es':lodash,'@jetlinks-web-core/utils/comm':{onlyMessage(){}},
    '../../../../../components/Metadata/consts':metadataConsts,'../../../../../components/Metadata/context':metadataContext,
    '@jetlinks-web-core/locales':{global:{t:key=>key,locale:vue.ref('zh')}},
  },{ref:vue.ref,watch:vue.watch,computed:vue.computed,provide:vue.provide,inject:vue.inject})
  const scope=vue.effectScope();t.after(()=>scope.stop())
  fixture.props.columns=scope.run(()=>columns.useColumns(vue.toRef(fixture.props,'dataSource'),'properties','product',vue.ref({}),vue.ref({}))).columns.value
  assert.equal(await fixture.editor.validate(),false)
  item.id='renamed';await flush();assert.ok(await fixture.editor.validate())
  fixture.props.context.readonly=true;assert.equal(fixture.editor.canEdit(item),false)
})
let cloneCalls=0
const editorModule=compile('../components/ThingModelEditor/useThingModelEditor.ts',{
  'vue-i18n':{useI18n:()=>({t:key=>key})},
  '../Metadata/validation':createComponentLoader()(fileURLToPath(new URL('../components/Metadata/validation.ts',import.meta.url))),
  vue,'@vueuse/core':{useElementSize:()=>({width:vue.ref(1200)}),useFullscreen:()=>({isFullscreen:vue.ref(false),toggle(){}})},
  'lodash-es':{...lodash,cloneDeep:value=>{cloneCalls++;return lodash.cloneDeep(value)}},'async-validator':Schema.default||Schema,'../Metadata/utils':utils,
  '../Metadata/context':{useFormContext:()=>{}},'../Metadata/consts':{},
  '../Metadata/defaults':defaults,'./model':coreModel,
  './types':{MODEL_TYPE_DRAFTS:Symbol('test-type-drafts')},
})
test('large model editing reuses unchanged row snapshots and keeps host mutations away from the save baseline',async t=>{
  const items=Array.from({length:10000},(_,index)=>row(`point_${index}`,`group_${Math.floor(index/1000)}`))
  const start=performance.now(),fixture=mountEditor(items,{immutableIds:items.map(item=>item.id)})
  t.after(fixture.dispose);await flush()
  const initialized=performance.now(),editor=fixture.editor
  assert.equal(editor.rows.value.length,10000)
  assert.equal(editor.dirty.value,false)
  const last=editor.rows.value.at(-1)
  const clonesBefore=cloneCalls
  last.name='Edited last point';await flush()
  const edited=performance.now()
  assert.equal(editor.dirty.value,true)
  assert.equal(cloneCalls-clonesBefore,2,'only the changed row snapshot and isolated host draft are cloned')
  assert.equal(fixture.events.length,1,'one input turn publishes one complete draft')
  assert.equal(fixture.events[0].length,10000)
  const saved=await editor.validate()
  assert.equal(saved.length,10000)
  assert.equal(saved.at(-1).name,'Edited last point')
  editor.accept(fixture.events[0]);assert.equal(editor.dirty.value,false)
  saved.at(-1).name='Host changed the saved payload'
  fixture.events[0][0].name='Host changed its draft'
  assert.equal(editor.dirty.value,false,'save baseline is isolated from host-owned arrays')
  assert.equal(editor.rows.value[0].name,'point_0')
  last.name='A later draft';await flush();editor.accept(fixture.events[0])
  assert.equal(editor.dirty.value,true,'an older response cannot accept later input')
  t.diagnostic(JSON.stringify({rows:10000,initializeMs:Math.round(initialized-start),editMs:Math.round(edited-initialized)}))
})
function mountEditor(items,customContext={},onSave){
  const props=vue.reactive({dataSource:items,context:{...context,...customContext},columns:[{dataIndex:'id',title:'Identifier',form:{required:true,rules:[{pattern:/^\w+$/}]}},{dataIndex:'name',form:{rules:[{required:true,message:'Name is required'}]}}]})
  const events=[];let editor
  const view=createComponentRenderer(),app=view.renderer.createApp({setup(){editor=editorModule.useThingModelEditor(props,{update:value=>{props.dataSource=value;events.push(value)},change(){},save:onSave});return()=>vue.h('div')}})
  app.mount(view.root)
  return {props,events,get editor(){return editor},dispose:()=>app.unmount()}
}
test('viewing inherited definitions locates only their heading and leaves the complete model clean',async t=>{
  const inherited={...row('location'),valueType:{type:'object',properties:[]},expands:{isProduct:true}}
  const fixture=mountEditor([inherited],{target:'device'});t.after(fixture.dispose);await flush()
  const editor=fixture.editor,item=editor.rows.value[0],selectors=[],scrolled=[]
  const before=structuredClone(fixture.props.dataSource.map(vue.toRaw))
  editor.root.value={querySelectorAll:()=>[{dataset:{modelKey:editor.keyFor(item)},querySelector:selector=>{selectors.push(selector);return{scrollIntoView:options=>scrolled.push(options)}}}]}
  editor.open(item,'details');await flush()
  assert.equal(editor.canEdit(item),false);assert.equal(editor.active.value,editor.keyFor(item))
  assert.deepEqual(selectors,['.model-heading'],'opening a long definition must not scroll its full body over the toolbar')
  assert.deepEqual(scrolled,[{block:'nearest',inline:'nearest'}])
  assert.equal(editor.dirty.value,false);assert.equal(fixture.events.length,0)
  editor.close();assert.equal(editor.active.value,'')
  assert.deepEqual(fixture.props.dataSource,before)
  editor.open(item,'details');editor.close();await flush();assert.equal(selectors.length,1,'a closed request must not move the viewport later')
})
test('full-model column validation accepts empty object properties, tags, event payloads and function inputs/returns',async t=>{
  const columns=compile('../views/device/components/Metadata/Base/columns.tsx',{
    '../../../../../api/instance':{},'lodash-es':lodash,'@jetlinks-web-core/utils/comm':{onlyMessage(){}},
    '../../../../../components/Metadata/consts':metadataConsts,'../../../../../components/Metadata/context':metadataContext,
    '@jetlinks-web-core/locales':{global:{t:key=>key,locale:vue.ref('zh')}},
  },{ref:vue.ref,watch:vue.watch,computed:vue.computed,provide:vue.provide,inject:vue.inject})
  for(const kind of ['properties','tags','events','functions']){
    const item={...row('payload'),valueType:{type:'object',properties:[]}}
    if(kind==='events')item.expands.level='ordinary'
    if(kind==='functions')Object.assign(item,{async:false,inputs:[{id:'input',name:'Input',valueType:{type:'object'},expands:{}}],output:{type:'object'}})
    const fixture=mountEditor([item],{kind});t.after(fixture.dispose)
    const scope=vue.effectScope();t.after(()=>scope.stop())
    fixture.props.columns=scope.run(()=>columns.useColumns(vue.toRef(fixture.props,'dataSource'),kind,'product',vue.ref({}),vue.ref({}))).columns.value
    const saved=await fixture.editor.validate()
    assert.ok(saved,`${kind}: empty objects must pass the real save columns`)
    assert.deepEqual(saved[0].valueType,{type:'object',properties:[]})
    if(kind==='functions')assert.deepEqual(saved[0].output,{type:'object'})
  }
})
test('creating a group returns its stable editing target and respects add permissions',async t=>{
  const f=mountEditor([row('a')]);t.after(f.dispose)
  const created=f.editor.addGroup('New group');await flush()
  assert.ok(created.id);assert.equal(f.editor.groups.value.find(group=>group.id===created.id).name,'New group')
  assert.ok(f.editor.expanded.value.includes(created.id))
  f.props.context.canAdd=false;assert.equal(f.editor.addGroup('Denied'),undefined)
  assert.equal(f.editor.groups.value.some(group=>group.name==='Denied'),false)
})

test('mounted control failures cannot erase specific full-model errors for properties, inputs or event fields',async t=>{
  for(const kind of ['properties','functions','events']){
    const enumType={type:'enum',elements:[{text:'First',value:0},{text:'Duplicate',value:0}]}
    const parameter={id:'mode',name:'Mode',valueType:enumType,expands:{}}
    const item=kind==='functions'?{id:'a',name:'Action',inputs:[parameter],output:{},expands:{}}:kind==='events'?{id:'a',name:'Event',valueType:{type:'object',properties:[parameter]},expands:{}}:{...row('a'),valueType:enumType}
    const fixture=mountEditor([item],{kind});t.after(fixture.dispose);await flush()
    fixture.editor.register(fixture.editor.keyFor(fixture.editor.rows.value[0]),async()=>{throw new Error('Mounted field is invalid')})
    assert.equal(await fixture.editor.validate(),false)
    assert.equal(fixture.editor.errors.value[kind==='functions'?'0-inputs':'0-valueType'],'Enum.ItemContent.497554-3',`${kind}: the concrete error must survive a second silent issue from the mounted editor`)
  }
})
test('save validates unopened function structures and opens the matching result editor',async t=>{
  const item={id:'query',name:'Query',inputs:[],output:{type:'object',properties:[{id:'width',name:'Width',valueType:{},expands:{}}]},expands:{}}
  const fixture=mountEditor([item],{kind:'functions',immutableIds:['query']});t.after(fixture.dispose);await flush()
  assert.equal(fixture.editor.visited.value.size,0)
  assert.equal(await fixture.editor.validate(),false)
  assert.equal(fixture.editor.activeFocus.value,'output')
  fixture.editor.rows.value[0].output.properties[0].valueType={type:'int'};await flush()
  assert.ok(await fixture.editor.validate())
})
test('invalid data in the current function fragment does not restart its nested editor',async t=>{
  const item={id:'query',name:'Query',inputs:[],output:{type:'object',properties:[{id:'width',name:'',valueType:{type:'int'},expands:{}}]},expands:{}}
  const fixture=mountEditor([item],{kind:'functions',immutableIds:['query']});t.after(fixture.dispose);await flush()
  const {editor}=fixture;editor.open(editor.rows.value[0],'output');await flush()
  const request=editor.editRequest.value
  assert.equal(await editor.validate(),false)
  assert.equal(editor.editRequest.value,request,'save must leave the field owner at its existing inline error')
  assert.equal(editor.activeFocus.value,'output')
})
test('replacing definitions in the same scope cannot reuse another row editor identity',async t=>{
  const fixture=mountEditor([row('old')]);t.after(fixture.dispose);await flush()
  const previous=fixture.editor.keyFor(fixture.editor.rows.value[0])
  fixture.editor.open(fixture.editor.rows.value[0]);await flush()
  fixture.editor.replace([row('new')]);await flush()
  assert.notEqual(fixture.editor.keyFor(fixture.editor.rows.value[0]),previous)
  assert.equal(fixture.editor.visited.value.size,0)
})
test('opening the last card locates its heading and expands its group without scrolling the full definition',async t=>{
  const fixture=mountEditor([row('first','one'),row('last','two')]);t.after(fixture.dispose);await flush()
  const editor=fixture.editor,last=editor.rows.value.at(-1),scrolled=[]
  const shells=editor.rows.value.map(item=>({
    dataset:{modelKey:editor.keyFor(item)},
    querySelector:selector=>{assert.equal(selector,'.model-heading');return {scrollIntoView:options=>scrolled.push({id:item.id,options})}},
    scrollIntoView:()=>assert.fail('only the current heading should be brought into view'),
  }))
  editor.root.value={querySelectorAll:selector=>{assert.equal(selector,'.model-row-shell');return shells}}
  editor.expanded.value=[]
  editor.open(last,'details');await flush()
  assert.deepEqual(scrolled,[{id:'last',options:{block:'nearest',inline:'nearest'}}])
  assert.ok(editor.expanded.value.includes('two'))
  editor.open(last,'details');editor.close();await flush()
  assert.equal(scrolled.length,1,'closing before the render completes must not move the page')
})
test('row viewport limits mounted cards regardless of count, retains placeholders and disconnects on disposal',async t=>{
  const observers=[]
  class Observer {
    constructor(callback){this.callback=callback;this.targets=new Set();observers.push(this)}
    observe(element){this.targets.add(element)}
    unobserve(element){this.targets.delete(element)}
    disconnect(){this.targets.clear();this.disconnected=true}
  }
  const scope=vue.ref('one')
  const module=compile('../components/ThingModelEditor/useModelRowViewport.ts',{vue})
  let viewport
  const view=createComponentRenderer(),app=view.renderer.createApp({setup(){viewport=module.useModelRowViewport(()=>scope.value);return()=>vue.h('div')}})
  app.mount(view.root)
  t.after(()=>app.unmount())
  const element=()=>({dataset:{},ownerDocument:{defaultView:{IntersectionObserver:Observer,ResizeObserver:Observer}},firstElementChild:{},getClientRects:()=>[{}],getBoundingClientRect:()=>({height:72}),style:{values:new Map(),setProperty(key,value){this.values.set(key,value)},removeProperty(key){this.values.delete(key)}}})
  const first=element(),second=element(),directive=viewport.rowViewport
  directive.mounted(first,{value:'a'});directive.mounted(second,{value:'b'})
  assert.equal(observers.length,2,'one intersection and one resize observer per editor')
  assert.equal(viewport.isVisible('a'),false)
  observers[0].callback([{target:first,isIntersecting:true}]);assert.equal(viewport.isVisible('a'),true)
  observers[1].callback([{target:first}]);assert.equal(first.style.values.get('--model-row-height'),'72px')
  first.firstElementChild.classList={contains:()=>true};first.getBoundingClientRect=()=>({height:500})
  observers[1].callback([{target:first}]);assert.equal(first.style.values.get('--model-row-height'),'72px','an expanded card must preserve its reading footprint')
  delete first.firstElementChild.classList
  first.getClientRects=()=>[];observers[1].callback([{target:first}]);assert.equal(first.style.values.get('--model-row-height'),'72px')
  observers[0].callback([{target:first,isIntersecting:false}]);assert.equal(viewport.isVisible('a'),false)
  const additional=Array.from({length:49},()=>element())
  additional.forEach((element,index)=>directive.mounted(element,{value:`extra${index}`}))
  assert.equal(observers.length,2,'a 51-card model keeps the same shared observers')
  assert.ok(additional.every((_,index)=>!viewport.isVisible(`extra${index}`)),'offscreen cards stay deferred below the former 100-row threshold')
  additional.forEach((element,index)=>directive.beforeUnmount(element,{value:`extra${index}`}))
  const fallback=element();fallback.ownerDocument.defaultView={}
  directive.mounted(fallback,{value:'fallback'});assert.equal(viewport.isVisible('fallback'),true,'browsers without intersection observation still render content')
  directive.beforeUnmount(fallback,{value:'fallback'})
  viewport.resetHeights();assert.equal(first.style.values.size,0)
  directive.beforeUnmount(second,{value:'b'});assert.equal(observers[0].targets.size,1)
  app.unmount();assert.ok(observers.every(observer=>observer.disconnected))
})
test('save shortcuts flush the active field, support Ctrl/Cmd, ignore composition/repeat and reject stale scopes',async t=>{
  const saved=[],fixture=mountEditor([row('a')],{},()=>saved.push(fixture.editor.rows.value[0].name));t.after(fixture.dispose);await flush()
  const item=fixture.editor.rows.value[0],input={blur(){void vue.nextTick(()=>{item.name='Accepted field draft'})}}
  fixture.editor.root.value=vue.markRaw({ownerDocument:{activeElement:input},contains:element=>element===input})
  const key=overrides=>({key:'s',ctrlKey:true,metaKey:false,altKey:false,shiftKey:false,isComposing:false,repeat:false,defaultPrevented:false,preventDefault(){this.prevented=true},stopPropagation(){this.stopped=true},...overrides})
  const control=key();await fixture.editor.onKeydown(control)
  assert.equal(control.prevented,true);assert.deepEqual(saved,['Accepted field draft'])
  await fixture.editor.onKeydown(key({ctrlKey:false,metaKey:true}));assert.equal(saved.length,2)
  for(const value of [key({repeat:true}),key({isComposing:true}),key({ctrlKey:false}),key({shiftKey:true}),key({defaultPrevented:true})])await fixture.editor.onKeydown(value)
  assert.equal(saved.length,2)
  const stale=fixture.editor.onKeydown(key());fixture.props.context.scope='another';await stale;assert.equal(saved.length,2)
  fixture.props.context.readonly=true;const readonly=key();await fixture.editor.onKeydown(readonly)
  assert.equal(saved.length,2);assert.equal(readonly.prevented,undefined)
})
test('keyboard group ordering preserves members and rejects inherited or readonly groups',async t=>{
  const fixture=mountEditor([row('a','one'),row('b','two')]);t.after(fixture.dispose);await flush()
  const editor=fixture.editor,group=editor.groups.value[1]
  editor.moveGroupByKeyboard(group,{key:'ArrowUp',preventDefault(){}});await flush()
  assert.equal(editor.groups.value[0],group);assert.deepEqual(editor.rows.value.map(item=>item.id),['b','a'])
  group.inherited=true;editor.moveGroupByKeyboard(group,{key:'ArrowDown',preventDefault(){throw Error('inherited move')}})
  assert.equal(editor.groups.value[0],group)
  group.inherited=false;fixture.props.context.readonly=true
  editor.moveGroupByKeyboard(group,{key:'ArrowDown',preventDefault(){throw Error('readonly move')}})
  assert.equal(editor.groups.value[0],group)
})
test('save shortcuts accept a field teleported out of the editor root before the host saves',async t=>{
  const saved=[],fixture=mountEditor([row('a')],{},()=>saved.push(fixture.editor.rows.value[0].name));t.after(fixture.dispose);await flush()
  let blurred=0
  const input={blur(){blurred++;void vue.nextTick(()=>{fixture.editor.rows.value[0].name='Popup draft'})}}
  fixture.editor.root.value=vue.markRaw({ownerDocument:{activeElement:input},contains:()=>false})
  await fixture.editor.onKeydown({key:'s',ctrlKey:true,preventDefault(){},stopPropagation(){},composedPath:()=>[input]})
  assert.equal(blurred,1);assert.deepEqual(saved,['Popup draft'])
})
test('drafts survive switching, failed validation and parent acknowledgements; scope changes isolate them',async t=>{
  const fixture=mountEditor([row('a'),row('b')]);t.after(fixture.dispose);await flush()
  const editor=fixture.editor,item=editor.rows.value[0]
  editor.open(item);item.name='';await flush()
  editor.open(editor.rows.value[1]);await flush()
  assert.equal(editor.rows.value[0],item)
  assert.equal(editor.rows.value[0].name,'')
  assert.equal(editor.dirty.value,true)
  assert.equal(await editor.validate(),false)
  assert.equal(editor.active.value,editor.keyFor(item))
  item.name='Fixed';await flush()
  assert.ok(await editor.validate())
  assert.equal(editor.dirty.value,true,'validation does not mark failed or pending saves accepted')
  editor.accept();assert.equal(editor.dirty.value,false)
  fixture.props.context.scope='product:two:properties';fixture.props.dataSource=[row('other')];await flush()
  assert.deepEqual(editor.rows.value.map(item=>item.id),['other'])
  assert.equal(editor.active.value,'');assert.equal(editor.visited.value.size,0)
})
test('grouping interleaved source rows does not create a false dirty draft or external-update conflict',async t=>{
  const original=[row('a','one'),row('b','two'),row('c','one')]
  const fixture=mountEditor(original);t.after(fixture.dispose);await flush()
  assert.equal(fixture.editor.dirty.value,false)
  fixture.props.dataSource=structuredClone(original);await flush()
  assert.equal(fixture.editor.incoming.value,undefined)
  fixture.editor.open(fixture.editor.rows.value[0]);await flush()
  assert.equal(fixture.editor.dirty.value,false)
})
test('a host that clones draft echoes cannot mark an unsaved model as saved',async t=>{
  const fixture=mountEditor([row('a')]);t.after(fixture.dispose);await flush()
  const item=fixture.editor.rows.value[0];item.name='Draft';await flush()
  fixture.props.dataSource=structuredClone(vue.toRaw(fixture.props.dataSource));await flush()
  assert.equal(fixture.editor.rows.value[0],item)
  assert.equal(fixture.editor.dirty.value,true)
  assert.equal(fixture.editor.incoming.value,undefined)
  fixture.editor.accept();assert.equal(fixture.editor.dirty.value,false)
})
test('real identifier rules accept interleaved groups before any edit and still reject duplicate IDs',async t=>{
  const columns=compile('../views/device/components/Metadata/Base/columns.tsx',{
    '../../../../../api/instance':{},'lodash-es':lodash,'@jetlinks-web-core/utils/comm':{onlyMessage(){}},
    '../../../../../components/Metadata/consts':metadataConsts,'../../../../../components/Metadata/context':metadataContext,
    '@jetlinks-web-core/locales':{global:{t:key=>key,locale:vue.ref('zh')}},
  },{ref:vue.ref,watch:vue.watch,computed:vue.computed,provide:vue.provide,inject:vue.inject})
  const fixture=mountEditor([row('a','one'),row('b','two'),row('c','one')]);t.after(fixture.dispose)
  const scope=vue.effectScope();t.after(()=>scope.stop())
  fixture.props.columns=scope.run(()=>columns.useColumns(vue.toRef(fixture.props,'dataSource'),'properties','product',vue.ref({}),vue.ref({}))).columns.value
  await flush();assert.ok(await fixture.editor.validate())
  fixture.editor.rows.value[1].id='a';await flush();assert.equal(await fixture.editor.validate(),false)
})
test('nested invalid drafts block global save, and external updates preserve local edits',async t=>{
  const fixture=mountEditor([row('a')]);t.after(fixture.dispose);await flush()
  const editor=fixture.editor,item=editor.rows.value[0]
  editor.register(editor.keyFor(item),async()=>{throw Error('Invalid nested row')})
  item.name='Draft';await flush()
  fixture.props.dataSource=[{...row('a'),name:'Remote'}];await flush()
  assert.equal(editor.rows.value[0].name,'Draft');assert.ok(editor.incoming.value)
  assert.equal(await editor.validate(),false)
  editor.discard();await flush();assert.equal(editor.rows.value[0].name,'Remote')
  const draft=editor.add();await flush();assert.equal(await editor.validate(),false,'new empty rows cannot be silently saved')
  assert.equal(editor.active.value,editor.keyFor(editor.rows.value.at(-1)),'new rows must use the same identity before and after becoming reactive')
  draft.id='new';draft.name='New';await flush();assert.ok(await editor.validate())
})
test('star, group rename and keyboard move operate on shared drafts and never inherited definitions',async t=>{
  const fixture=mountEditor([row('a','one'),row('b','two')]);t.after(fixture.dispose);await flush()
  const editor=fixture.editor,item=editor.rows.value[0]
  editor.star(item);assert.equal(item.expands.isKeyMetric,true)
  editor.renameGroup(editor.groups.value[0],'Environment',{groupName:{en:'Environment'}})
  assert.equal(item.expands.groupName,'Environment')
  editor.moveByKeyboard(item,{key:'ArrowRight',preventDefault(){}});await flush()
  assert.equal(item.expands.groupId,'two')
  fixture.props.context.readonly=true;await flush();editor.star(item)
  assert.equal(item.expands.isKeyMetric,true)
})
test('import remains an unsaved draft, and discard synchronizes the original model back to the host',async t=>{
  const fixture=mountEditor([row('a')]);t.after(fixture.dispose);await flush()
  fixture.editor.replace([row('imported')]);await flush()
  assert.equal(fixture.editor.dirty.value,true)
  assert.equal(fixture.props.dataSource[0].id,'imported')
  fixture.editor.discard();await flush()
  assert.equal(fixture.editor.dirty.value,false)
  assert.equal(fixture.props.dataSource[0].id,'a')
})
test('save candidates never mutate live metadata; device serialization preserves root extensions',async()=>{
  let payload
  const metadata=compile('../views/device/components/Metadata/metadata.ts',{
    '../../../../api/product':{saveProductMetadata:async data=>({success:true,data})},
    '../../../../api/instance':{saveMetadata:async(id,value)=>{payload={id,value};return {success:false}}},'lodash-es':lodash,
  })
  const live={id:'device',metadata:JSON.stringify({properties:[row('a')],events:[{id:'alarm'}],expands:{custom:false},name:'Model'}),productMetadata:JSON.stringify({properties:[{id:'a'}],expands:{version:1}})}
  const before=structuredClone(live),items=[{...row('local'),sortsIndex:2},{...row('a'),sortsIndex:1}]
  const candidate=metadata.updateMetadata('properties',items,live)
  assert.deepEqual(live,before)
  await metadata.asyncUpdateMetadata('device',candidate)
  assert.deepEqual(live,before,'a rejected save must not advance the live baseline')
  assert.deepEqual(payload.value.properties.map(item=>item.id),['local'])
  assert.deepEqual(payload.value.events,[{id:'alarm'}]);assert.deepEqual(payload.value.expands,{custom:false});assert.equal(payload.value.name,'Model')
})
test('the save adapter retains failed drafts and edits made during a request, and rejects stale-scope replies',async t=>{
  const previousWindow=globalThis.window
  globalThis.window={addEventListener(){},removeEventListener(){}}
  const metadata=vue.ref([row('a')]),initial={id:'one',metadata:JSON.stringify({properties:[row('a')],expands:{keep:false}})}
  const updates=[],accepted=[],product=vue.reactive({current:initial,setCurrent(value){updates.push(value);this.current=value;metadata.value=JSON.parse(value.metadata).properties}})
  let request=async()=>({success:false}),authenticated=false,leaveGuard
  const dialogs=[]
  const module=compile('../views/device/components/Metadata/Base/hooks/useModelEditor.ts',{
    vue,'vue-router':{onBeforeRouteLeave(guard){leaveGuard=guard},onBeforeRouteUpdate(){}},'ant-design-vue':{Modal:{confirm(config){const dialog={config,closed:false,destroy(){this.closed=true}};dialogs.push(dialog);return dialog}}},
    'vue-i18n':{useI18n:()=>({t:key=>key})},'lodash-es':lodash,
    '@jetlinks-web/utils':{EventEmitter:{subscribe(){},unSubscribe(){},emit(){}},getToken:()=>authenticated,onlyMessage(){}},
    '@jetlinks-web-core/store':{useAuthStore:()=>({hasPermission:()=>true}),useMenuStore:()=>({})},
    '../../../../../../store/instance':{useInstanceStore:()=>({current:{}})},'../../../../../../store/product':{useProductStore:()=>product},
    '../../../../../../api/instance':{},'../../../../../../api/product':{},
    '../../metadata':{updateMetadata:(_kind,items,detail)=>({...detail,metadata:JSON.stringify({...JSON.parse(detail.metadata),properties:items})}),asyncUpdateMetadata:(_target,value)=>request(value)},
    './index':{useMetadata:(_target,kind)=>({data:kind==='tags'?vue.ref([]):metadata,noEdit:vue.ref({}),productNoEdit:vue.ref({})}),useOperateLimits:()=>({hasOperate:()=>false})},
    '../columns':{useColumns:()=>({columns:vue.ref([])}),useSaveUnit:()=>({unitOptions:vue.ref([])})},
    '../utils':{sourceType:[{value:'device',label:'Device'},{value:'manual',label:'Manual'}]},
    '@jetlinks-web-core/utils/utils':{isNoCommunity:true},
  })
  let adapter
  const view=createComponentRenderer(),app=view.renderer.createApp({setup(){adapter=module.useModelEditor({target:'product',type:'properties',permission:true,readonly:false});return()=>vue.h('div')}})
  app.mount(view.root)
  t.after(()=>{app.unmount();globalThis.window=previousWindow})
  adapter.dataSource.value[0].name='Draft'
  adapter.editor.value={validate:async()=>structuredClone(vue.toRaw(adapter.dataSource.value)),accept:value=>accepted.push(value),dirty:true}
  assert.equal(await adapter.save(),false);assert.equal(updates.length,0);assert.equal(adapter.dataSource.value[0].name,'Draft')
  let resolveRequest
  request=()=>new Promise(resolve=>{resolveRequest=resolve})
  const pending=adapter.save();await flush()
  adapter.dataSource.value[0].name='Further draft';resolveRequest({success:true});assert.equal(await pending,true);await flush()
  assert.equal(JSON.parse(product.current.metadata).properties[0].name,'Draft')
  assert.equal(adapter.dataSource.value[0].name,'Further draft')
  assert.equal(accepted[0][0].name,'Draft')
  const stale=adapter.save();await flush();product.current={id:'two',metadata:'{"properties":[]}'};resolveRequest({success:true})
  assert.equal(await stale,false);assert.equal(product.current.id,'two');assert.equal(updates.length,1)
  authenticated=true
  let transitions=0
  leaveGuard({}, {}, ()=>{assert.equal(dialogs.at(-1).closed,true,'close the overlay before accepting the route');transitions++})
  dialogs[0].config.onCancel(()=>{})
  assert.equal(dialogs[0].closed,true,'Ant Design supplies a close callback to a one-argument cancel handler')
  assert.equal(transitions,1)
  leaveGuard({}, {}, ()=>{transitions++})
  dialogs[1].config.onCancel({triggerCancel:true})
  assert.equal(dialogs[1].closed,true)
  assert.equal(transitions,1,'the close icon keeps the current editor')
})

test('property identifier column uses explicit required message instead of bare column title',async t=>{
  const columns=compile('../views/device/components/Metadata/Base/columns.tsx',{
    '../../../../../api/instance':{},'lodash-es':lodash,'@jetlinks-web-core/utils/comm':{onlyMessage(){}},
    '../../../../../components/Metadata/consts':metadataConsts,'../../../../../components/Metadata/context':metadataContext,
    '@jetlinks-web-core/locales':{global:{t:key=>key,locale:vue.ref('zh')}},
  },{ref:vue.ref,watch:vue.watch,computed:vue.computed,provide:vue.provide,inject:vue.inject})
  const fixture=mountEditor([{...row(''),name:''}]);t.after(fixture.dispose)
  const scope=vue.effectScope();t.after(()=>scope.stop())
  fixture.props.columns=scope.run(()=>columns.useColumns(vue.toRef(fixture.props,'dataSource'),'properties','product',vue.ref({}),vue.ref({}))).columns.value
  await flush()
  assert.equal(await fixture.editor.validate(),false)
  assert.equal(fixture.editor.errors.value['0-id'],'Base.Base.640395-9')
  assert.notEqual(fixture.editor.errors.value['0-id'],'Base.columns.448718-14')
  assert.equal(fixture.editor.errors.value['0-name'],'Base.columns.448718-19')
})

test('save adapter tracks 5-state saveStatus, rejects HTTP 200 success:false, coordinates device metrics and supports discardAll',async t=>{
  const previousWindow=globalThis.window
  globalThis.window={addEventListener(){},removeEventListener(){}}
  const prop=row('temp')
  const metadata=vue.ref([prop]),initial={id:'dev-1',productId:'prod-1',metadata:JSON.stringify({properties:[prop]})}
  const metricCalls=[],committed=[],accepted=[]
  let discarded=0
  const device=vue.reactive({current:initial,setCurrent(value){this.current=value;metadata.value=JSON.parse(value.metadata).properties}})
  let metadataResp=async()=>({success:false,status:200,message:'Metadata write failed'})
  let metricResp=async()=>({success:true})
  const module=compile('../views/device/components/Metadata/Base/hooks/useModelEditor.ts',{
    vue,'vue-router':{onBeforeRouteLeave(){},onBeforeRouteUpdate(){}},'ant-design-vue':{Modal:{confirm(){}}},
    'vue-i18n':{useI18n:()=>({t:key=>key})},'lodash-es':lodash,
    '@jetlinks-web/utils':{EventEmitter:{subscribe(){},unSubscribe(){},emit(){}},getToken:()=>false,onlyMessage(){}},
    '@jetlinks-web-core/store':{useAuthStore:()=>({hasPermission:()=>true}),useMenuStore:()=>({})},
    '../../../../../../store/instance':{useInstanceStore:()=>device},'../../../../../../store/product':{useProductStore:()=>({current:{}})},
    '../../../../../../api/instance':{saveMetric:async(id,propId,metrics)=>{metricCalls.push({id,propId,metrics});return metricResp()},saveDeviceVirtualProperty:async()=>({success:true})},
    '../../../../../../api/product':{saveProductVirtualProperty:async()=>({success:true})},
    '../../metadata':{updateMetadata:(_kind,items,detail)=>({...detail,metadata:JSON.stringify({...JSON.parse(detail.metadata),properties:items})}),asyncUpdateMetadata:(_target,value)=>metadataResp(value)},
    './index':{useMetadata:(_target,kind)=>({data:kind==='tags'?vue.ref([]):metadata,noEdit:vue.ref({}),productNoEdit:vue.ref({})}),useOperateLimits:()=>({hasOperate:()=>false})},
    '../columns':{useColumns:()=>({columns:vue.ref([])}),useSaveUnit:()=>({unitOptions:vue.ref([])})},
    '../utils':{sourceType:[{value:'device',label:'Device'},{value:'manual',label:'Manual'}]},
    '@jetlinks-web-core/utils/utils':{isNoCommunity:true},
  })
  let adapter
  const view=createComponentRenderer(),app=view.renderer.createApp({setup(){adapter=module.useModelEditor({target:'device',type:'properties',permission:true,readonly:false});return()=>vue.h('div')}})
  app.mount(view.root)
  t.after(()=>{app.unmount();globalThis.window=previousWindow})

  adapter.editor.value={
    validate:async()=>structuredClone(vue.toRaw(adapter.dataSource.value)),
    accept:value=>accepted.push(value),
    discard:()=>{discarded++},
    dirty:true,
    dirtyCount:1,
  }
  const metricsDraft=[{id:'hot',name:'Hot',value:60}]
  adapter.dataSource.value[0].expands.metrics=metricsDraft
  const unregister=adapter.registerDeviceMetrics({
    record:adapter.dataSource.value[0],
    isDirty:()=>true,
    getMetrics:()=>metricsDraft,
    onCommitted:saved=>committed.push(saved),
  })
  t.after(unregister)

  assert.equal(adapter.saveStatus.value,'idle')
  assert.equal(await adapter.save(),false,'HTTP 200 with success:false must fail')
  assert.equal(adapter.saveStatus.value,'error')
  assert.equal(adapter.saveError.value,'Metadata write failed')
  assert.equal(metricCalls.length,0)
  assert.equal(accepted.length,0)

  // Metadata succeeds, but saveMetric fails -> must stay in error and skip accept/onCommitted
  metadataResp=async()=>({success:true})
  metricResp=async()=>({success:false,message:'Metric API failed'})
  assert.equal(await adapter.save(),false)
  assert.equal(adapter.saveStatus.value,'error')
  assert.equal(adapter.saveError.value,'Metric API failed')
  assert.equal(metricCalls.length,1)
  assert.equal(committed.length,0)
  assert.equal(accepted.length,0)

  // Retry succeeds -> both metadata and metrics commit
  metricResp=async()=>({success:true})
  assert.equal(await adapter.save(),true)
  assert.equal(adapter.saveStatus.value,'saved')
  assert.equal(adapter.saveError.value,'')
  assert.equal(metricCalls.length,2)
  assert.deepEqual(committed,[metricsDraft])
  assert.equal(accepted.length,1)

  adapter.markEdited()
  assert.equal(adapter.saveStatus.value,'idle')

  adapter.saveError.value='Some error'
  adapter.saveStatus.value='error'
  adapter.discardAll()
  assert.equal(discarded,1)
  assert.equal(adapter.saveError.value,'')
  assert.equal(adapter.saveStatus.value,'idle')
})

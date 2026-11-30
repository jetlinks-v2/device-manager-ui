import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as vue from 'vue'
import * as lodash from 'lodash-es'
import Schema from 'async-validator'
import { createComponentRenderer, flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

function compile(path,dependencies,globals={}) {
  const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText
  const exports={}
  new Function('require','exports',...Object.keys(globals),code)(id=>{assert.ok(id in dependencies,`Missing test boundary: ${id}`);return dependencies[id]},exports,...Object.values(globals))
  return exports
}
const utils=compile('../components/Metadata/utils.ts',{'lodash-es':lodash})
const model=compile('../components/ThingModelEditor/model.ts',{'lodash-es':lodash,'../Metadata/utils':utils})
const defaults=compile('../components/Metadata/defaults.ts',{})
const context={target:'product',kind:'properties',scope:'product:one:properties',readonly:false,canAdd:true,canEditExisting:true,immutableIds:['a','b']}
const row=(id,group)=>({id,name:id,valueType:{type:'double',scale:0},expands:{source:'device',type:['report'],...(group?{groupId:group,groupName:group}:{}),custom:{zero:0,flag:false}}})

test('unit summaries use dictionary labels, refresh with late options and preserve custom units and zero precision',()=>{
  const value={type:'double',unit:'percent',scale:0},t=(key,values)=>`${key}:${values.value}`
  assert.deepEqual(model.modelTypeSummary(value,t),['percent','ThingModelEditor.scale:0'])
  assert.deepEqual(model.modelTypeSummary(value,t,[{value:'percent',label:'百分比 (%)'}]),['百分比 (%)','ThingModelEditor.scale:0'])
  assert.equal(value.unit,'percent','display labels must not replace stored unit IDs')
  assert.equal(model.modelTypeSummary({...value,unit:'custom/s'},t,[{value:'percent',label:'%'}])[0],'custom/s')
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
const editorModule=compile('../components/ThingModelEditor/useThingModelEditor.ts',{
  vue,'@vueuse/core':{useElementSize:()=>({width:vue.ref(1200)}),useFullscreen:()=>({isFullscreen:vue.ref(false),toggle(){}})},
  'lodash-es':lodash,'async-validator':Schema.default||Schema,'../Metadata/utils':utils,
  '../Metadata/context':{useFormContext:()=>{}},'../Metadata/consts':{},
  '../Metadata/defaults':defaults,'./model':model,
  './types':{MODEL_TYPE_DRAFTS:Symbol('test-type-drafts')},
})
function mountEditor(items,customContext={}){
  const props=vue.reactive({dataSource:items,context:{...context,...customContext},columns:[{dataIndex:'id',title:'Identifier',form:{required:true,rules:[{pattern:/^\w+$/}]}},{dataIndex:'name',form:{rules:[{required:true,message:'Name is required'}]}}]})
  const events=[];let editor
  const view=createComponentRenderer(),app=view.renderer.createApp({setup(){editor=editorModule.useThingModelEditor(props,{update:value=>{props.dataSource=value;events.push(value)},change(){}});return()=>vue.h('div')}})
  app.mount(view.root)
  return {props,events,get editor(){return editor},dispose:()=>app.unmount()}
}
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
  let request=async()=>({success:false})
  const module=compile('../views/device/components/Metadata/Base/hooks/useModelEditor.ts',{
    vue,'vue-router':{onBeforeRouteLeave(){},onBeforeRouteUpdate(){}},'ant-design-vue':{Modal:{}},
    'vue-i18n':{useI18n:()=>({t:key=>key})},'lodash-es':lodash,
    '@jetlinks-web/utils':{EventEmitter:{subscribe(){},unSubscribe(){},emit(){}},getToken:()=>false,onlyMessage(){}},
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
})

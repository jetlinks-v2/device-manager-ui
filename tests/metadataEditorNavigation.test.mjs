import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import {createComponentLoader,createComponentRenderer,walk,flush,passthrough} from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

const path=value=>fileURLToPath(new URL(value,import.meta.url))

test('disabled layers cannot open empty popovers from validation and close when their structure is no longer available',async t=>{
  const Teleport=vue.defineComponent({setup:(_, {slots})=>()=>vue.h('portal',slots.default?.())})
  const load=createComponentLoader({vue:{...vue,Teleport,Transition:passthrough('transition')}})
  const {createMetadataEditorNavigation,METADATA_EDITOR_NAVIGATION}=load(path('../../../jetlinks-web-core/src/components/Metadata/components/editorNavigation.ts'))
  const Layer=load(path('../../../jetlinks-web-core/src/components/Metadata/components/EditorLayer.vue')).default
  const navigation=createMetadataEditorNavigation(),layer=vue.ref(),disabled=vue.ref(true),view=createComponentRenderer()
  const app=view.renderer.createApp({setup(){vue.provide(METADATA_EDITOR_NAVIGATION,navigation);return()=>vue.h(Layer,{ref:layer,label:'Property',disabled:disabled.value},()=>vue.h('input'))}})
  app.component('AIcon',passthrough('icon'));app.mount(view.root);t.after(()=>app.unmount())
  for(const node of walk(view.root,()=>true))node.getClientRects=()=>[]
  layer.value.open();layer.value.enter();layer.value.reveal();assert.equal(navigation.current.value,undefined)
  disabled.value=false;await flush();for(const node of walk(view.root,()=>true))node.getClientRects=()=>[];layer.value.open();await flush();assert.equal(navigation.current.value.label(),'Property')
  disabled.value=true;await flush();assert.equal(navigation.current.value,undefined)
})

test('returning to a parent branch restores its scroll position',async()=>{
  const {createMetadataEditorNavigation}=createComponentLoader()(path('../../../jetlinks-web-core/src/components/Metadata/components/editorNavigation.ts'))
  const navigation=createMetadataEditorNavigation(),root={id:'root',label:()=> 'Root',validate:async()=>true},child={id:'child',parent:root,label:()=> 'Child',validate:async()=>true}
  navigation.target.value={scrollTop:0}
  navigation.show(root);await flush();navigation.target.value.scrollTop=180
  navigation.show(child);await flush();assert.equal(navigation.target.value.scrollTop,0)
  navigation.target.value.scrollTop=40;navigation.back();await flush();assert.equal(navigation.target.value.scrollTop,180)
  let restored=0
  child.trigger=()=>({isConnected:true,focus(){restored++}})
  const grandchild={id:'grandchild',parent:child,label:()=> 'Nested',validate:async()=>true}
  navigation.show(grandchild);await flush();navigation.returnTo(root);await flush()
  assert.equal(navigation.target.value.scrollTop,180);assert.equal(restored,1,'breadcrumb returns restore the entry used to enter the child of the chosen ancestor')
})

test('a returning object stays in the outgoing stack until its leave transition finishes without rebuilding controls',async t=>{
  const Teleport=vue.defineComponent({setup:(_, {slots})=>()=>vue.h('portal',slots.default?.())})
  const Transition=vue.defineComponent({props:['css'],emits:['after-leave'],setup:(props,{slots,emit})=>()=>vue.h('transition',{css:props.css,onExit:()=>emit('after-leave')},slots.default?.())})
  const load=createComponentLoader({vue:{...vue,Teleport,Transition}})
  const {createMetadataEditorNavigation,METADATA_EDITOR_NAVIGATION}=load(path('../../../jetlinks-web-core/src/components/Metadata/components/editorNavigation.ts'))
  const Layer=load(path('../../../jetlinks-web-core/src/components/Metadata/components/EditorLayer.vue')).default,navigation=createMetadataEditorNavigation(),root=vue.ref(),child=vue.ref(),view=createComponentRenderer()
  navigation.target.value={scrollTop:0}
  const app=view.renderer.createApp({setup(){vue.provide(METADATA_EDITOR_NAVIGATION,navigation);return()=>vue.h(Layer,{ref:root,label:'Result'},()=>vue.h(Layer,{ref:child,label:'Payload',inline:true},()=>vue.h('input',{id:'draft-input',value:'draft'})))}})
  app.component('AIcon',passthrough('icon'));app.mount(view.root);t.after(()=>app.unmount())
  for(const node of walk(view.root,()=>true))node.getClientRects=()=>[]
  const input=walk(view.root,node=>node.props.id==='draft-input')[0]
  root.value.open();await flush();child.value.enter();await flush()
  const entry=navigation.current.value;assert.equal(entry.inline,false)
  navigation.back();await flush();assert.equal(entry.inline,false,'do not teleport the child back before it visibly slides out')
  const transition=walk(view.root,node=>node.props['data-editor-layer']===entry.id)[0].parent
  assert.equal(transition.props.css,true);transition.props.onExit();await flush();assert.equal(entry.inline,true)
  assert.equal(walk(view.root,node=>node.props.id==='draft-input')[0],input)
})

test('the shared popover names the current object, returns to its named parent and keeps the source frame height',async t=>{
  const Surface=vue.defineComponent({setup:(_, {slots,expose})=>{expose({ready:false});return()=>vue.h('surface',[slots.display?.(),slots.default?.()])}})
  const load=createComponentLoader({'vue-i18n':{useI18n:()=>({t:(key,params)=>params?.name||key})},'@jetlinks-web-core/components/InlineEditSurface':{default:Surface,useEditorDismiss(){},__esModule:true}})
  const {createMetadataEditorNavigation,METADATA_EDITOR_NAVIGATION}=load(path('../../../jetlinks-web-core/src/components/Metadata/components/editorNavigation.ts'))
  const Popover=load(path('../../../jetlinks-web-core/src/components/Metadata/components/EditorPopover.vue')).default,navigation=createMetadataEditorNavigation(),view=createComponentRenderer()
  const name=vue.ref('Payload')
  const root={id:'root',label:()=> 'Result',validate:async()=>true},child={id:'child',parent:root,label:()=>name.value,validate:async()=>true},nested={id:'nested',parent:child,label:()=> 'Extra',validate:async()=>true}
  const app=view.renderer.createApp({setup(){vue.provide(METADATA_EDITOR_NAVIGATION,navigation);return()=>vue.h(Popover,{context:'Query'})}})
  for(const name of ['AIcon','a-tooltip','a-button','a-dropdown','a-menu','a-menu-item'])app.component(name,passthrough(name))
  app.mount(view.root);t.after(()=>app.unmount())
  let height=420
  const frame=walk(view.root,node=>String(node.props.class).includes('metadata-editor-popover'))[0]
  const back=()=>walk(view.root,node=>node.props.class==='metadata-editor-back')[0]
  const parents=()=>walk(view.root,node=>node.props.class==='metadata-editor-parent')
  const title=()=>walk(view.root,node=>node.type==='strong')[0]
  const text=node=>walk(node,item=>item.type!=='#comment').map(item=>item.text).join(' ')
  frame.getBoundingClientRect=()=>({height})
  navigation.show(root);await flush();assert.equal(frame.props.style.height,undefined)
  assert.equal(back(),undefined);assert.match(text(title()),/Query.*Result/)
  assert.equal(parents().length,0)
  navigation.show(child);await flush();assert.equal(frame.props.style.height,'420px')
  assert.equal(back().props['aria-label'],'Result');assert.equal(text(title()).trim(),'Payload')
  assert.deepEqual(parents().map(node=>node.props['aria-label']),['Result'])
  name.value='Video payload';await flush();assert.equal(text(title()).trim(),'Video payload','the heading tracks the same edited field identity')
  height=200;navigation.show(nested);await flush();assert.equal(frame.props.style.height,'420px')
  assert.equal(back().props['aria-label'],'Video payload');assert.equal(text(title()).trim(),'Extra')
  assert.deepEqual(parents().map(node=>node.props['aria-label']),['Result','Video payload'])
  const deep={id:'deep',parent:nested,label:()=> 'Deep',validate:async()=>true}
  navigation.show(deep);await flush();assert.deepEqual(parents().map(node=>node.props['aria-label']),['Video payload','Extra'],'only the two nearest parent edges are rendered')
  parents()[0].props.onClick();await flush();assert.equal(navigation.layer.value,child);assert.equal(navigation.direction.value,'back')
  navigation.returnTo(root);await flush();assert.equal(frame.props.style.height,'420px')
  navigation.close();await flush();assert.equal(frame.props.style.height,undefined)
  height=300;navigation.show(root);await flush();navigation.show(child);await flush();assert.equal(frame.props.style.height,'300px')
})

test('entering structure focuses child fields or the empty add action, while validation errors retain priority',async()=>{
  const {createMetadataEditorNavigation}=createComponentLoader()(path('../../../jetlinks-web-core/src/components/Metadata/components/editorNavigation.ts'))
  const navigation=createMetadataEditorNavigation(),focused=[]
  let empty=false,invalid=false
  const element={getClientRects:()=>[{}],querySelector:selector=>{
    const name=selector.includes('aria-invalid')?(invalid?'error':undefined):selector.includes('data-metadata-fields')?(empty?'add-child':'child-summary'):'parent-name'
    return name?{focus(){focused.push(name)}}:null
  }}
  const entry={id:'payload',label:()=> 'Payload',validate:async()=>true,focusTarget:'fields',element}
  navigation.show(entry);await flush();assert.equal(focused.at(-1),'child-summary')
  empty=true;navigation.focus();await flush();assert.equal(focused.at(-1),'add-child')
  invalid=true;navigation.focus();await flush();assert.equal(focused.at(-1),'error')
  invalid=false;entry.focusTarget=undefined;navigation.focus();await flush();assert.equal(focused.at(-1),'parent-name','explicit identity editing retains the normal input focus')
})

test('layer completion keeps invalid fields open and cannot close a later editor',async()=>{
  const {createMetadataEditorNavigation}=createComponentLoader()(path('../../../jetlinks-web-core/src/components/Metadata/components/editorNavigation.ts'))
  const navigation=createMetadataEditorNavigation(),focused=[]
  const element={getClientRects:()=>[{}],querySelector:selector=>({focus:()=>focused.push(selector)})}
  const root={id:'inputs',label:()=> 'Inputs',validate:async()=>true,element}
  let valid=false,release
  const child={id:'target',parent:root,label:()=> 'Target',validate:async()=>valid,element}
  navigation.show(child);await flush()
  assert.deepEqual(navigation.path.value,[root,child])
  await navigation.finish();assert.equal(navigation.current.value,child)
  assert.match(focused.at(-1),/ant-form-item-has-error/)
  valid=true;await navigation.finish();assert.equal(navigation.current.value,root,'nested completion returns to the containing object')
  await navigation.finish();assert.equal(navigation.current.value,undefined,'root completion closes the bubble')
  root.validate=()=>new Promise(resolve=>release=resolve)
  navigation.show(root)
  const completing=navigation.finish();navigation.show(child);release(true);await completing
  assert.equal(navigation.current.value,child,'late validation must not close the next layer')
  root.validate=async()=>{navigation.show(child);throw Error('Nested error')}
  navigation.show(root);await navigation.finish();assert.equal(navigation.current.value,child)
  navigation.back();await flush();assert.equal(navigation.current.value,root)
  let sourceFocused=0
  child.trigger=()=>({isConnected:true,focus:()=>sourceFocused++})
  navigation.show(child);navigation.back();await flush();assert.equal(sourceFocused,1,'a remounted inline trigger is resolved after rendering the parent')
  let restored=0
  navigation.anchor.value={isConnected:true,focus:()=>restored++}
  navigation.back();await flush();assert.equal(navigation.current.value,undefined);assert.equal(restored,1)
})

test('completion validates the displayed object, including siblings of the inline selection',async()=>{
  const {createMetadataEditorNavigation}=createComponentLoader()(path('../../../jetlinks-web-core/src/components/Metadata/components/editorNavigation.ts'))
  const navigation=createMetadataEditorNavigation(),calls=[]
  let valid=false,release
  const root={id:'root',label:()=> 'Result',validate:async()=>{calls.push('root');return valid}}
  const object={id:'object',parent:root,label:()=> 'Video',validate:async()=>{calls.push('object');return valid}}
  const leaf={id:'width',parent:object,inline:true,label:()=> 'Width',validate:async()=>{calls.push('leaf');return true}}
  navigation.show(leaf);await navigation.finish()
  assert.deepEqual(calls,['object']);assert.equal(navigation.current.value,leaf,'a valid leaf must not bypass its invalid sibling')
  valid=true;await navigation.finish();assert.equal(navigation.current.value,root)
  navigation.show(leaf);object.validate=()=>new Promise(resolve=>release=resolve)
  const finishing=navigation.finish();navigation.show(object);release(true);await finishing
  assert.equal(navigation.current.value,object,'late completion must not navigate after the selection has changed in the same layer')
})

test('object identity always reopens inline and only the explicit structure entry adds a layer',async t=>{
  const Teleport=vue.defineComponent({setup:(_, {slots})=>()=>vue.h('portal',slots.default?.())})
  const load=createComponentLoader({vue:{...vue,Teleport,Transition:passthrough('transition')}})
  const {createMetadataEditorNavigation,METADATA_EDITOR_NAVIGATION}=load(path('../../../jetlinks-web-core/src/components/Metadata/components/editorNavigation.ts'))
  const Layer=load(path('../../../jetlinks-web-core/src/components/Metadata/components/EditorLayer.vue')).default
  const navigation=createMetadataEditorNavigation(),root=vue.ref(),object=vue.ref(),view=createComponentRenderer()
  const app=view.renderer.createApp({setup(){vue.provide(METADATA_EDITOR_NAVIGATION,navigation);return()=>vue.h(Layer,{ref:root,label:'Result'},()=>vue.h(Layer,{ref:object,label:'Video',inline:true},()=>vue.h('input',{value:'draft'})))}})
  app.component('AIcon',passthrough('icon'));app.mount(view.root);t.after(()=>app.unmount())
  for(const node of walk(view.root,()=>true))node.getClientRects=()=>[]
  root.value.open();object.value.open();await flush()
  assert.deepEqual(navigation.layers.value.map(entry=>entry.label()),['Result'])
  object.value.enter();await flush();assert.deepEqual(navigation.layers.value.map(entry=>entry.label()),['Result','Video'])
  object.value.open();await flush();assert.deepEqual(navigation.layers.value.map(entry=>entry.label()),['Result','Video'],'validation reopening the selected object keeps its current layer')
  navigation.backLayer();object.value.open();await flush()
  assert.equal(navigation.current.value.inline,true);assert.deepEqual(navigation.layers.value.map(entry=>entry.label()),['Result'])
})

test('error navigation retains the selected tree placement and reveals previously hidden object parents',async t=>{
  const Teleport=vue.defineComponent({setup:(_, {slots})=>()=>vue.h('portal',slots.default?.())})
  const load=createComponentLoader({vue:{...vue,Teleport,Transition:passthrough('transition')}})
  const {createMetadataEditorNavigation,METADATA_EDITOR_NAVIGATION}=load(path('../../../jetlinks-web-core/src/components/Metadata/components/editorNavigation.ts'))
  const Layer=load(path('../../../jetlinks-web-core/src/components/Metadata/components/EditorLayer.vue')).default
  const navigation=createMetadataEditorNavigation(),root=vue.ref(),object=vue.ref(),first=vue.ref(),second=vue.ref(),view=createComponentRenderer()
  const app=view.renderer.createApp({setup(){vue.provide(METADATA_EDITOR_NAVIGATION,navigation);return()=>vue.h(Layer,{ref:root,label:'Result'},()=>vue.h(Layer,{ref:object,label:'Video',inline:true},()=>[vue.h(Layer,{ref:first,label:'Width',inline:true},()=>vue.h('input')),vue.h(Layer,{ref:second,label:'Height',inline:true},()=>vue.h('input'))]))}})
  app.component('AIcon',passthrough('icon'));app.mount(view.root);t.after(()=>app.unmount())
  for(const node of walk(view.root,()=>true))node.getClientRects=()=>[]
  root.value.open();await flush()
  const placement={target:{},parent:navigation.layer.value}
  first.value.open(placement);await flush();first.value.open();await flush()
  assert.equal(navigation.current.value.inlineTarget,placement.target)
  assert.deepEqual(navigation.layers.value.map(entry=>entry.label()),['Result'],'validation of the current tree field stays in place')
  const hiddenObject=navigation.path.value[1]
  assert.equal(walk(view.root,node=>node.props['data-editor-layer']===hiddenObject.id)[0].props['aria-hidden'],true,'a tree field must not replace the ancestor summary that owns its mount target')
  second.value.open();await flush()
  assert.deepEqual(navigation.layers.value.map(entry=>entry.label()),['Result','Video'],'a different hidden error reveals its real object parent')
})

test('real layer wrappers retain editor instances, preserve a revealed descendant and clear navigation on unmount',async t=>{
  const Teleport=vue.defineComponent({setup:(_, {slots})=>()=>vue.h('portal',slots.default?.())})
  const load=createComponentLoader({vue:{...vue,Teleport,Transition:passthrough('transition')}})
  const {createMetadataEditorNavigation,METADATA_EDITOR_NAVIGATION}=load(path('../../../jetlinks-web-core/src/components/Metadata/components/editorNavigation.ts'))
  const Layer=load(path('../../../jetlinks-web-core/src/components/Metadata/components/EditorLayer.vue')).default
  const navigation=createMetadataEditorNavigation(),root=vue.ref(),child=vue.ref(),view=createComponentRenderer()
  let mounts=0
  const Field=vue.defineComponent({setup(){mounts++;return()=>vue.h('input',{value:'draft'})}})
  const app=view.renderer.createApp({setup(){vue.provide(METADATA_EDITOR_NAVIGATION,navigation);return()=>vue.h(Layer,{ref:root,label:'Inputs'},()=>[vue.h(Field),vue.h(Layer,{ref:child,label:'Target'},()=>vue.h(Field))])}})
  app.component('AIcon',passthrough('icon'));app.mount(view.root)
  t.after(()=>{app.unmount();assert.equal(navigation.current.value,undefined)})
  await flush()
  for(const node of walk(view.root,()=>true))node.getClientRects=()=>[]
  const fields=walk(view.root,node=>node.type==='input')
  root.value.open();await flush();child.value.open();await flush()
  assert.deepEqual(navigation.path.value.map(entry=>entry.label()),['Inputs','Target'])
  root.value.reveal();assert.equal(navigation.current.value.label(),'Target','outer error handling must keep the invalid descendant visible')
  const placement={target:{},parent:navigation.layers.value[0]}
  child.value.open(placement);child.value.open();await flush()
  assert.equal(navigation.current.value.inlineTarget,placement.target,'validation reopening the current field preserves its inline placement')
  navigation.back();navigation.close(false);root.value.open();child.value.open();await flush()
  assert.equal(mounts,2);assert.deepEqual(walk(view.root,node=>node.type==='input'),fields)
})

test('inline selection preserves its displayed parent and scroll, while object navigation has a reversible direction',async()=>{
  const {createMetadataEditorNavigation}=createComponentLoader()(path('../../../jetlinks-web-core/src/components/Metadata/components/editorNavigation.ts'))
  const navigation=createMetadataEditorNavigation(),root={id:'root',label:()=> 'Result',validate:async()=>true},object={id:'object',parent:root,label:()=> 'Video',validate:async()=>true}
  const leaf=vue.shallowReactive({id:'width',parent:object,inline:true,viewParent:root,label:()=> 'Width',validate:async()=>true})
  navigation.target.value={scrollTop:0}
  navigation.show(root);await flush();navigation.target.value.scrollTop=150
  navigation.show(leaf);await flush()
  assert.equal(navigation.layer.value,root);assert.equal(navigation.target.value.scrollTop,150)
  assert.deepEqual(navigation.layers.value,[root]);assert.deepEqual(navigation.path.value,[root,object,leaf])
  navigation.back();assert.equal(navigation.current.value,root)
  navigation.show(object);await flush();assert.equal(navigation.direction.value,'forward');assert.equal(navigation.target.value.scrollTop,0)
  navigation.backLayer();await flush();assert.equal(navigation.direction.value,'back');assert.equal(navigation.target.value.scrollTop,150)
  navigation.show(leaf);leaf.inline=false;await flush();assert.equal(navigation.layer.value,leaf)
  assert.deepEqual(navigation.layers.value,[root,leaf])
  leaf.inline=true;await flush();assert.equal(navigation.layer.value,root);assert.equal(navigation.direction.value,'back')
})

test('inline motion cancels rapid replacements and respects reduced motion',async t=>{
  const {useEditorLayerMotion}=createComponentLoader()(path('../../../jetlinks-web-core/src/components/Metadata/components/useEditorLayerMotion.ts'))
  const active=vue.ref(false),animations=[],view=createComponentRenderer()
  let height=40,reduced=false,cancelled=0
  const element={isConnected:true,ownerDocument:{defaultView:{matchMedia:()=>({matches:reduced})}},getBoundingClientRect:()=>({height}),animate:(frames,options)=>{animations.push({frames,options});return{cancel(){cancelled++}}}}
  const app=view.renderer.createApp({setup(){useEditorLayerMotion(active,()=>element);return()=>vue.h('div')}})
  app.mount(view.root);t.after(()=>app.unmount())
  active.value=true;await vue.nextTick();height=160;await flush()
  assert.equal(animations.length,1);assert.equal(animations[0].options.duration,180)
  active.value=false;await vue.nextTick();height=40;await flush();assert.equal(cancelled,1)
  reduced=true;active.value=true;await flush();assert.equal(animations.length,2)
})

test('the object path distinguishes the current object from return destinations',async t=>{
  const load=createComponentLoader({'vue-i18n':{useI18n:()=>({t:(key,params)=>params?.name||key})}})
  const Path=load(path('../../../jetlinks-web-core/src/components/Metadata/components/EditorPath.vue')).default
  const entries=['Result','Video','Resolution'].map(id=>({id,label:()=>id,validate:async()=>true})),selected=[],view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Path,{entries,onNavigate:entry=>selected.push(entry)})})
  for(const [name,tag]of Object.entries({'a-dropdown':'dropdown','a-menu':'menu','a-menu-item':'menuitem',AIcon:'icon'}))app.component(name,passthrough(tag))
  app.mount(view.root);t.after(()=>app.unmount())
  assert.equal(walk(view.root,node=>node.props['aria-current']==='location').length,2,'full and compact paths have a noninteractive current item')
  const buttons=walk(view.root,node=>node.type==='button'&&node.props.class==='metadata-path-parent')
  assert.ok(buttons.every(node=>node.props.title!=='Resolution'))
  buttons[0].props.onClick();assert.equal(selected[0],entries[0])
  assert.equal(walk(view.root,node=>node.type==='button'&&node.props.class==='metadata-path-overflow').length,1)
})

test('changing type retains the active inline position until explicitly entering the object',async t=>{
  const Teleport=vue.defineComponent({setup:(_, {slots})=>()=>vue.h('portal',slots.default?.())})
  const load=createComponentLoader({vue:{...vue,Teleport,Transition:passthrough('transition')}})
  const {createMetadataEditorNavigation,METADATA_EDITOR_NAVIGATION}=load(path('../../../jetlinks-web-core/src/components/Metadata/components/editorNavigation.ts'))
  const Layer=load(path('../../../jetlinks-web-core/src/components/Metadata/components/EditorLayer.vue')).default
  const navigation=createMetadataEditorNavigation(),root=vue.ref(),child=vue.ref(),simple=vue.ref(true),view=createComponentRenderer()
  const app=view.renderer.createApp({setup(){vue.provide(METADATA_EDITOR_NAVIGATION,navigation);return()=>vue.h(Layer,{ref:root,label:'Parameters'},()=>vue.h(Layer,{ref:child,label:'Payload',inline:simple.value},()=>vue.h('input',{value:'draft'})))}})
  app.component('AIcon',passthrough('icon'));app.mount(view.root);t.after(()=>app.unmount())
  for(const node of walk(view.root,()=>true))node.getClientRects=()=>[]
  root.value.open();child.value.open();await flush()
  assert.equal(navigation.layer.value.label(),'Parameters')
  simple.value=false;await flush()
  assert.equal(navigation.current.value.inline,true)
  assert.equal(navigation.layer.value.label(),'Parameters','selecting object does not navigate away from the row')
  const objectEntry=navigation.current.value
  navigation.show({id:'leaf',parent:objectEntry,inline:true,label:()=> 'Field',validate:async()=>true});await flush()
  assert.equal(navigation.layer.value.label(),'Parameters','editing a child must not promote its inline ancestor')
  navigation.back();await flush()
  child.value.enter();await flush();assert.equal(navigation.layer.value.label(),'Payload')
  navigation.backLayer();await flush();assert.equal(navigation.current.value.label(),'Parameters')
  child.value.open();await flush();assert.equal(navigation.layer.value.label(),'Payload','explicitly reopening an object uses its own layer')
  simple.value=true;await flush();assert.equal(navigation.layer.value.label(),'Payload','a type selection cannot demote the current layer either')
  navigation.backLayer();await flush();child.value.open();await flush()
  assert.equal(navigation.current.value.inline,true)
  assert.equal(navigation.layer.value.label(),'Parameters')
})

test('an explicitly entered object keeps its new child visible without duplicate parent summaries',async t=>{
  const Teleport=vue.defineComponent({setup:(_, {slots})=>()=>vue.h('portal',slots.default?.())})
  const load=createComponentLoader({vue:{...vue,Teleport,Transition:passthrough('transition')}})
  const {createMetadataEditorNavigation,METADATA_EDITOR_NAVIGATION}=load(path('../../../jetlinks-web-core/src/components/Metadata/components/editorNavigation.ts'))
  const Layer=load(path('../../../jetlinks-web-core/src/components/Metadata/components/EditorLayer.vue')).default
  const navigation=createMetadataEditorNavigation(),root=vue.ref(),parent=vue.ref(),child=vue.ref(),simple=vue.ref(true),view=createComponentRenderer()
  const app=view.renderer.createApp({setup(){vue.provide(METADATA_EDITOR_NAVIGATION,navigation);return()=>vue.h(Layer,{ref:root,label:'Inputs'},()=>vue.h(Layer,{ref:parent,label:'Payload',inline:simple.value},{display:()=>vue.h('button',{id:'parent-preview'}),default:()=>vue.h(Layer,{ref:child,label:'Child',inline:true},()=>vue.h('input',{id:'child-input',value:'draft'}))}))}})
  app.component('AIcon',passthrough('icon'));app.mount(view.root);t.after(()=>app.unmount())
  for(const node of walk(view.root,()=>true))node.getClientRects=()=>[]
  const input=walk(view.root,node=>node.props.id==='child-input')[0]
  root.value.open();parent.value.open();simple.value=false;await flush();parent.value.enter();child.value.open();await flush()
  assert.equal(navigation.layer.value.label(),'Payload')
  for(const entry of [navigation.layer.value,navigation.current.value])assert.notEqual(walk(view.root,node=>node.props['data-editor-layer']===entry.id)[0].props['aria-hidden'],true,'the active object and child layers remain visible')
  const visible=node=>{for(let current=node;current;current=current.parent)if(current.props?.['aria-hidden']===true)return false;return true}
  assert.equal(walk(view.root,node=>node.props.id==='parent-preview').filter(visible).length,0,'the original summary remains only in the hidden parent layer')
  navigation.back();await flush()
  assert.equal(navigation.current.value.label(),'Payload')
  assert.equal(walk(view.root,node=>node.props.id==='child-input')[0],input,'returning retains the child editor and its draft')
})

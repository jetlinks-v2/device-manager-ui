import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import {createComponentLoader,createComponentRenderer,walk,flush,passthrough} from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
const path=value=>fileURLToPath(new URL(value,import.meta.url))
const field=id=>({id,name:id,valueType:{type:'double',scale:0},expands:{custom:false}})

test('tree discovery traverses array items and sibling ordering retains complete definitions',()=>{
  const {useFieldTree}=createComponentLoader()(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/useFieldTree.ts'))
  let rows=[{...field('items'),valueType:{type:'array',custom:0,elementType:{type:'array',elementType:{type:'object',properties:[field('a'),field('b')]}}}},field('other')]
  const tree=useFieldTree(()=>rows,next=>rows=next),source=rows[0]
  assert.deepEqual(tree.children(source).map(row=>row.id),['a','b'])
  assert.equal(tree.children(rows[1]),undefined)
  tree.toggle(source);assert.equal(tree.expanded.value.has(tree.keyFor(source)),true)
  const originalKey=tree.keyFor(source)
  tree.replaceChildren(source,[...tree.children(source)].reverse())
  assert.equal(tree.keyFor(rows[0]),originalKey)
  assert.equal(tree.expanded.value.has(tree.keyFor(rows[0])),true)
  assert.deepEqual(tree.children(rows[0]).map(row=>row.id),['b','a'])
  assert.equal(rows[0].valueType.custom,0);assert.equal(rows[0].expands.custom,false)
  assert.equal(tree.children(rows[0])[0].valueType.scale,0)
  tree.move(1,{key:'ArrowUp',preventDefault(){},stopPropagation(){}})
  assert.equal(rows[0].id,'other')
  const previous=rows;tree.move(0,{key:'ArrowUp',preventDefault(){},stopPropagation(){}});assert.equal(rows,previous)
})

test('a collapsed tree mounts summaries only and opens a deep field with its exact path',async t=>{
  const Draggable=vue.defineComponent({props:['modelValue'],emits:['update:modelValue'],setup:(props,{slots,emit})=>()=>vue.h('tree-list',{onDrop:value=>emit('update:modelValue',value)},slots.default?.())})
  const Summary=vue.defineComponent({props:['record'],emits:['edit'],setup:(props,{emit})=>()=>vue.h('button',{onClick:()=>emit('edit',undefined,'valueType')},props.record.id)})
  const load=createComponentLoader({'vue-i18n':{useI18n:()=>({t:key=>key,locale:vue.ref('zh')})},'vue-draggable-plus':{VueDraggable:Draggable},'./FieldSummary.vue':{default:Summary,__esModule:true}})
  const Tree=load(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/FieldTree.vue')).default
  const rows=vue.ref([{...field('root'),valueType:{type:'array',elementType:{type:'object',properties:Array.from({length:1000},(_,i)=>field(`child${i}`))}}}]),selected=[],view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Tree,{value:rows.value,kind:'functions',onEdit:(path,target,focus)=>selected.push({path,focus}),'onUpdate:value':value=>rows.value=value})})
  app.component('AIcon',passthrough('icon'));app.mount(view.root);t.after(()=>app.unmount())
  assert.equal(walk(view.root,node=>node.type==='button'&&node.text==='root').length,1)
  assert.equal(walk(view.root,node=>node.type==='button'&&node.text.startsWith('child')).length,0)
  walk(view.root,node=>node.type==='button'&&node.props['aria-expanded']===false)[0].props.onClick();await flush()
  assert.equal(walk(view.root,node=>node.type==='button'&&node.text.startsWith('child')).length,1000)
  walk(view.root,node=>node.type==='button'&&node.text==='child999')[0].props.onClick();assert.deepEqual(selected,[{path:[0,999],focus:'valueType'}])
  walk(view.root,node=>node.type==='button'&&node.props['aria-expanded']===true)[0].props.onClick();await flush()
  assert.equal(walk(view.root,node=>node.type==='button'&&node.text.startsWith('child')).length,0)
})

test('cloned field echoes and identifier edits retain tree identity without mixing reordered siblings',async()=>{
  const {useFieldTree}=createComponentLoader()(path('../../../jetlinks-web-core/src/components/Metadata/components/Object/useFieldTree.ts'))
  const rows=vue.ref([field('a'),field('b')]),tree=useFieldTree(()=>rows.value,next=>rows.value=next)
  const a=tree.keyFor(rows.value[0]),b=tree.keyFor(rows.value[1]);tree.toggle(rows.value[0])
  rows.value=structuredClone(vue.toRaw(rows.value));await flush()
  assert.equal(tree.keyFor(rows.value[0]),a);assert.equal(tree.expanded.value.has(a),true)
  rows.value=[{...rows.value[1]},{...rows.value[0]}];await flush()
  assert.deepEqual(rows.value.map(tree.keyFor),[b,a])
  rows.value=[{...rows.value[0],id:'renamed'},{...rows.value[1]}];await flush()
  assert.deepEqual(rows.value.map(tree.keyFor),[b,a])
  tree.reset();rows.value=[field('renamed'),field('a')];await flush()
  assert.ok(rows.value.every(row=>![a,b].includes(tree.keyFor(row))));assert.equal(tree.expanded.value.size,0)
})

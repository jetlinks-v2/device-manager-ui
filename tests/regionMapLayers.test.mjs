import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import test from 'node:test'
import { transformSync } from 'esbuild'
import * as vue from 'vue'
const root = resolve(import.meta.dirname, '..'), require = createRequire(import.meta.url)
function load(name, deps = {}) {
  const source = readFileSync(resolve(root, 'views/resources/Region/MapTool', name + '.ts'), 'utf8')
  const { code } = transformSync(source, { loader: 'ts', format: 'cjs' }), module = { exports: {} }
  new Function('require','module','exports',code)(id => deps[id] || require(id), module,module.exports)
  return module.exports
}
const geometry = load('regionGeoJson'), points = load('mapPoints'), viewport = load('mapViewport', { './mapPoints': points })
const { code } = transformSync(readFileSync(resolve(root,'../../jetlinks-web-core/src/utils/concurrency-control.ts'),'utf8'), { loader:'ts',format:'cjs' })
const controlModule = { exports:{} }; new Function('module','exports',code)(controlModule,controlModule.exports)
const renderer = vue.createRenderer({ createElement:()=>({children:[]}),createText:text=>({text}),createComment:()=>({}),insert:(child,parent)=>parent.children?.push(child),remove(){},setText(){},setElementText(){},parentNode:()=>null,nextSibling:()=>null,patchProp(){} })
function mount(scene, view, read) {
  const { useRegionMapLayers } = load('useRegionMapLayers', { vue, '../util': load('../util'), './regionGeoJson': geometry, './mapViewport': viewport,
    '@device-manager-ui/api/geo/map': { getAreaMap: read }, '@jetlinks-web-core/utils/concurrency-control': controlModule.exports })
  let state
  const visible = vue.ref(true), app=renderer.createApp({setup(){state=useRegionMapLayers(scene,view,visible);return()=>vue.h('div')}})
  app.mount({children:[]});return { state, visible, unmount:()=>app.unmount() }
}
const flush=async()=>{for(let i=0;i<30;i++){await Promise.resolve();await vue.nextTick()}}
const feature=(id,size=10,level=2)=>({type:'Feature',properties:{areaId:id,name:id,catalogLevel:level,expandable:level<4},geometry:{type:'Polygon',coordinates:[[[0,0],[size,0],[size,size],[0,size],[0,0]]]}})
const collection=features=>({type:'FeatureCollection',features})
const scene=children=>({area:{id:'country',name:'Country'},boundary:collection([feature('country',100,1)]),children:collection(children),unavailable:0})
const view=width=>({bounds:[0,0,width,width],width:800,height:600})
const response=children=>({success:true,result:{area:{},boundary:collection([]),children:collection(children),unavailable:[]}})

test('zoom loads visible province/city detail, preserves parent context and reuses adequate cached resolution',async()=>{
  const rootScene=vue.shallowRef(scene([feature('province')])),camera=vue.ref(view(100)),calls=[]
  const mounted=mount(rootScene,camera,async(id,width)=>{calls.push([id,width]);return response(id==='province'?[feature('city',1,3)]:[feature('county',.1,4)])})
  await flush();assert.equal(calls.length,0)
  camera.value=view(10);await flush();assert.deepEqual(calls.map(x=>x[0]),['province'])
  assert.deepEqual(mounted.state.features.value.map(x=>x.properties.areaId),['province','city'])
  assert.equal(mounted.state.features.value[0].properties.context,true)
  camera.value=view(2);await flush();assert.deepEqual(calls.map(x=>x[0]),['province','province','city'])
  assert.ok(mounted.state.features.value.some(x=>x.properties.areaId==='county'))
  camera.value=view(4);await flush();assert.ok(mounted.state.features.value.some(x=>x.properties.areaId==='county'),'hysteresis keeps detail at 200px')
  const count=calls.length
  camera.value=view(100);await flush();assert.deepEqual(mounted.state.features.value.map(x=>x.properties.areaId),['province'])
  camera.value=view(10);await flush();assert.equal(calls.length,count)
  assert.equal(rootScene.value.area.id,'country');assert.equal(rootScene.value.children.features.length,1)
  mounted.unmount()
})

test('the current outline appears before children and completed branches render without waiting for slower siblings',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const pending=[]
  const rootScene=vue.shallowRef(scene([feature('fast'),feature('slow')]))
  const mounted=mount(rootScene,vue.ref(view(10)),(id,_width,_signal,options)=>new Promise(resolve=>pending.push({id,resolve,options})))
  await flush()
  assert.deepEqual(pending[0].options,{boundary:false,bounds:[0,0,10,10]})
  pending.find(x=>x.id==='fast').resolve(response([feature('ready',.1,4)]))
  await flush();t.mock.timers.tick(50);await flush()
  assert.equal(mounted.state.loading.value,true)
  assert.ok(mounted.state.features.value.some(x=>x.properties.areaId==='ready'))
  assert.ok(mounted.state.features.value.some(x=>x.properties.areaId==='slow'))
  pending.find(x=>x.id==='slow').resolve(response([]));await flush()
  assert.equal(mounted.state.loading.value,false)
  mounted.unmount()
})

test('late detail responses cannot overwrite a newer coarse view; failures retain a usable parent',async()=>{
  const rootScene=vue.shallowRef(scene([feature('province')])),camera=vue.ref(view(10));let finish
  const mounted=mount(rootScene,camera,(_id,_width,signal)=>new Promise(resolve=>{finish={resolve,signal}}))
  await flush();camera.value=view(100);await flush();assert.equal(finish.signal.aborted,true)
  finish.resolve(response([feature('late',1,3)]));await flush()
  assert.deepEqual(mounted.state.features.value.map(x=>x.properties.areaId),['province'])
  mounted.unmount()
  const failed=mount(rootScene,vue.ref(view(10)),async()=>{throw Error('offline')})
  await flush();assert.equal(failed.state.failed.value,true);assert.equal(failed.state.features.value[0].properties.areaId,'province');failed.unmount()
})

test('boundary requests have bounded concurrency and a per-view budget; hiding boundaries cancels further reads',async()=>{
  let active=0,max=0,reads=0
  const mounted=mount(vue.shallowRef(scene(Array.from({length:20},(_,i)=>feature('province-'+i)))),vue.ref(view(10)),async()=>{
    active++;reads++;max=Math.max(max,active);await new Promise(resolve=>setTimeout(resolve,1));active--;return response([])
  })
  await new Promise(resolve=>setTimeout(resolve,40));await flush()
  assert.ok(max<=4);assert.equal(reads,12);assert.equal(mounted.state.limited.value,true)
  mounted.visible.value=false;await flush();assert.equal(reads,12);mounted.unmount()
})

test('viewport corners stay ordered and finite, and offscreen boundaries do not request detail',()=>{
  assert.deepEqual(viewport.viewportFromCorners([200,100],[-200,-100],800,600).bounds,[-180,-90,180,90])
  assert.equal(viewport.viewportFromCorners([NaN,0],[1,1],800,600),undefined)
  assert.equal(viewport.detailSize(feature('outside'),{bounds:[20,20,30,30],width:800,height:600}),0)
})

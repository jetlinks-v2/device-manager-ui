import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { createComponentLoader, createComponentRenderer, walk, passthrough } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

test('the existing function caller shows translated parameter help and accepts a parameterless definition without invoking a device', t => {
  const originalGlobals = new Map(['ref','computed','watch','useRoute'].map(key => [key,globalThis[key]]))
  Object.assign(globalThis,{ref:vue.ref,computed:vue.computed,watch:vue.watch,useRoute:()=>({params:{id:'fixture'}})})
  t.after(()=>{for(const [key,value] of originalGlobals)value===undefined?delete globalThis[key]:globalThis[key]=value})
  let invoked=0
  const locale=vue.ref('ja'),metadata={functions:[
    {id:'setTarget',name:'Set temperature',inputs:[{id:'target',name:'Target',description:'Target in Celsius',valueType:{type:'double'},expands:{i18nMessages:{name:{ja:'目標温度'},description:{ja:'摂氏で入力します'}}}}]},
    {id:'restart',name:'Restart'},
  ]}
  const load=createComponentLoader({
    'vue-router':{useRoute:()=>({params:{id:'fixture'}})},
    '../../../../../../store/instance':{useInstanceStore:()=>({detail:{metadata:JSON.stringify(metadata)}})},
    '../../../../../../api/instance':{execute:()=>{invoked++;throw Error('No device execution during help rendering')}},
    '@jetlinks-web/utils':{onlyMessage(){}},
    'vue-i18n':{useI18n:()=>({t:key=>key,locale})},
    '@jetlinks-web-core/components/I18n':{i18nText:(fallback,messages,language)=>messages?.[language]||fallback},
  })
  const Caller=load(fileURLToPath(new URL('../views/device/Instance/Detail/Function/components/Simple.vue',import.meta.url))).default
  const Table=vue.defineComponent({props:['dataSource'],setup:(props,{slots})=>()=>vue.h('parameters',props.dataSource.map((record,index)=>vue.h('parameter',slots.bodyCell?.({column:{dataIndex:'name'},record,index}))))})
  const view=createComponentRenderer(),app=view.renderer.createApp(Caller)
  app.component('a-table',Table)
  for(const name of ['a-space','a-tabs','a-tab-pane','a-tooltip','a-input-search','a-row','a-col','a-form','a-button','AIcon','j-ellipsis'])app.component(name,passthrough(name))
  app.config.globalProperties.$t=key=>key
  app.mount(view.root);t.after(()=>app.unmount())
  assert.ok(walk(view.root,node=>node.text==='目標温度').length)
  assert.equal(walk(view.root,node=>node.type==='a-tooltip'&&node.props.title==='摂氏で入力します').length,1)
  assert.equal(walk(view.root,node=>node.type==='button'&&node.props['aria-label']==='摂氏で入力します').length,1)
  assert.equal(walk(view.root,node=>node.type==='parameter').length,1)
  assert.equal(invoked,0)
})

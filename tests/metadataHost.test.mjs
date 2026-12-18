import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import {createComponentLoader,createComponentRenderer,walk,flush,passthrough} from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

test('retained model tabs mount one confirmed editor and do not save while changing categories',async t=>{
  const previous=Object.fromEntries(['computed','ref','provide'].map(name=>[name,globalThis[name]]))
  for(const name of Object.keys(previous))globalThis[name]=vue[name]
  t.after(()=>{for(const [name,value]of Object.entries(previous)){if(value===undefined)delete globalThis[name];else globalThis[name]=value}})
  const Body=vue.defineComponent({props:['type'],setup:props=>()=>vue.h('model-editor-body',{kind:props.type})})
  const Tabs=vue.defineComponent({setup:(_, {slots})=>()=>vue.h('retained-tab-shell',slots.default?.())})
  const pending=[]
  let writes=0
  const load=createComponentLoader({
    '@device-manager-ui/views/device/components/DeviceDetailTabs.vue':{default:Tabs,__esModule:true},
    './Base/Base.vue':{default:Body,__esModule:true},
    '../../../../store/instance':{useInstanceStore:()=>({current:{}})},
    '../../../../store/metadata':{useMetadataStore:()=>({set(){}})},
    '@jetlinks-web-core/store':{useAuthStore:()=>({hasPermission:()=>true})},
    '../../../../api/instance.js':{deleteMetadata:()=>{writes++}},
    '@jetlinks-web/utils':{EventEmitter:{emit(_name,confirm){pending.push(confirm)}}},
    'ant-design-vue':{message:{info(){}},Modal:{confirm(){}}},
    'vue-i18n':{useI18n:()=>({t:key=>key})},
  })
  const Metadata=load(fileURLToPath(new URL('../views/device/components/Metadata/index.vue',import.meta.url))).default
  const view=createComponentRenderer(),app=view.renderer.createApp({render:()=>vue.h(Metadata,{type:'product',updatePermission:true})})
  app.component('a-tabs',Tabs);app.component('a-tab-pane',passthrough('retained-tab-pane'));app.component('AIcon',passthrough('icon'))
  app.mount(view.root);t.after(()=>app.unmount());await flush()
  const bodies=()=>walk(view.root,node=>node.type==='model-editor-body').map(node=>node.props.kind)
  assert.deepEqual(bodies(),['properties'])
  for(const kind of ['functions','events','tags','properties']){
    const before=bodies()
    walk(view.root,node=>node.type==='retained-tab-shell')[0].props.onChange(kind);await flush()
    assert.deepEqual(bodies(),before,'retain the current editor until the leave confirmation accepts')
    pending.shift()();await flush()
    assert.deepEqual(bodies(),[kind])
  }
  assert.equal(writes,0)
})

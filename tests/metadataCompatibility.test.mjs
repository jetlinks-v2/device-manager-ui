import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync, readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import * as vue from 'vue'
import {createComponentLoader, createComponentRenderer, flush, walk, textContent} from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

const root=fileURLToPath(new URL('..',import.meta.url))
function aliases(directory){return readdirSync(directory,{withFileTypes:true}).flatMap(entry=>{
  const path=resolve(directory,entry.name)
  return entry.isDirectory()?aliases(path):path.endsWith('.vue')&&readFileSync(path,'utf8').includes('export default defineAsyncComponent')?[path]:[]
})}

test('legacy SFC aliases preserve core rendering, slots and public refs after Vite attaches an empty render',async()=>{
  const files=[...aliases(resolve(root,'components/Metadata')),...aliases(resolve(root,'components/ThingModelEditor'))]
  assert.ok(files.length>=20)
  for(const path of files){
    const target=readFileSync(path,'utf8').match(/import\('([^']+)'\)/)[1]
    const Core=vue.defineComponent({props:['value'],setup:(props,{slots,expose})=>{
      expose({validate:()=>props.value})
      return()=>vue.h('core-field',{value:props.value},slots.default?.())
    }})
    const Component=createComponentLoader({[target]:{default:Core,__esModule:true}})(path).default
    // Vite emits this for a script-only SFC; aliases must not mutate the imported component.
    Component.render=()=>{}
    const component=vue.ref(),view=createComponentRenderer()
    const app=view.renderer.createApp({render:()=>vue.h(Component,{ref:component,value:false},{default:()=>vue.h('span','child')})})
    app.mount(view.root)
    try{
      await flush();await flush()
      assert.equal(walk(view.root,node=>node.type==='core-field')[0]?.props.value,false,path)
      assert.equal(textContent(view.root),'child',path)
      assert.equal(component.value.validate(),false,path)
      assert.equal(Core.render,undefined,path)
    }finally{app.unmount()}
  }
})

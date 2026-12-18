import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import * as vue from 'vue'
import {createComponentLoader,createComponentRenderer,walk,flush,passthrough} from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

test('object summaries distinguish empty objects, preview bounded translated names and keep configuration on one explicit action',async t=>{
  const locale=vue.ref('zh'),messages=Object.fromEntries(['zh','en','ja'].map(lang=>[lang,JSON.parse(readFileSync(new URL(`../locales/lang/${lang}.json`,import.meta.url),'utf8'))]))
  const translate=(key,params={})=>(messages[locale.value][key]||key).replace(/\{(\w+)\}/g,(_,name)=>String(params[name]??''))
  const Link=createComponentLoader({
    'vue-i18n':{useI18n:()=>({t:translate,locale})},
    '@jetlinks-web-core/components/I18n':{i18nText:(value,messages,lang)=>messages?.[lang]||value},
  })(fileURLToPath(new URL('../../../jetlinks-web-core/src/components/Metadata/components/Object/StructureLink.vue',import.meta.url))).default
  const value=vue.ref({type:'object'}),events=[],view=createComponentRenderer()
  const app=view.renderer.createApp({render:()=>vue.h(Link,{value:value.value,onConfigure:event=>events.push(event)})})
  app.component('AIcon',passthrough('icon'));app.mount(view.root);t.after(()=>app.unmount())
  const text=()=>walk(view.root,()=>true).map(node=>node.text).join(' ')
  const button=()=>walk(view.root,node=>node.type==='button')[0]
  assert.match(text(),/\{\}.*尚未添加字段/)
  assert.equal(walk(view.root,node=>node.props.class==='metadata-structure-count').length,0)
  assert.equal(button().props['aria-label'],'编辑字段')
  assert.equal(button().props['aria-description'],'尚未添加字段')
  const event={currentTarget:{id:'source'}};button().props.onClick(event);assert.deepEqual(events,[event])
  let inspected=0
  const fields=Array.from({length:1000},(_,index)=>({id:`field_${index}`,get name(){inspected++;return `字段 ${index}`},expands:{i18nMessages:{name:{en:`Field ${index}`,ja:`項目 ${index}`}}}}))
  value.value={type:'array',elementType:{type:'object',properties:fields}};await flush()
  assert.match(text(),/\[\{\}\].*字段 0, 字段 1, 字段 2, ….*1000 个字段/)
  assert.ok(inspected<=3,'reading a summary must inspect at most three names')
  locale.value='en';await flush();assert.match(text(),/Field 0, Field 1, Field 2, …/);assert.equal(button().props['aria-label'],'Edit Fields (array item)')
  locale.value='ja';await flush();assert.match(text(),/項目 0, 項目 1, 項目 2, …/)
  value.value={type:'double'};await flush();assert.equal(walk(view.root,node=>node.type==='button').length,0)
})

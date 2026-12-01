import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { createComponentLoader, createComponentRenderer, walk, flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

const path = value => new URL(value, import.meta.url).pathname
const presentation = createComponentLoader()(path('../components/Metadata/presentation.ts'))

test('metadata icons keep existing type meanings and safely represent unknown definitions and sources', () => {
  const expected = {
    int:'NumberOutlined',long:'NumberOutlined',float:'NumberOutlined',double:'NumberOutlined',
    string:'FontSizeOutlined',boolean:'CheckCircleOutlined',enum:'UnorderedListOutlined',date:'CalendarOutlined',
    file:'FileOutlined',array:'BarsOutlined',object:'ProfileOutlined',geoPoint:'EnvironmentOutlined',password:'LockOutlined',
  }
  for (const [type, icon] of Object.entries(expected)) assert.equal(presentation.getMetadataTypeIcon(type), icon)
  for (const type of [undefined,'','future','constructor']) assert.equal(presentation.getMetadataTypeIcon(type), 'QuestionCircleOutlined')
  assert.equal(presentation.getMetadataSourceIcon('device'), 'ApiOutlined')
  assert.equal(presentation.getMetadataSourceIcon('manual'), 'EditOutlined')
  assert.equal(presentation.getMetadataSourceIcon('rule'), 'FunctionOutlined')
  assert.equal(presentation.getMetadataSourceIcon('constructor'), 'QuestionCircleOutlined')
})

test('inline units preserve zero, custom values and clearing without mutating picker values or changing legacy controls', async t => {
  let changes = 0
  const Select = vue.defineComponent({
    props:['value','bordered','allowClear'], emits:['update:value','change'],
    setup:(props,{emit})=>()=>vue.h('unit-picker',{
      value:props.value,bordered:props.bordered,allowClear:props.allowClear,
      onPick:value=>{emit('update:value',value);emit('change',value)},
    }),
  })
  const load = createComponentLoader({
    'ant-design-vue':{Select,Form:{useInjectFormItemContext:()=>({onFieldChange(){changes++}})}},
    '../../context':{useTableWrapper:()=>undefined},
    '../../../../views/device/components/Metadata/Base/columns':{useGetUnit:()=>vue.ref([{value:'percent',label:'%'}])},
  })
  const Unit = load(path('../components/Metadata/components/UnitSelect/index.vue')).default
  const value = vue.ref(0), inline = vue.ref(true), view = createComponentRenderer()
  const app = view.renderer.createApp({render:()=>vue.h(Unit,{value:value.value,inline:inline.value,'onUpdate:value':next=>value.value=next})})
  app.config.globalProperties.$t = key=>key
  app.mount(view.root);t.after(()=>app.unmount())
  const picker = ()=>walk(view.root,node=>node.type==='unit-picker')[0]
  assert.deepEqual(picker().props.value,[0])
  assert.equal(picker().props.bordered,false)
  const chosen = ['percent','custom/s']
  picker().props.onPick(chosen);await flush()
  assert.deepEqual(chosen,['percent','custom/s'])
  assert.equal(value.value,'custom/s')
  assert.deepEqual(picker().props.value,['custom/s'])
  picker().props.onPick([]);await flush()
  assert.equal(value.value,undefined)
  assert.deepEqual(picker().props.value,[])
  assert.equal(changes,2)
  inline.value=false;await flush()
  assert.equal(picker().props.bordered,true)
})

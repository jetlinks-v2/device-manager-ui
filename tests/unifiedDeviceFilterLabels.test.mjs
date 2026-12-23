import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { build, transformSync } from 'esbuild'
import * as vue from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'

const root = resolve(import.meta.dirname, '..')
const core = (process.env.JETLINKS_WEB_CORE_SRC || resolve(root, '../../jetlinks-web-core/src')).replaceAll('\\', '/')
const require = createRequire(import.meta.url)
const vueGlobals = Object.fromEntries(Object.entries(vue).filter(([key]) => key !== 'default' && /^[A-Za-z_$][\w$]*$/.test(key)))

// 保留列表编排、字段定义、路由编解码及筛选 SFC，只替换网络、宿主路由与非本次测试的子面板。
async function loadList(environment) {
  const result = await build({
    stdin: { resolveDir: root, contents: `export { useUnifiedDeviceList } from './views/device/list/unified/useUnifiedDeviceList'; export * from 'list-fixture'; export {getDeviceListFilterFields} from './deviceListFilter'; export { encodeConditionFilterQuery, decodeConditionFilterQuery } from '${core}/components/ConditionFilter/utils.ts'; export { stateDurationColumn } from './views/device/list/hooks/latestStateDuration'` },
    bundle: true, write: false, platform: 'node', format: 'esm',
    define: { 'import.meta.env.VITE_APP_ENVIRONMENT': JSON.stringify(environment) },
    plugins: [{ name: 'list-boundaries', setup(plugin) {
      plugin.onResolve({ filter: /latestCatalogField$/ }, () => ({ path: resolve(root, 'views/device/list/hooks/latestCatalogField.ts') }))
      plugin.onResolve({ filter: /latestStateDuration$/ }, () => ({ path: resolve(root, 'views/device/list/hooks/latestStateDuration.ts') }))
      plugin.onResolve({ filter: /latestQueryTerms$/ }, () => ({ path: resolve(root, 'views/device/list/hooks/latestQueryTerms.ts') }))
      plugin.onResolve({ filter: /\/api\/deviceQueryTerms$/ }, () => ({ path: resolve(root, 'api/deviceQueryTerms.ts') }))
      plugin.onResolve({ filter: /^@jetlinks-web-core\/api\/relation-objects$/ }, () => ({ path: resolve(core, 'api/relation-objects.ts') }))
      plugin.onResolve({ filter: /^@jetlinks-web-core\/components\/I18n$/ }, () => ({ path: resolve(core, 'components/I18n/text.ts') }))
      plugin.onResolve({ filter: /^vue$/ }, () => ({ path: import.meta.resolve('vue'), external: true }))
      plugin.onResolve({ filter: /^@jetlinks-web-core\/components\/ConditionFilter$/ }, () => ({ path: 'condition-filter', namespace: 'list-test' }))
      plugin.onResolve({ filter: /^@jetlinks-web-core\/components\/AssetOwnershipCondition$/ }, () => ({ path: resolve(core, 'components/AssetOwnershipCondition/field.ts') }))
      plugin.onResolve({ filter: /^\.\.\/\.\.\/locales$/ }, () => ({ path: 'fixture', namespace: 'list-test' }))
      plugin.onResolve({ filter: /\/utils\/module-registry$/ }, () => ({ path: 'fixture', namespace: 'list-test' }))
      plugin.onResolve({ filter: /^@jetlinks-web-core\/utils\/deployment$/ }, () => ({ path: resolve(core, 'utils/deployment.ts') }))
      plugin.onResolve({ filter: /^(vue-router|vue-i18n|list-fixture|@jetlinks-web|.*\/(api|hooks)\/|.*deviceScope$|.*useSupportedDeviceListProviders$)/ }, ({ path }) => ({ path: path.endsWith('TagSearch.vue') ? 'tag' : 'fixture', namespace: 'list-test' }))
      plugin.onResolve({ filter: /\.vue$/ }, () => ({ path: 'tag', namespace: 'list-test' }))
      plugin.onLoad({ filter: /.*/, namespace: 'list-test' }, ({ path }) => ({ loader: 'js', resolveDir: root, contents: path === 'tag' ? 'export default {}'
        : path === 'condition-filter' ? `export * from '${core}/components/ConditionFilter/utils.ts'; export * from '${core}/components/ConditionFilter/option-panel.ts';` : `
        import { computed, reactive, ref } from 'vue';
        export const route = reactive({path:'/iot/device',query:{},params:{}});
        export const sidebar = ref({areas:[],groups:[]});
        export const productCalls = [];
        export const countCalls = [];
        export const faults = { enabled: false, calls: [], failing: true };
        const fail = name => {
          if (!faults.enabled) return;
          faults.calls.push(name);
          if (faults.failing && ['video','status','products'].includes(name)) throw new Error(name)
        };
        export const request = {post: async () => ({result:[]})};
        export const dictionaryItems=async()=>({status:200,result:[]});
        export const queryConditionOptions=async()=>({status:200,result:[]});
        export const catalog = ref([]);
        let releaseCatalog;
        const catalogReady = new Promise(resolve => {releaseCatalog=resolve});
        export const finishCatalog = () => releaseCatalog();
        export const locale = ref('zh');
        const t = key => locale.value + ':' + key;
        export default {global:{t}};
        export const useI18n = () => ({t});
        export const useRoute = () => route;
        export const useRouter = () => ({replace: async ({query}) => {route.query=query}});
        export const useMenuStore = () => ({hasMenu:()=>true});
        export const useUserStore = () => ({userInfo:{id:'current-user'}});
        export const moduleRegistry = {getAllModuleIds:()=>faults.enabled ? ['media'] : [],
          getResource:()=>({video:{id:'video',label:()=>'Video',terms:()=>[{column:'kind',value:'video'}],matches:()=>false}}),
          getAllModules:()=>new Map(),onChange:()=>()=>{}};
        export const isNoCommunity = true;
        export const getToken = () => 'test-session';
        export const randomString = () => Math.random().toString(36).slice(2);
        export const resolveIotProjectId = route => route.query.projectId || 'project';
        export const isIotDeviceListEntry = () => !faults.enabled;
        export const getIotDeviceListMenuCode = () => 'iot-device';
        export const buildIotDeviceDetailPath = () => '/device';
        export const useSupportedDeviceListProviders = source => source;
        export const useDeviceScope = () => ({sidebarProps:sidebar,loadError:ref(false),terms:ref([]),scopeType:ref('area'),scopeId:ref(''),ensureReady:async()=>{}});
        export const queryDeviceLibraryProductFilterOptions_api = async () => {await catalogReady;fail('products');return catalog.value};
        export const countDevice_api = async (query,terms) => {fail(terms?.[0]?.value || 'all');countCalls.push(query);return terms ? 4 : 0};
        export const queryDeviceRows_api = async ({pageIndex}) => faults.enabled
          ? Array.from({length:pageIndex ? 1 : 51}, (_,i)=>({id:String(pageIndex*50+i),directoryCursor:String(pageIndex*50+i)}))
          : ([{id:'d1',name:'设备',productId:'p1',productName:'风扇产品'}]);
        export const aggregateDevices_api = async query => {fail('status');countCalls.push(query.filter);return [{state:'online',total:1}]};
        export const queryRuntimeDevices_api = async () => ({data:[]});
        export const queryNoPagingPost = async data => {productCalls.push(data);return {result:[{id:'p1',name:'风扇产品'}]}};
        export const queryDeviceProductById_api = async id => ({id,name:'风扇产品'});
        export const queryGatewayList = async () => ({result:[]});
        export const queryTree = async () => ({result:[]});
        export const queryOrgThree = async () => ({result:[]});
      ` }))
    } }],
  })
  return import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'))
}

function loadFilter() {
  const cache = new Map()
  const dependencies = {
    'vue-i18n': {useI18n:()=>({t:key=>key})},
    '@jetlinks-web/utils': {randomString:()=>Math.random().toString(36).slice(2)},
    '@jetlinks-web/core': {request:{get:()=>{throw new Error('Unexpected dictionary request')}}},
    '@jetlinks-web-core/locales': {__esModule:true,default:{global:{t:key=>key,te:()=>false}}},
  }
  function load(filename, component = false) {
    if (cache.has(filename)) return cache.get(filename).exports
    const module = {exports:{}}
    cache.set(filename,module)
    let source = readFileSync(filename,'utf8')
    if (component) source = compileScript(parse(source,{filename}).descriptor,{id:'filter-labels'}).content
    const {code} = transformSync(source,{loader:'ts',format:'cjs'})
    const imports = id => {
      if (Object.hasOwn(dependencies,id)) return dependencies[id]
      if (id.endsWith('.vue')) return {}
      if (id.startsWith('.')) return load(resolve(dirname(filename),id+'.ts'))
      return require(id)
    }
    new Function('require','module','exports',...Object.keys(vueGlobals),code)(imports,module,module.exports,...Object.values(vueGlobals))
    return module.exports
  }
  const component = load(resolve(core,'components/ConditionFilter/ConditionFilter.vue'),true).default
  component.render = () => null
  return component
}

const renderer = vue.createRenderer({
  createElement:tag=>({tag,children:[]}), createText:text=>({text}), createComment:text=>({text}),
  insert:(child,parent)=>{child.parent=parent;parent.children.push(child)},
  remove:child=>{if(child.parent)child.parent.children.splice(child.parent.children.indexOf(child),1)},
  setText:()=>{},setElementText:()=>{},patchProp:()=>{},parentNode:child=>child.parent,nextSibling:()=>null,
})
const settle = async () => {for(let i=0;i<12;i++) await vue.nextTick()}

async function mountList(environment, initialTerms = [{column:'productId',termType:'eq',value:'p1'}], faults = false) {
  globalThis.window = {setTimeout,clearTimeout,btoa,atob}
  globalThis.document = {activeElement:null}
  const api = await loadList(environment)
  api.faults.enabled = faults
  api.route.query.q = api.encodeConditionFilterQuery(initialTerms,api.getDeviceListFilterFields())
  const Filter = loadFilter()
  let list
  const app = renderer.createApp({setup:()=>{
    list=api.useUnifiedDeviceList()
    return ()=>vue.h(Filter,{fields:list.filterFields.value,modelValue:list.searchTerms.value})
  }})
  app.mount({children:[]})
  const state = vue.proxyRefs(app._instance.subTree.component.setupState.editor)
  await settle()
  return {api,list,state,stop:()=>app.unmount(),label:()=>state.getValueLabel(state.termsModel[0])}
}

test('advanced state, organization ownership, shortcuts and share URLs use the same effective device scope', async () => {
  const h = await mountList('saas')
  try {
    const ownershipField = h.list.filterFields.value.find(field => field.dataIndex === 'assetOwnership')
    h.api.route.query.status = 'online'
    await settle()
    const ownership = {column:'id',termType:'dim-assets',value:{assetType:'device',targets:[{type:'org',id:'org-1'}],closure:true}}
    h.list.searchTerms.value = [
      {column:'productId',termType:'in',value:['p1']},
      {column:'assetOwnership',termType:'eq',value:ownership},
      {column:'state',termType:'eq',value:'offline'},
    ]
    h.list.search()
    await settle()
    assert.equal(h.api.route.query.status, undefined)
    assert.equal(h.list.status.value, 'offline')
    assert.equal(h.list.filterFields.value.find(field => field.dataIndex === 'assetOwnership'), ownershipField,
      'changing URL conditions must preserve the resolved ownership labels')
    const shared = h.api.route.query.q
    const contains = (terms, column) => terms.some(term => term.column === column || term.terms && contains(term.terms,column))
    assert.equal(contains(h.api.countCalls.at(-1).terms,'state'), false, 'grouped state counts retain the other filters')
    assert.ok(JSON.stringify(h.list.filterTerms.value).includes('org-1'))
    assert.equal(h.list.filterTerms.value.at(-1).value, 'offline')
    h.list.changeStatus('offline')
    await settle()
    assert.equal(h.list.status.value, 'all')
    assert.equal(contains(h.list.searchTerms.value,'state'), false)
    assert.ok(JSON.stringify(h.list.filterTerms.value).includes('org-1'))
    h.list.changeStatus('online')
    await settle()
    assert.equal(h.list.status.value, 'online')
    assert.ok(JSON.stringify(h.list.filterTerms.value).includes('org-1'))
    h.api.route.query = {q:shared}
    await settle()
    assert.equal(h.list.status.value, 'offline')
    assert.equal(contains(h.list.searchTerms.value,'state'), true)
    assert.ok(JSON.stringify(h.list.filterTerms.value).includes('org-1'))
  } finally { h.stop() }
})

test('private product name stays resolved through sidebar, catalog and device page refreshes', async () => {
  const h = await mountList('')
  try {
    assert.equal(h.label(),'风扇产品')
    const fields=h.list.filterFields.value
    const calls=h.api.productCalls.length
    const labels=[]
    const stop=vue.watchEffect(()=>labels.push(h.label()),{flush:'sync'})
    h.api.sidebar.value={areas:[{id:'a1',name:'空间'}],groups:[]}
    await settle()
    h.api.sidebar.value={areas:[],groups:[{id:'g1',name:'分组'}]}
    h.api.finishCatalog()
    await settle()
    h.list.refresh()
    await settle()
    stop()
    assert.ok(labels.length>0)
    assert.ok(labels.every(label=>label==='风扇产品'),JSON.stringify(labels))
    assert.equal(h.api.productCalls.length,calls,'unrelated refreshes must not repeat the selected-product lookup')
    assert.equal(h.list.filterFields.value,fields)
    assert.equal(h.state.termsModel[0].value,'p1')
    assert.equal(h.list.filterTerms.value[0].terms[0].value,'p1')
  } finally {h.stop()}
})

test('private filter titles still react to locale changes', async () => {
  const h=await mountList('')
  try {
    h.api.locale.value='en'
    await settle()
    assert.ok(h.list.filterFields.value[0].title.startsWith('en:'))
    assert.equal(h.label(),'风扇产品')
  } finally {h.stop()}
})

test('SaaS product choices still update when the installed product catalog loads', async () => {
  const h=await mountList('saas')
  try {
    h.api.catalog.value=[{templateId:'t2',productId:'p2',productName:'新产品',accessProvider:'mqtt',accessName:'MQTT'}]
    h.api.finishCatalog()
    await settle()
    const options=h.list.filterFields.value.find(field=>field.dataIndex==='productId').search.options
    assert.ok(options.some(option=>option.value==='p2'&&option.label==='新产品'))
    assert.equal(h.label(),'风扇产品')
  } finally {h.stop()}
})

test('the real unified host shares canonical state duration while retaining raw text and outer OR', async () => {
  for (const environment of ['saas', '']) {
    const h = await mountList(environment)
    try {
      const base = `semantic.${'a'.repeat(64)}`
      const alias = h.api.stateDurationColumn(base, 'offline')
      h.list.searchTerms.value = [
        { column: 'name', termType: 'like', value: 'pump%west' },
        { column: alias, termType: 'gt', value: 86400000, type: 'or' },
      ]
      h.list.search()
      await settle()
      const wire = h.api.decodeConditionFilterQuery(h.api.route.query.q, [])
      assert.equal(wire[0].value, 'pump%west', 'URL text remains in editing form rather than escaped query form')
      assert.equal(wire[1].column, base)
      assert.equal(wire[1].termType, 'latest')
      assert.equal(wire[1].type, 'or')
      assert.deepEqual(wire[1].value.map(({ column, termType, value }) => ({ column, termType, value })), [
        { column: 'value', termType: 'eq', value: 'offline' },
        { column: 'duration', termType: 'gt', value: 86400000 },
      ])
      assert.equal(h.list.searchTerms.value[1].column, alias, 'the route watcher restores the concise editing field')
      assert.equal(h.list.searchTerms.value[0].value, 'pump%west')
      const conditions = h.list.filterTerms.value[0].terms
      assert.equal(conditions[1].column, base, 'actual directory and count conditions retain the canonical source')
      assert.equal(conditions[1].type, 'or')
      assert.equal(conditions[0].value, '%pump\\%west%', 'text escapes exactly once when querying')
      const shared = h.api.route.query.q
      h.api.route.query.q = undefined
      await settle()
      h.api.route.query.q = shared
      await settle()
      assert.equal(h.list.searchTerms.value[1].column, alias)
      assert.equal(h.list.searchTerms.value[1].value, 86400000)
    } finally { h.stop() }
  }
})

test('cold canonical links keep complex predicates and shortcut status rewrites canonicalize legacy aliases', async () => {
  const base = `semantic.${'a'.repeat(64)}`
  const canonical = { column: base, termType: 'latest', value: [
    { column: 'value', termType: 'eq', value: false },
    { column: 'duration', termType: 'gte', value: 0, type: 'and' },
  ] }
  const complex = { ...canonical, type: 'or', value: [...canonical.value,
    { column: 'timestamp', termType: 'gt', value: 0, type: 'and' }] }
  const h = await mountList('saas', [canonical, complex])
  try {
    const alias = h.api.stateDurationColumn(base, false)
    assert.equal(h.list.searchTerms.value[0].column, alias)
    assert.equal(h.list.searchTerms.value[0].value, 0)
    assert.equal(h.list.searchTerms.value[1].column, base)
    assert.equal(h.list.searchTerms.value[1].value.length, 3)
    h.api.route.query.q = h.api.encodeConditionFilterQuery([{ column: alias, termType: 'gte', value: 0 }], [])
    await settle()
    h.list.changeStatus('online')
    await settle()
    const [wire] = h.api.decodeConditionFilterQuery(h.api.route.query.q, [])
    assert.equal(wire.column, base)
    assert.equal(wire.termType, 'latest')
    assert.equal(wire.value[0].value, false)
    assert.equal(wire.value[1].value, 0)
    assert.equal(h.list.status.value, 'online')
    assert.equal(h.list.searchTerms.value[0].column, alias)
  } finally { h.stop() }
})

test('产品与统计失败不阻断追加，局部重试保留成功分类的零值', async () => {
  const { list, api, stop } = await mountList('saas', undefined, true)
  try {
    api.finishCatalog()
    await settle()
    assert.deepEqual(list.failures.value.map(item => item.key), ['products', 'categories', 'status'])
    assert.equal(list.error.value, '')
    assert.deepEqual(list.tabs.value.map(tab => tab.count), [0, '—'])
    assert.equal(list.total.value, undefined)
    assert.equal(list.rows.value.length, 50)
    await list.loadMore()
    assert.equal(list.rows.value.length, 51)
    api.faults.failing = false
    api.faults.calls.length = 0
    for (const action of list.failures.value) await action.retry()
    await settle()
    assert.deepEqual(api.faults.calls.sort(), ['products', 'status', 'video'])
    assert.deepEqual(list.tabs.value.map(tab => tab.count), [0, 4])
    assert.equal(list.statusCounts.value.offline, 0)
    assert.deepEqual(list.failures.value, [])
    assert.equal(list.rows.value.length, 51)
  } finally { stop() }
})

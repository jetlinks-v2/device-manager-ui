import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { loadMetricTestModule as load } from './metricTestModule.mjs'
import { effectScope, nextTick, ref } from 'vue'

const api = await load('../api/metricNavigation.ts', {
  './instance': 'export const query=(q)=>globalThis.__metricNav.device(q)',
  './product': 'export const queryProductList=(q)=>globalThis.__metricNav.product(q)',
  '@jetlinks-web/core': 'export const request={post:(...args)=>globalThis.__metricNav.request(...args)}',
})
const { useMetricNavigator, findMetricNode, filterMetricTree } = await load('../views/device/metrics/navigation/useMetricNavigator.ts', {
  '@jetlinks-web-core/utils/request-context': 'export const getRequestHeaders=()=>globalThis.__metricNavHeaders?.value||{}',
})
const flush = async () => { await nextTick(); await new Promise(resolve => setImmediate(resolve)); await nextTick() }
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => {resolve=a;reject=b}); return {promise,resolve,reject} }

test('引用名称通过授权查询批量读取，不展开全量对象或按对象逐次请求', async () => {
  const calls = []
  const query = type => async body => { calls.push([type, body]); return {status:200,result:{data:[{id:'a',name:'授权对象'},{id:'b'}]}} }
  globalThis.__metricNav = { device:query('device'),product:query('product'),request:async (url,body) => {assert.equal(url,'/device/group/_query');return query('deviceGroup')(body)} }
  for (const type of ['device','product','deviceGroup']) {
    assert.deepEqual(await api.resolveMetricObjects(type, ['a','b']), [{ownerId:'a',label:'授权对象'},{ownerId:'b',label:'b'}])
    assert.deepEqual(calls.at(-1), [type,{pageIndex:0,pageSize:2,terms:[{column:'id',termType:'in',value:['a','b']}]}])
    assert.deepEqual(await api.resolveMetricObjects(type, []), [])
  }
  assert.equal(calls.length, 3)
  globalThis.__metricNav.device = async () => ({status:403,message:'denied'})
  await assert.rejects(api.resolveMetricObjects('device',['a']), /denied/)
})

test('device and product navigation reads bounded slices without counts; exact IDs replace keyword search', async () => {
  const calls = []
  const signal = new AbortController().signal
  globalThis.__metricNav = {request:async (...args)=>{calls.push(args);return {status:200,result:[{id:'allowed',name:'授权对象'}]}}}
  for (const type of ['device', 'product']) {
    const result = await api.queryMetricOwnerPage(type, ' meter ', 2, undefined, signal)
    assert.deepEqual(result, { data: [{ ownerId:'allowed', label:'授权对象' }], hasMore:false })
    assert.equal(calls.at(-1)[0],`/device-${type === 'device' ? 'instance' : 'product'}/_query/no-paging`)
    assert.deepEqual(calls.at(-1)[1], { paging:true,pageIndex:2,pageSize:20,includes:['id','name','photoUrl',...(type === 'device' ? ['productName','state'] : [])],sorts:[{name:'name',order:'asc'},{name:'id',order:'asc'}],terms:[{column:'name',termType:'like',value:'%meter%'}] })
    assert.equal(calls.at(-1)[2].signal,signal)
    await api.queryMetricOwnerPage(type, 'ignored', 0, 'route-id')
    assert.deepEqual(calls.at(-1)[1].terms,[{column:'id',termType:'eq',value:'route-id'}])
    assert.equal(calls.at(-1)[1].pageSize,1)
    const request = globalThis.__metricNav.request
    globalThis.__metricNav.request = async () => ({success:false,message:'denied'})
    await assert.rejects(api.queryMetricOwnerPage(type,'',0),/denied/)
    globalThis.__metricNav.request = request
  }
  globalThis.__metricNav.request=async()=>({result:Array.from({length:20},(_,i)=>({id:String(i)}))})
  assert.equal((await api.queryMetricOwnerPage('device','',0)).hasMore,true)
  assert.equal(calls.length,4,'navigation does not issue a count request')
})

test('group tree uses authorized ordinary query and keeps hierarchy without fetching counts', async () => {
  let request
  globalThis.__metricNav = { request: async (...args) => { request=args; return {status:200,result:{data:[{id:'child',name:'子组',parentId:'parent'},{id:'parent',name:'父组'}]}} } }
  const tree = await api.queryMetricGroupTree()
  assert.equal(request[0],'/device/group/_query')
  assert.equal(request[1].paging,false)
  assert.deepEqual(tree.data,[{ownerId:'parent',label:'父组',children:[{ownerId:'child',label:'子组'}]}])
  assert.equal(findMetricNode(tree.data,'child').label,'子组')
  assert.deepEqual(filterMetricTree(tree.data,'子'),tree.data)
  assert.deepEqual(filterMetricTree(tree.data,'absent'),[])
  globalThis.__metricNav.request=async()=>({status:403,message:'not allowed'})
  await assert.rejects(api.queryMetricGroupTree(),/not allowed/)
})

test('device navigation preserves product, image and real enum state from the same slice',async()=>{
  let calls=0
  const rows=[
    {id:'a',name:'Machine',productName:'Pump',photoUrl:'/pump.png',state:{value:'online',text:'Connected'}},
    {id:'b',name:'Machine',state:'offline'},
    {id:'c',name:'Unknown'},
  ]
  globalThis.__metricNav={request:async()=>{calls++;return {result:rows}}}
  const page=await api.queryMetricOwnerPage('device','',0)
  assert.equal(calls,1)
  assert.deepEqual(page.data,[
    {ownerId:'a',label:'Machine',productName:'Pump',photoUrl:'/pump.png',state:{value:'online',text:'Connected'}},
    {ownerId:'b',label:'Machine',state:'offline'},
    {ownerId:'c',label:'Unknown'},
  ])
  assert.equal(Object.hasOwn(page.data[2],'state'),false)
})

test('empty accessible sets remain empty and unnamed objects use authorized IDs',async()=>{
  let body
  globalThis.__metricNav={request:async(url,q)=>{
    if(url==='/device-instance/_query/no-paging'){body=q;return {result:[{id:'device-no-name'}]}}
    if(url==='/device-product/_query/no-paging')return {result:[]}
    return {result:{data:[{id:'orphan',parentId:'hidden-parent'},{id:'self',parentId:'self'}]}}
  }}
  assert.deepEqual(await api.queryMetricOwnerPage('device','  ',0),{data:[{ownerId:'device-no-name',label:'device-no-name'}],hasMore:false})
  assert.deepEqual(body.terms,[])
  assert.deepEqual(await api.queryMetricOwnerPage('product','',0),{data:[],hasMore:false})
  assert.deepEqual((await api.queryMetricGroupTree()).data,[{ownerId:'orphan',label:'orphan'},{ownerId:'self',label:'self'}])
  globalThis.__metricNav.request=async()=>({})
  assert.deepEqual(await api.queryMetricGroupTree(),{data:[],total:0})
})

test('route ID must resolve from authorized results; failure can retry the same ID', async () => {
  const scope=effectScope(), selected=ref('not-allowed'), emitted=[]
  let fail=false
  const state=scope.run(()=>useMetricNavigator(async (_keyword,_page,id)=> {
    if(fail) throw new Error('network')
    return {data:id==='allowed'?[{ownerId:'allowed',label:'Fresh label'}]:[],total:0}
  }, selected, value=>emitted.push(value)))
  await flush()
  assert.equal(emitted.at(-1),undefined)
  selected.value='allowed'; await flush()
  assert.equal(emitted.at(-1).label,'Fresh label')
  fail=true; await state.retry(); await flush()
  assert.equal(state.error.value,true)
  assert.equal(emitted.at(-1),undefined)
  fail=false; await state.retry(); await flush()
  assert.equal(emitted.at(-1).ownerId,'allowed')
  assert.equal(state.error.value,false)
  scope.stop()
})

test('restored authorized object is first without changing page order or keyword results', async () => {
  const scope=effectScope(),selected=ref('restored'),emitted=[]
  const state=scope.run(()=>useMetricNavigator(async(keyword,page,id)=>{
    if(id)return {data:[{ownerId:id,label:'Resolved '+id,productName:'Product'}]}
    if(keyword)return {data:[{ownerId:'match',label:'Match'}],hasMore:false}
    return page===0?{data:[{ownerId:'a',label:'A'},{ownerId:'b',label:'B'}],hasMore:true}
      :{data:[{ownerId:'restored',label:'Updated restored'},{ownerId:'c',label:'C'}],hasMore:false}
  },selected,(value,origin)=>{emitted.push({value,origin});if(origin==='user')selected.value=value.ownerId}))
  try{
    await flush()
    assert.deepEqual(state.nodes.value.map(row=>row.ownerId),['a','b'])
    assert.deepEqual(state.visibleNodes.value.map(row=>row.ownerId),['restored','a','b'])
    assert.equal(state.visibleNodes.value[0].productName,'Product')
    assert.equal(state.select('restored'),true)
    await state.loadMore()
    assert.deepEqual(state.visibleNodes.value.map(row=>row.ownerId),['restored','a','b','c'])
    assert.equal(state.visibleNodes.value[0].label,'Updated restored')
    state.select('b');await flush()
    assert.deepEqual(state.visibleNodes.value.map(row=>row.ownerId),['restored','a','b','c'],'normal clicks do not reorder the list')
    state.keyword.value='match';await state.search()
    assert.deepEqual(state.visibleNodes.value.map(row=>row.ownerId),['match'])
    assert.equal(state.select('restored'),false,'a restored object cannot bypass an active search')
  }finally{scope.stop()}
})

test('changing request context clears the restored object after selecting another object', async t => {
  const scope=effectScope(),selected=ref('a'),emitted=[]
  globalThis.__metricNavHeaders=ref({'X-Tenant-Id':'old'})
  t.after(()=>{scope.stop();delete globalThis.__metricNavHeaders})
  const state=scope.run(()=>useMetricNavigator(async(_keyword,_page,id)=>{
    const tenant=globalThis.__metricNavHeaders.value['X-Tenant-Id']
    return {data:[{ownerId:id || `list-${tenant}`,label:`${tenant}-${id || 'list'}`}]}
  },selected,value=>emitted.push(value)))
  await flush()
  assert.deepEqual(state.visibleNodes.value.map(node=>node.ownerId),['a','list-old'])
  selected.value='b';await flush()
  globalThis.__metricNavHeaders.value={'X-Tenant-Id':'new'};await flush()
  assert.deepEqual(state.visibleNodes.value.map(node=>node.ownerId),['list-new'])
  assert.equal(emitted.at(-1).label,'new-b')
})

test('owner changes and disposal cancel old validation; page failures do not masquerade as empty results', async () => {
  const first=deferred(),second=deferred(), scope=effectScope(),selected=ref('a'),emitted=[]
  let page=0
  const state=scope.run(()=>useMetricNavigator(async (_keyword,_page,id)=> {
    if(id==='a') return first.promise
    if(id==='b') return second.promise
    page++
    if(page>1) throw new Error('page failed')
    return {data:[{ownerId:'page',label:'Page'}],hasMore:true}
  },selected,value=>emitted.push(value)))
  selected.value='b'; await flush()
  second.resolve({data:[{ownerId:'b',label:'B'}],total:1}); await flush()
  first.resolve({data:[{ownerId:'a',label:'A'}],total:1}); await flush()
  assert.equal(emitted.at(-1).ownerId,'b')
  await state.loadMore()
  assert.equal(state.error.value,true)
  assert.equal(state.nodes.value[0].ownerId,'page')
  assert.equal(emitted.at(-1).ownerId,'b')
  assert.equal(state.select('fake'),false)
  assert.equal(state.select('page'),true,'loaded authorized objects remain usable after an append failure')
  page=0; await state.search()
  assert.equal(state.select('page'),true)
  assert.equal(emitted.at(-1).ownerId,'page')
  const before=emitted.length
  selected.value='a'; await nextTick(); scope.stop(); await flush()
  assert.equal(emitted.length,before)
})

test('tree initialization reuses its authorized load; local search preserves ancestors without another request',async()=>{
  const scope=effectScope(),selected=ref('child'),emitted=[],pending=deferred();let calls=0
  const state=scope.run(()=>useMetricNavigator(async()=>{calls++;return pending.promise},selected,value=>emitted.push(value),true))
  pending.resolve({data:[{ownerId:'parent',label:'Parent',children:[{ownerId:'child',label:'Child'}]}],total:2});await flush()
  assert.equal(calls,1)
  state.keyword.value='child';await state.search()
  assert.equal(calls,1)
  assert.equal(state.visibleNodes.value[0].ownerId,'parent')
  assert.equal(emitted.at(-1).ownerId,'child')
  scope.stop()
})

test('scroll batches append once, deduplicate records, retry the failed batch and stop at the end',async()=>{
  const scope=effectScope(),selected=ref(),calls=[],pending=deferred(),events=[]
  let fail=true
  const state=scope.run(()=>useMetricNavigator(async(_keyword,page)=>{
    calls.push(page)
    if(page===0)return {data:[{ownerId:'a',label:'A'}],hasMore:true}
    if(page===1){await pending.promise;if(fail)throw Error('append failed');return {data:[{ownerId:'a',label:'A'},{ownerId:'b',label:'B'}],hasMore:true}}
    return {data:[],hasMore:false}
  },selected,(...args)=>events.push(args)))
  try{
    await flush()
    const append=state.loadMore();await state.loadMore()
    assert.deepEqual(calls,[0,1])
    assert.equal(state.select('a'),true,'append does not block loaded objects')
    pending.resolve();await append
    assert.equal(state.error.value,true)
    assert.deepEqual(state.nodes.value.map(node=>node.ownerId),['a'])
    await state.loadMore();assert.deepEqual(calls,[0,1],'failed append requires explicit retry')
    fail=false;await state.retry()
    assert.deepEqual(calls,[0,1,1]);assert.equal(state.error.value,false)
    assert.deepEqual(state.nodes.value.map(node=>node.ownerId),['a','b'])
    await state.loadMore();await state.loadMore()
    assert.deepEqual(calls,[0,1,1,2]);assert.equal(state.hasMore.value,false)
    assert.equal(events.some(([,origin])=>origin==='user'),true)
  }finally{scope.stop()}
})

test('search and disposal abort old slices; late replies cannot append to the new keyword',async()=>{
  const scope=effectScope(),selected=ref(),old=deferred(),pending=deferred(),calls=[]
  const state=scope.run(()=>useMetricNavigator((keyword,page,_id,signal)=>{
    calls.push({keyword,page,signal})
    if(keyword==='')return old.promise
    if(page===0)return Promise.resolve({data:[{ownerId:'new',label:'New'}],hasMore:true})
    return pending.promise
  },selected,()=>{}))
  state.keyword.value='new';await state.search()
  assert.equal(calls[0].signal.aborted,true)
  old.resolve({data:[{ownerId:'old',label:'Old'}],hasMore:true});await flush()
  assert.deepEqual(state.nodes.value.map(node=>node.ownerId),['new'])
  const append=state.loadMore();scope.stop()
  assert.equal(calls.at(-1).signal.aborted,true)
  pending.resolve({data:[{ownerId:'late',label:'Late'}],hasMore:false});await append
  assert.deepEqual(state.nodes.value.map(node=>node.ownerId),['new'])
})

test('automatic ID confirmation and explicit object selection expose their origin independently',async()=>{
  const scope=effectScope(),selected=ref('a'),events=[]
  const state=scope.run(()=>useMetricNavigator(async()=>({data:[{ownerId:'a',label:'A'}],total:1}),selected,(...args)=>events.push(args)))
  try{
    await flush();assert.equal(events.at(-1)[1],'validation')
    state.select('a');assert.equal(events.at(-1)[1],'user')
    selected.value=undefined;await flush()
    assert.deepEqual(events.at(-1),[undefined,'validation'])
  }finally{scope.stop()}
})

test('failed selected ID remains retryable after parent clears the invalid confirmation',async()=>{
  const scope=effectScope(),selected=ref('device-30');let fail=true
  const emitted=[]
  const state=scope.run(()=>useMetricNavigator(async (_word,_page,id)=>{if(id&&fail)throw Error('failed');return {data:id?[{ownerId:id,label:'Fresh'}]:[],total:0}},selected,value=>{emitted.push(value);if(!value)selected.value=undefined}))
  await flush();assert.equal(state.error.value,true)
  fail=false;await state.retry();await flush()
  assert.equal(emitted.at(-1).ownerId,'device-30')
  scope.stop()
})

test('security context changes cancel both list loading and independent selected-object confirmation', async () => {
  const scope = effectScope(), selected = ref('selected'), calls = [], emitted = []
  globalThis.__metricNavHeaders = ref({ project: 'one' })
  const state = scope.run(() => useMetricNavigator((_word, _page, id, signal) => new Promise(resolve => {
    calls.push({ id, signal, resolve, project: globalThis.__metricNavHeaders.value.project })
  }), selected, value => emitted.push(value)))
  try {
    const old = [...calls]
    globalThis.__metricNavHeaders.value = { project: 'two' }
    assert.ok(old.every(call => call.signal.aborted))
    const current = calls.filter(call => call.project === 'two')
    for (const call of current) call.resolve({ data: [{ ownerId: 'selected', label: 'Current project' }], hasMore: false })
    await flush()
    assert.equal(emitted.at(-1).label, 'Current project')
    for (const call of old) call.resolve({ data: [{ ownerId: 'selected', label: 'Old project' }], hasMore: false })
    await flush()
    assert.equal(emitted.at(-1).label, 'Current project')
    assert.equal(state.nodes.value[0].label, 'Current project')
  } finally { scope.stop(); delete globalThis.__metricNavHeaders }
})


test('metric object navigator exposes the after-search extension slot', async () => {
  const source = await readFile(new URL('../views/device/metrics/navigation/MetricObjectNavigator.vue', import.meta.url), 'utf8')
  assert.match(source, /<slot name="after-search" \/>/)
})

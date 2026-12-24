import { reactive } from 'vue'

type FixtureRequest = { method: string; path: string; body: Record<string, unknown>; state: 'pending' | 'completed' | 'aborted'; hasSignal: boolean }

export const fixture = reactive({
  finishSync: () => {},
  allowed: true, productFailure: false, deviceFailure: false, saveFailure: false, saveDelay: 180, queryDelay: 20,
  requests: [] as FixtureRequest[], submissions: 0, pendingTimers: 0,
  deviceCount: 110, products: Array.from({length:53},(_,i)=>({id:`p-${i}`,name:`产品 ${i}`,classifiedId:i%2?'c-b':'c-a',classifiedName:i%2?'分类 B':'分类 A',state:i%2,
    deviceType:{value:'device',text:'直连设备'},deviceCount:i,accessName:'MQTT',manufacturer:'JetLinks',model:'T-100'})),
})
export const categories = [{id:'c-a',name:'分类 A',productCount:27},{id:'c-b',name:'分类 B',productCount:26}]
function matches(row:Record<string,unknown>, terms: unknown):boolean {
  if(!Array.isArray(terms))return true
  return terms.every(term=>{
    if(term.terms)return matches(row,term.terms)
    if(!['id','name','state','classifiedId'].includes(term.column))return true
    const value=row[term.column]
    if(term.termType==='like')return String(value).includes(String(term.value).replaceAll('%',''))
    if(term.termType==='in')return term.value.includes(value)
    if(term.termType==='isnull')return value===undefined||value===''
    return value===term.value
  })
}
async function send(method:string,path:string,body:Record<string,unknown>={},options:{signal?:AbortSignal}={}) {
  const call: FixtureRequest = {method,path,body:JSON.parse(JSON.stringify(body)),state:'pending',hasSignal:!!options.signal}
  fixture.requests.push(call)
  fixture.pendingTimers++
  await new Promise<void>((resolve,reject)=>{
    let settled = false
    const timer=setTimeout(done,path==='/device-product'||method==='put'?fixture.saveDelay:fixture.queryDelay)
    function settle(state: FixtureRequest['state']) {
      if(settled)return false
      settled=true
      clearTimeout(timer)
      options.signal?.removeEventListener('abort',aborted)
      fixture.pendingTimers--
      call.state=state
      return true
    }
    function aborted(){if(settle('aborted'))reject(new DOMException('Aborted','AbortError'))}
    function done(){if(settle('completed'))resolve()}
    if(options.signal?.aborted)aborted();else options.signal?.addEventListener('abort',aborted,{once:true})
  })
  if(path.includes('/device/category/'))return {status:200,success:true,result:categories}
  if(path==='/device/product/_count')return {status:200,result:fixture.products.filter(row=>matches(row,body.terms)).length}
  if(path==='/device-product/detail/_query') {
    if(fixture.productFailure)throw new Error('模拟产品查询失败')
    const rows=fixture.products.filter(row=>matches(row,body.terms)),page=Number(body.pageIndex||0),size=Number(body.pageSize||24)
    return {status:200,success:true,result:{data:rows.slice(page*size,(page+1)*size),total:rows.length,pageIndex:page,pageSize:size}}
  }
  if(path.startsWith('/device-product/_query/no-paging'))return {status:200,success:true,result:fixture.products.filter(row=>matches(row,body.terms))}
  if(path==='/device-product' || method==='put'&&path.startsWith('/device-product/')) {
    fixture.submissions++
    if(fixture.saveFailure)return {status:500,success:false}
    const result={...body,id:body.id||'new-product'}
    return {status:200,success:true,result}
  }
  if(method==='get'&&/^\/device-product\/[^/]+$/.test(path))return {status:200,success:true,result:fixture.products.find(row=>row.id===path.split('/').at(-1))}
  if(path==='/device/instance/_directory/_query') {
    if(fixture.deviceFailure)throw new Error('模拟设备查询失败')
    const start=Number(body.pageIndex||0)*50,size=Number(body.pageSize||51)
    return {status:200,success:true,result:Array.from({length:fixture.deviceCount},(_,i)=>({id:`d-${i}`,directoryCursor:`cursor-${i}`,name:`设备 ${i}`,productId:'p-0',productName:'产品 0',deviceType:{value:'device',text:'直连设备'},state:{value:i%2?'offline':'online',text:i%2?'离线':'在线'},configuration:{},createTime:1797450000000-i})).slice(start,start+size)}
  }
  if(path==='/device/group/device/_runtime-query')return {status:200,success:true,result:{data:[],total:0}}
  if(path.includes('_group-bindings'))return {status:200,success:true,result:{}}
  return {status:200,success:true,result:[]}
}
export const request={get:(path:string,body?:Record<string,unknown>,options?:{signal?:AbortSignal})=>send('get',path,body,options),post:(path:string,body?:Record<string,unknown>,options?:{signal?:AbortSignal})=>send('post',path,body,options),put:(path:string,body?:Record<string,unknown>,options?:{signal?:AbortSignal})=>send('put',path,body,options),patch:(path:string,body?:Record<string,unknown>,options?:{signal?:AbortSignal})=>send('patch',path,body,options),delete:(path:string,body?:Record<string,unknown>,options?:{signal?:AbortSignal})=>send('delete',path,body,options)}
export const createNdJson=()=>({post:()=>({subscribe(){return {unsubscribe(){}}}})})
export const ndJson = {
  post(path: string, body: Record<string, unknown>) {
    if (path !== '/device/product/batch/_deploy') throw new Error(path)
    const count = fixture.products.filter(row => matches(row, body.terms)).length
    return { subscribe(observer: { next(item: unknown): void; complete(): void }) {
      fixture.finishSync = () => {
        observer.next({ result: [{ success: true, total: count - 1 }, { success: false, total: 0 }] })
        observer.complete()
      }
      return { unsubscribe() { fixture.finishSync = () => {} } }
    } }
  },
}
export const wsClient={getWebSocket:()=>({pipe(){return this},subscribe(){return {unsubscribe(){}}}})}

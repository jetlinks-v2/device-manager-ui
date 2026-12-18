import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {transformSync} from 'esbuild'
import {Observable} from 'rxjs'
import test from 'node:test'
function harness(t){
  t.mock.timers.enable({apis:['setTimeout','setInterval']})
  const sockets=[]
  class Socket {static OPEN=1;readyState=0;sent=[];constructor(url){this.url=url;sockets.push(this)}send(value){if(this.readyState!==1)throw new Error('closed send');this.sent.push(JSON.parse(value))}open(){this.readyState=1;this.onopen?.()}close(){this.readyState=3;this.onclose?.()}emit(value){this.onmessage?.({data:JSON.stringify(value)})}}
  const source=readFileSync(new URL('../views/device/Instance/Detail/Terminal/websocket.ts',import.meta.url),'utf8'),module={exports:{}}
  const code=transformSync(source,{loader:'ts',format:'cjs'}).code
  new Function('require','module','exports','WebSocket','document',code)(id=>{
    if(id==='rxjs')return{Observable};if(id==='ant-design-vue')return{notification:{error(){}}};if(id==='@jetlinks-web/utils')return{getToken:()=> 'token'};if(id==='@jetlinks-web-core/utils')return{getBaseApi:()=>'/api'};if(id==='@jetlinks-web/constants')return{TOKEN_KEY_URL:'X-Access-Token'};throw new Error(id)
  },module,module.exports,Socket,{location:{protocol:'http:',host:'fixture'}})
  t.after(()=>module.exports.closeWs())
  return{...module.exports,sockets,tick:ms=>t.mock.timers.tick(ms)}
}
test('terminal channels preserve separate devices, cancel heartbeats and do not reconnect after disposal',t=>{
  const h=harness(t),eventsA=[],eventsB=[]
  const a=h.getWebSocket('a','/xterm/setup',{zero:0,enabled:false},'device-a').subscribe(v=>eventsA.push(v))
  h.getWebSocket('b','/xterm/setup',{},'device-b').subscribe(v=>eventsB.push(v))
  assert.equal(h.sockets.length,2);h.sockets.forEach(s=>s.open());h.tick(2000)
  assert.equal(h.sockets[0].sent.filter(frame=>frame.type==='ping').length,1)
  assert.deepEqual(h.sockets[0].sent[0].parameter,{zero:0,enabled:false})
  h.closeWs('device-a');h.sockets[1].emit({requestId:'b',type:'result',payload:{sessionId:'b'}})
  assert.equal(a.closed,true);assert.equal(eventsA.length,0);assert.equal(eventsB.length,1)
  const count=h.sockets[0].sent.length;h.tick(6000);assert.equal(h.sockets[0].sent.length,count);assert.equal(h.sockets.length,2)
  h.closeWs();h.tick(100000);assert.equal(h.sockets.length,2)
})
test('reconnect restores only live subscriptions and stale socket events cannot deliver data',t=>{
  const h=harness(t),events=[],sub=h.getWebSocket('a','/xterm/setup',{},'device-a').subscribe(v=>events.push(v))
  const old=h.sockets[0];old.open();old.close();h.tick(1)
  assert.equal(h.sockets.length,2)
  old.emit({requestId:'a',type:'result'});assert.equal(events.length,0)
  sub.unsubscribe();h.sockets[1].open();assert.deepEqual(h.sockets[1].sent,[])
  h.closeWs('device-a');h.tick(100000);assert.equal(h.sockets.length,2)
})
test('pending terminal data retains FIFO order and a manual close clears an unstarted retry',t=>{
  const h=harness(t)
  h.sendWebSocketMessage('first','/xterm/data',{input:'first'},'device-a');h.sendWebSocketMessage('second','/xterm/data',{input:'second'},'device-a')
  h.sockets[0].open();assert.deepEqual(h.sockets[0].sent.map(frame=>frame.id),['first','second'])
  h.sockets[0].close();h.closeWs('device-a');h.tick(100000);assert.equal(h.sockets.length,1)
})

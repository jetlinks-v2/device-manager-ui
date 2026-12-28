import assert from 'node:assert/strict'
import { readFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { homedir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const moduleRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const runtimeRoot = resolve(moduleRoot, '../..')
const require = createRequire(join(runtimeRoot, 'package.json'))
const { build } = require('esbuild')
const { parse, compileScript, compileStyleAsync } = require('vue/compiler-sfc')
const browserBinary = process.env.EVENT_DETAIL_BROWSER || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
].find(existsSync)
assert.ok(browserBinary, 'Set EVENT_DETAIL_BROWSER to Chrome or Edge')
const reviewRoot = resolve(process.env.VALIDATION_OUTPUT || (process.platform === 'win32' ? 'D:/CodexData' : join(homedir(), 'CodexData')),
  'page-review', 'device-property-pagination')

const source = `
import { createApp, h, reactive, nextTick } from 'vue'
import Antd from 'ant-design-vue'
import i18n from 'event-test-locales'
import History from ${JSON.stringify(join(moduleRoot, 'views/device/list/components/device-detail/IotDeviceEventHistoryPane.vue'))}
import PropertyDetail from ${JSON.stringify(join(moduleRoot, 'views/device/list/components/device-detail/IotDevicePropertyDetailModal.vue'))}
const values = {
  file: 'iVBORw0KGgo' + 'A'.repeat(300000) + 'END_OF_FILE',
  string: '第一行\\n第二行', int: 0, long: '9223372036854775807', float: 1.25, double: 3.14,
  boolean: false, enum: 0, date: '2026-11-12T08:00:00Z', password: 'reported-password',
  object: { nested: { enabled: false, value: 0 } }, array: [0, false, null, {}], geoPoint: { lon: 106.5, lat: 29.5 },
}
const fields = Object.keys(values).map(id => ({ id, name: id, valueType: {
  type: id, ...(id === 'boolean' ? { falseText: '关闭', trueText: '开启' } : {}),
  ...(id === 'enum' ? { elements: [{ value: 0, text: '正常' }] } : {}),
  ...(id === 'double' ? { unit: 'percent' } : {}),
}}))
globalThis.fixture = { id: 'record-not-in-summary', timestamp: 1794470000000, value: values, historicalExtra: '完整保留' }
globalThis.propertyCalls = []
globalThis.queryCalls = []
globalThis.addEventListener('unhandledrejection', event => globalThis.queryErrors.push(String(event.reason)))
globalThis.queryErrors = []
globalThis.state = reactive({
  deviceId: 'device-1', timeRange: 'all', propertyOpen: false,
  propertyValue: values.file, propertyType: 'file',
  events: [
    { id: 'event-1', name: '测试事件', level: 'info', time: '', outputs: fields },
    { id: 'event-2', name: '第二事件', level: 'info', time: '', valueType: { type: 'string' } },
  ],
})
globalThis.flush = async () => { await nextTick(); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))) }
const app = createApp({ render: () => h('main', [
  h(History, { deviceId: state.deviceId, events: state.events, timeRange: state.timeRange }),
  h(PropertyDetail, { open: state.propertyOpen, deviceId: state.deviceId, tone: 'normal',
    property: { id: state.propertyType, identifier: state.propertyType, name: '属性详情', dataType: state.propertyType,
      valueType: { type: state.propertyType }, unit: state.propertyType === 'double' ? '%' : '' },
    'onUpdate:open': value => state.propertyOpen = value }),
]) })
app.use(Antd).use(i18n)
app.component('AIcon', { render: () => h('span', '⌕') })
app.component('j-ellipsis', { render() { return h('span', this.$slots.default?.()) } })
app.component('CloudEmpty', { props: ['description'], render() { return h('div', this.description) } })
app.mount('#app')
`

const styles = []
let scopeId = 0
const bundle = await build({
  absWorkingDir: runtimeRoot, stdin: { contents: source, resolveDir: runtimeRoot, loader: 'ts' },
  bundle: true, write: false, format: 'iife', platform: 'browser',
  define: {
    'process.env.NODE_ENV': '"production"',
    'import.meta.env': JSON.stringify({ VITE_TOKEN_KEY: 'X-Access-Token' }),
    __VUE_OPTIONS_API__: 'true', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
  },
  plugins: [{ name: 'event-history-harness', setup(context) {
    context.onResolve({ filter: /^@jetlinks-web-core\/components$/ }, () => ({ path: 'components', namespace: 'fixture' }))
    context.onResolve({ filter: /^@jetlinks-web-core\/components\/DocumentHelp$/ }, () => ({ path: 'help', namespace: 'fixture' }))
    context.onResolve({ filter: /^@jetlinks-web-core\/utils$/ }, () => ({ path: 'messages', namespace: 'fixture' }))
    context.onResolve({ filter: /^(event-test-locales|@jetlinks-web-core\/locales)$/ }, () => ({ path: 'locales', namespace: 'fixture' }))
    context.onResolve({ filter: /@device-manager-ui\/api\/deviceDetail$/ }, () => ({ path: 'property', namespace: 'fixture' }))
    context.onResolve({ filter: /^@jetlinks-web-core\/components\/CorePagination$/ }, () => ({
      path: join(runtimeRoot, 'jetlinks-web-core/src/components/CorePagination/index.vue'),
    }))
    context.onResolve({ filter: /@jetlinks-web-core\/components\/ConditionFilter$/ }, () => ({ path: 'filter', namespace: 'fixture' }))
    context.onResolve({ filter: /(@vuemap\/vue-amap|@jetlinks-web-core\/components\/AMapComponent)$/ }, () => ({ path: 'map', namespace: 'fixture' }))
    context.onResolve({ filter: /iotDeviceDetailReal\.service$/ }, () => ({ path: 'service', namespace: 'fixture' }))
    context.onResolve({ filter: /^@jetlinks-web\/utils$/ }, () => ({ path: 'messages', namespace: 'fixture' }))
    context.onResolve({ filter: /^@device-manager-ui\/api\/instance$/ }, () => ({ path: 'units', namespace: 'fixture' }))
    context.onLoad({ filter: /.*/, namespace: 'fixture' }, async ({ path }) => {
      const contents = path === 'locales'
        ? `import { createI18n } from 'vue-i18n'; import zh from ${JSON.stringify(join(moduleRoot, 'locales/lang/zh.json'))}; export default createI18n({ legacy:false, locale:'zh', messages:{zh} })`
        : path === 'components' ? `export { default as CorePagination } from ${JSON.stringify(join(runtimeRoot, 'jetlinks-web-core/src/components/CorePagination/index.vue'))}`
        : path === 'help' ? 'export default () => null'
        : path === 'filter' ? `export { cloneTerms } from ${JSON.stringify(join(runtimeRoot, 'jetlinks-web-core/src/components/ConditionFilter/utils.ts'))}; export default () => null`
        : path === 'map' ? 'export const ElAmapMarker = () => null; export default () => null'
        : path === 'property' ? `export const iotDeviceDetailRealApi = {
            queryPropertyData: async (...args) => {
              globalThis.propertyCalls.push(args)
              if (globalThis.propertyOverride) return globalThis.propertyOverride(...args)
              return { result: { total: 1, pageIndex: 0, data: [{ id: 1, timestamp: 1794470000000, value: globalThis.state.propertyValue }] } }
            }
          }`
        : path === 'messages' ? `export const onlyMessage = value => globalThis.queryErrors.push(value); export const getToken = () => ''; export const randomString = () => 'event-fixture'; export const getImage = value => value`
        : path === 'units' ? `export const getUnit = async () => ({ success:true, result:[{id:'percent',symbol:'%'}] })`
        : `export const formatApiTime = value => new Date(value).toISOString(); export const iotDeviceDetailRealApi = { queryEvent: async (...args) => { globalThis.queryCalls.push(args); return globalThis.queryOverride ? globalThis.queryOverride(...args) : {result:{data:[globalThis.fixture],total:1,pageIndex:0}} } }`
      return { contents, loader: 'ts', resolveDir: runtimeRoot }
    })
    context.onLoad({ filter: /\.css$/ }, async ({path}) => { styles.push(await readFile(path,'utf8')); return {contents:'',loader:'js'} })
    context.onLoad({ filter: /\.vue$/ }, async ({ path }) => {
      const { descriptor } = parse(await readFile(path, 'utf8'), { filename: path })
      const id = `event-history-${++scopeId}`
      for (const style of descriptor.styles) {
        const content = style.src ? await readFile(resolve(dirname(path), style.src), 'utf8') : style.content
        const result = await compileStyleAsync({ source: content, filename: style.src ? resolve(dirname(path), style.src) : path, id: `data-v-${id}`, scoped: style.scoped,
          preprocessLang: style.lang, preprocessCustomRequire: id => require(require.resolve(id, {paths:[join(runtimeRoot,'jetlinks-web-core')]})) })
        assert.deepEqual(result.errors, [])
        styles.push(result.code)
      }
      const script = compileScript(descriptor, { id, inlineTemplate: true, genDefaultAs: 'fixtureComponent' }).content
      const contents = `${script}\nfixtureComponent.__scopeId = "data-v-${id}"\nexport default fixtureComponent`
      return { contents, loader: 'ts', resolveDir: dirname(path) }
    })
  } }],
})
console.log('Compiled real event and property components')
const reset = await readFile(require.resolve('ant-design-vue/dist/reset.css'), 'utf8')
console.log('Loaded component styles')
const html = `<!doctype html><html><head><meta charset="utf-8"><style>${reset}\n${styles.join('\n')}
:root{--space-1:4px;--space-2:8px;--space-3:12px;--space-4:16px;--space-5:20px;--space-6:24px;--jet-theme-stroke-width:1px;--jet-theme-border:#ddd;--jet-theme-radius:8px;--jet-theme-bg-container:white;--jet-theme-bg-layout:#f5f5f5;--jet-theme-text:#30343b;--jet-theme-text-title:#20242b;--jet-theme-text-secondary:#677080;--jet-theme-primary:#1677ff;--jet-theme-primary-soft:#e6f4ff;--fs-14:14px;--fs-16:16px}body{margin:0;padding:24px}#app{width:100%}*{box-sizing:border-box}</style></head><body><div id="app"></div><script src="/app.js"></script></body></html>`
const server = createServer((request, response) => {
  response.setHeader('content-type', request.url === '/app.js' ? 'text/javascript' : 'text/html; charset=utf-8')
  response.end(request.url === '/app.js' ? bundle.outputFiles[0].text : html)
})
let profile, browser, socket
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  console.log('Local fixture server listening')
  await mkdir(reviewRoot, { recursive: true })
  profile = await mkdtemp(join(reviewRoot, 'profile-'))
  console.log('Created isolated browser profile')
  browser = spawn(browserBinary, [
    '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-gpu',
    '--remote-debugging-port=0', '--remote-allow-origins=*', `--user-data-dir=${profile}`,
    `--disk-cache-dir=${join(profile, 'disk-cache')}`, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true })
  await once(browser, 'spawn')
  // Windows Edge writes the endpoint to the profile even when its launcher does not forward stderr.
  const endpoint = await (async () => {
    const deadline = Date.now() + 15000
    while (Date.now() < deadline) {
      try {
        const [port, socketPath] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).trim().split(/\r?\n/)
        if (port && socketPath) return `ws://127.0.0.1:${port}${socketPath}`
      } catch (error) { if (error.code !== 'ENOENT') throw error }
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    throw new Error('Browser startup timeout: DevToolsActivePort was not created')
  })()
  console.log('Browser debugging endpoint ready')
  socket = new WebSocket(endpoint)
  await once(socket, 'open')
  let requestId = 0
  const pending = new Map()
  const browserErrors = []
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data)
    if (pending.has(message.id)) {
      const handler = pending.get(message.id)
      pending.delete(message.id)
      message.error ? handler.reject(new Error(JSON.stringify(message.error))) : handler.resolve(message.result)
    }
    if (message.method === 'Runtime.exceptionThrown') browserErrors.push(message.params.exceptionDetails.exception?.description)
  })
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++requestId
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Browser command timeout: ${method} ${params.expression?.slice(0, 180) ?? ''}`)) }, 12000)
    pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value) }, reject: error => { clearTimeout(timer); reject(error) } })
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
  })
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  const command = (method, params) => send(method, params, sessionId)
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: join(profile, 'downloads') })
  await command('Runtime.enable')
  await command('Page.bringToFront')
  // 无头 Chrome 在未拦截的 Esc 后可能将目标页置为 hidden，暂停 Ant 离场动画的 RAF。
  await command('Emulation.setFocusEmulationEnabled', { enabled: true })
  await command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  const evaluate = async expression => {
    const response = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description)
    return response.result.value
  }
  const waitFor = async expression => {
    const deadline = Date.now() + 12000
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return
      await new Promise(resolve => setTimeout(resolve, 80))
    }
    console.error(await evaluate(`({
      open: globalThis.state?.propertyOpen, visibility: document.visibilityState, propertyCalls: globalThis.propertyCalls,
      dialog: [...document.querySelectorAll('[role="dialog"]')].map(el => [el.className, el.clientWidth]),
    })`))
    throw new Error(`Timeout: ${expression}; ${JSON.stringify(browserErrors)}`)
  }
  const openDetail = async () => {
    await evaluate(`document.querySelector('.event-history__row:not(.event-history__row--head) .ant-btn').click(); flush()`)
    await waitFor(`!!document.querySelector('.event-detail')`)
  }
  await command('Page.navigate', { url: `http://127.0.0.1:${server.address().port}` })
  await waitFor(`document.querySelectorAll('.event-history__row').length === 2`)
  assert.ok(await evaluate(`document.querySelector('.event-history__table').scrollWidth > document.querySelector('.event-history__table').clientWidth`))
  await openDetail()
  const fileArea = `[...document.querySelectorAll('.event-detail__field')].find(item => item.querySelector('.event-detail__label').textContent === 'file').querySelector('textarea')`
  assert.ok(await evaluate(`(${fileArea}).value === fixture.value.file`), 'Base64 must remain complete')
  assert.ok(await evaluate(`(${fileArea}).scrollHeight > (${fileArea}).clientHeight`))
  assert.ok(await evaluate(`(${fileArea}).readOnly && !(${fileArea}).disabled`))
  assert.equal(await evaluate(`document.querySelectorAll('.event-detail img, .event-detail video, .event-detail audio').length`), 0)
  assert.equal(await evaluate(`JSON.parse(document.querySelector('.event-detail__raw').textContent).value.file`), 'iVBORw0KGgo' + 'A'.repeat(300000) + 'END_OF_FILE')
  assert.equal(await evaluate(`document.querySelector('.event-detail__summary').textContent.includes('record-not-in-summary')`), false)
  const body = await evaluate(`document.querySelector('.event-detail').textContent + [...document.querySelectorAll('.event-detail input, .event-detail textarea')].map(item => item.value).join(' | ')`)
  for (const text of ['关闭', '正常', '9223372036854775807', '3.14%', '完整保留']) assert.ok(body.includes(text), text)
  assert.equal(await evaluate(`document.querySelectorAll('.event-detail__field').length`), 13)
  assert.equal(await evaluate(`document.querySelectorAll('.event-detail .ant-tabs, .event-detail button').length`), 0)
  assert.ok(await evaluate(`document.querySelector('.event-detail__section').getBoundingClientRect().top < document.querySelectorAll('.event-detail__section')[1].getBoundingClientRect().top`))
  console.log('PASS: 13 types, complete 300 KB Base64, readonly scrolling, raw response, vertical layout, no media or extra actions')

  await evaluate(`document.querySelectorAll('.event-history__tabs .ant-tabs-tab')[1].click(); flush()`)
  await waitFor(`!document.querySelector('.event-detail')`)
  await waitFor(`queryCalls.at(-1)[1] === 'event-2'`)
  await openDetail()
  await evaluate(`state.deviceId = 'device-2'; flush()`)
  await waitFor(`!document.querySelector('.event-detail') && queryCalls.at(-1)[0] === 'device-2'`)
  await openDetail()
  await evaluate(`state.timeRange = '1h'; flush()`)
  await waitFor(`!document.querySelector('.event-detail')`)
  assert.ok(await evaluate(`queryCalls.at(-1)[2].terms.length === 1`))
  console.log('PASS: event/device/time-range changes close stale details and query the new scope')

  const press = async (key, code, virtualKey, text) => {
    const event = { key, code, windowsVirtualKeyCode: virtualKey }
    await command('Input.dispatchKeyEvent', { ...event, type: 'keyDown', text })
    await command('Input.dispatchKeyEvent', { ...event, type: 'keyUp' })
    await evaluate('globalThis.state.propertyOpen ? flush() : false')
  }
  const escape = () => press('Escape', 'Escape', 27)
  const click = selector => evaluate(`document.querySelector('${selector}').click(); flush()`)
  const action = '.detail-list__action'
  const icon = '.property-value-preview--object'
  const assertLayout = async () => {
    const layout = await evaluate(`(() => {
      const visible = selector => [...document.querySelectorAll(selector)].filter(el => el.getClientRects().length)
      return {
        dialogs: visible('[role="dialog"]').length, masks: visible('.ant-modal-mask').length,
        overflow: visible('.ant-modal-content, .property-detail-modal, .detail-list, .property-detail-modal .jtable-pagination, .history-detail, .history-value')
          .filter(el => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > innerWidth + 1)
          .map(el => [el.className, el.clientWidth, el.scrollWidth]),
        footer: visible('.ant-modal-footer button').length,
      }
    })()`)
    assert.deepEqual(layout, { dialogs: 1, masks: 1, overflow: [], footer: 1 })
  }
  await evaluate(`state.propertyOpen = true; flush()`)
  await waitFor(`!!document.querySelector('${action}') && !document.querySelector('.ant-drawer-open')`)
  await evaluate(`document.querySelector('${action}').focus()`)
  await press('Enter', 'Enter', 13, '\r')
  await waitFor(`!!document.querySelector('.history-detail textarea')`)
  assert.equal(await evaluate(`document.querySelector('.history-detail textarea').value`), 'iVBORw0KGgo' + 'A'.repeat(300000) + 'END_OF_FILE')
  assert.ok(await evaluate(`document.activeElement.matches('${action}[aria-expanded=true]')`))
  await assertLayout()
  await press('Tab', 'Tab', 9)
  assert.ok(await evaluate(`(() => {
    const text = document.querySelector('.history-detail textarea')
    if (text !== document.activeElement) return false
    text.select()
    return text === document.activeElement && text.readOnly && text.scrollHeight > text.clientHeight &&
      text.selectionEnd - text.selectionStart === text.value.length
  })()`))
  await escape()
  assert.ok(await evaluate(`state.propertyOpen && !document.querySelector('.history-detail') && document.activeElement.matches('${action}')`))
  await press(' ', 'Space', 32, ' ')
  assert.ok(await evaluate(`!!document.querySelector('.history-detail textarea')`))
  console.log('PASS: 1280x900, one dialog and mask, 300 KB selectable readonly value, Enter/Tab/Escape/focus/Space')

  await evaluate(`state.propertyType = 'double'; state.propertyValue = '40.53%'; flush()`)
  await click(action)
  assert.equal(await evaluate(`document.querySelector('.history-detail input').value`), '40.53%')
  await evaluate(`globalThis.propertyOverride = () => new Promise(resolve => globalThis.answer = resolve); state.deviceId = 'device-3'; flush()`)
  assert.ok(await evaluate(`propertyCalls.at(-1)[0] === 'device-3' && !document.querySelector('.history-detail, ${action}')`))
  await evaluate(`globalThis.propertyOverride = null; answer({result:{data:[{value:0}],total:1}}); flush()`)
  await click(action)
  const lastRange = await evaluate('propertyCalls.at(-1)[2].terms[0].terms[0].value')
  await click('.detail-ranges .ant-segmented-item:nth-child(2)')
  assert.ok(await evaluate(`!document.querySelector('.history-detail')`))
  assert.ok(await evaluate(`propertyCalls.at(-1)[2].terms[0].terms[0].value[0] < ${lastRange[0]}`))
  console.log('PASS: formatted 40.53%, changing device and time range dismisses expanded property rows')

  await evaluate(`state.propertyType = 'object'; state.propertyValue = { nested: [0, false, {}], long: 'X'.repeat(1200) }; flush()`)
  await evaluate(`document.querySelector('${icon}').focus()`)
  await click(icon)
  await waitFor(`!!document.querySelector('.history-detail .jv-container')`)
  await assertLayout()
  assert.ok(await evaluate(`document.querySelector('${icon}').getAttribute('aria-controls') === document.querySelector('.history-detail').id`))
  await escape()
  assert.ok(await evaluate(`state.propertyOpen && !document.querySelector('.history-detail')`))
  console.log('PASS: inline object and Escape on its trigger')
  await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false })
  await click(action)
  await assertLayout()
  await evaluate(`state.propertyType = 'array'; state.propertyValue = [0,false,{}]; flush()`)
  await click(icon)
  await assertLayout()
  assert.ok(await evaluate(`!!document.querySelector('.history-detail .jv-container')`))
  assert.ok(await evaluate(`document.querySelector('.ant-modal-footer button').getBoundingClientRect().bottom <= innerHeight`))
  console.log('PASS: narrow layout and array')
  await evaluate(`state.propertyType = 'file'; state.propertyValue = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='; flush()`)
  assert.equal(await evaluate(`document.querySelectorAll('.detail-list img').length`), 1)
  await click(action)
  await click('.detail-list .ant-image')
  await waitFor(`!!document.activeElement.closest('.ant-image-preview-wrap')`)
  await escape()
  await waitFor(`!document.querySelector('.ant-image-preview-wrap')?.getClientRects().length`)
  assert.ok(await evaluate(`state.propertyOpen && !!document.querySelector('.history-detail')`))
  console.log('PASS: image preview receives Escape ahead of the expanded row')
  await click('.ant-modal-footer button')
  await waitFor(`!state.propertyOpen && !document.querySelector('.history-detail')`)
  console.log('PASS: confirm closed property dialog')
  await waitFor(`![...document.querySelectorAll('[role="dialog"]')].some(el => el.getClientRects().length)`)
  await evaluate(`state.propertyOpen = true; flush()`)
  await waitFor(`document.querySelector('.ant-modal') && !document.querySelector('.ant-zoom-enter-active, .ant-zoom-appear-active')`)
  await click(action)
  await evaluate(`document.querySelector('${action}').focus()`)
  await escape()
  assert.ok(await evaluate(`state.propertyOpen && !document.querySelector('.history-detail')`))
  console.log('PASS: first Escape collapsed the row on mobile')
  await escape()
  await waitFor(`!state.propertyOpen && ![...document.querySelectorAll('[role="dialog"]')].some(el => el.getClientRects().length)`)
  console.log('PASS: 390x844, object and array inline previews, no horizontal overflow, confirm and second Escape close the dialog')
  await evaluate(`globalThis.propertyCalls.length = 0;
    globalThis.propertyOverride = (_deviceId, _propertyId, { pageIndex, pageSize }) => ({ result: {
      total: 21, data: Array.from({ length: Math.min(pageSize, 21 - pageIndex * pageSize) }, (_, index) => ({
        timestamp: 1794470000000 - index * 1000, value: pageIndex * pageSize + index,
      })),
    }});
    state.propertyType = 'double'; state.propertyOpen = true; flush()`)
  const pager = '.property-detail-modal .jtable-pagination'
  const summary = `${pager} .ant-pagination-total-text`
  const expectRange = (start, end) => waitFor(
    `document.querySelector('${summary}')?.textContent.replace(/\\s/g, '').includes('${start}-${end}条/总共21条')`,
  )
  await expectRange(1, 8)
  await assertLayout()
  assert.ok(await evaluate(`![...document.querySelectorAll('${pager} .ant-pagination-item, ${pager} .ant-pagination-options-quick-jumper')].some(el => el.getClientRects().length)`))
  assert.ok(await evaluate(`document.querySelector('${pager} .ant-pagination-prev button').disabled`))
  await click(`${pager} .ant-pagination-next button`)
  await expectRange(9, 16)
  await evaluate(`document.querySelector('${pager} .ant-select-selector')
    .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); flush()`)
  const pageSizeOptions = `[...document.querySelectorAll('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')]`
  await waitFor(`${pageSizeOptions}.length === 4`)
  assert.deepEqual(await evaluate(`${pageSizeOptions}.map(el => parseInt(el.textContent, 10))`), [8, 12, 24, 48])
  await evaluate(`${pageSizeOptions}[1].click(); flush()`)
  await expectRange(1, 12)
  await click(`${pager} .ant-pagination-next button`)
  await expectRange(13, 21)
  assert.ok(await evaluate(`document.querySelector('${pager} .ant-pagination-next button').disabled`))
  assert.deepEqual(await evaluate(`propertyCalls.map(([, , q]) => [q.pageIndex, q.pageSize])`), [[0, 8], [1, 8], [0, 12], [1, 12]])
  await evaluate(`globalThis.propertyOverride = () => ({ result: { total: 0, data: [] } }); state.deviceId = 'device-empty'; flush()`)
  await waitFor(`!!document.querySelector('.detail-list__empty') && !document.querySelector('${pager}')`)
  console.log('PASS: shared property pagination preserves sizes, resets to page one once, and hides when empty')
  assert.deepEqual(browserErrors, [])
  assert.deepEqual(await evaluate('queryErrors'), [])
  console.log('Browser verification complete: 0 browser exceptions, 0 rejected promises')
} catch (error) {
  console.error(error)
  throw error
} finally {
  const running = () => browser?.pid && browser.exitCode === null && browser.signalCode === null
  try {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ id: -1, method: 'Browser.close' }))
  } finally {
    socket?.close()
    server.close()
    server.closeAllConnections()
    if (running()) await once(browser, 'exit', { signal: AbortSignal.timeout(3000) }).catch(() => {})
    if (running()) {
      browser.kill()
      if (running()) await once(browser, 'exit', { signal: AbortSignal.timeout(5000) })
    }
    if (profile) {
      assert.ok(resolve(profile).startsWith(reviewRoot + sep), 'Browser profile cleanup must stay inside the review directory')
      await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
    }
  }
}

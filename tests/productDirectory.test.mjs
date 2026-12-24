import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import { effectScope, ref, shallowRef, watch, nextTick } from 'vue'
import { compileStyle, parse } from 'vue/compiler-sfc'

function compileProductStyle(filename) {
  const file = new URL('../views/device/Product/' + filename, import.meta.url)
  const source = readFileSync(file, 'utf8')
  const { descriptor, errors } = parse(source, { filename })
  assert.deepEqual(errors, [])
  const [style] = descriptor.styles
  const styleSource = style.src ? readFileSync(new URL(style.src, file), 'utf8') : style.content
  const css = compileStyle({ source: styleSource, filename, id: 'data-v-products', scoped: style.scoped })
  assert.deepEqual(css.errors, [])
  return css
}

test('product toolbar and virtual grid share outer spacing without footer dividers', () => {
  const toolbar = compileProductStyle('index.vue').code
  const results = compileProductStyle('components/ProductDirectoryResults.vue').code
  assert.match(toolbar, /\.product-page__toolbar\[[^\]]+\]\s*\{[^}]*padding:\s*18px 24px 12px/)
  assert.doesNotMatch(toolbar, /\.product-page__toolbar\[[^\]]+\]\s*\{[^}]*border-bottom/)
  assert.match(results, /\.product-results\[[^\]]+\]\s*\{[^}]*padding-inline:\s*24px/)
  assert.match(results, /\.product-results__scroll[^{]*:not\(:last-child\)[^{]*\{[^}]*border-bottom:\s*0;/)
  assert.doesNotMatch(results, /\.product-results__footer[^{]*\{[^}]*border-top/)
})

test('product list table headers stay transparent without vertical dividers or footer top borders', () => {
  const results = compileProductStyle('components/ProductDirectoryResults.vue').code
  assert.match(results, /\.product-results\[[^\]]+\]\s+\.ant-table-thead > tr > th[^{]*\{[^}]*background:\s*var\(--shell-table-head-bg,\s*transparent\)/)
  assert.match(results, /\.product-results\[[^\]]+\]\s+\.ant-table-thead > tr > th::before\s*\{[^}]*display:\s*none/)
  assert.doesNotMatch(results, /\.product-results__footer[^{]*\{[^}]*border-top/)
  assert.match(results, /\.product-results__field\[[^\]]+\]\s*\{[^}]*display:\s*inline-block;[^}]*max-width:\s*100%/)
  assert.match(results, /\.product-results\s+small\[[^\]]+\]\s*\{[^}]*display:\s*inline-block;[^}]*max-width:\s*100%/)
})

test('product directory columns split progressively as available width grows', () => {
  const presentationCode = transformSync(
    readFileSync(new URL('../views/device/Product/components/productDirectoryPresentation.ts', import.meta.url), 'utf8'),
    { loader: 'ts', format: 'cjs' }
  ).code
  const mod = { exports: {} }
  new Function('require', 'module', 'exports', presentationCode)(
    () => ({ getI18nText: (obj, key) => obj?.[key] || '' }),
    mod,
    mod.exports
  )
  const { productDirectoryColumns, productDirectoryTableWidth } = mod.exports
  const t = (key) => key
  const compactTable = productDirectoryColumns(t, 960)
  assert.deepEqual(compactTable.map(col => col.key), ['name', 'state', 'access', 'attributes', 'devices', 'action'])
  assert.ok(productDirectoryTableWidth(compactTable) <= 960)

  const mediumTable = productDirectoryColumns(t, 1100)
  assert.deepEqual(mediumTable.map(col => col.key), ['name', 'state', 'deviceType', 'access', 'attributes', 'devices', 'action'])
  assert.ok(productDirectoryTableWidth(mediumTable) <= 1100)

  const desktopTable = productDirectoryColumns(t, 1240)
  assert.deepEqual(desktopTable.map(col => col.key), ['name', 'state', 'deviceType', 'access', 'brandModel', 'classification', 'devices', 'action'])
  assert.ok(productDirectoryTableWidth(desktopTable) <= 1240)

  const wideTable = productDirectoryColumns(t, 1360)
  assert.deepEqual(wideTable.map(col => col.key), ['name', 'state', 'deviceType', 'access', 'manufacturer', 'model', 'classification', 'devices', 'action'])
  assert.ok(productDirectoryTableWidth(wideTable) <= 1360)
  for (const width of [1440, 1920, 2560, 3840]) {
    const columns = productDirectoryColumns(t, width)
    const size = key => columns.find(column => column.key === key).width
    assert.equal(productDirectoryTableWidth(columns), width)
    assert.ok(size('name') > size('access') && size('access') > 170)
    assert.ok(size('deviceType') >= 186)
    assert.equal(size('action'), 84)
  }
  const { productProtocolName } = mod.exports
  assert.equal(productProtocolName({ accessName: 'MQTT', protocolName: 'MQTT ' }), '')
  assert.equal(productProtocolName({ transportProtocol: 'MQTT', protocolName: 'MQTT' }), '')
  assert.equal(productProtocolName({ accessName: 'Gateway', protocolName: 'MQTT' }), 'MQTT')
})

test('product workspace, compact cards and action menus use concentric radii', () => {
  const page = compileProductStyle('index.vue')
  const card = compileProductStyle('components/ProductDirectoryCard.vue')
  function declarations(css, selector) {
    const rule = css.rawResult.root.nodes.find(node => node.selectors?.includes(selector))
    assert.ok(rule, `Missing compiled selector: ${selector}`)
    return Object.fromEntries(rule.nodes.map(node => [node.prop, node.value]))
  }

  const panel = declarations(card, '.product-directory-card[data-v-products]')
  const workspace = declarations(page, '.product-page__workspace[data-v-products]')
  const menu = declarations(card, '.product-action-menu[data-v-products]')
  for (const surface of [panel, workspace, menu]) {
    assert.equal(surface['border-radius'], 'var(--r-6, 16px)')
  }
  for (const surface of [panel, workspace]) {
    assert.equal(surface.background, 'var(--shell-surface-solid, var(--bg-solid))')
  }
  assert.equal(menu.background, 'var(--shell-surface-solid, var(--bg-elev))')
  assert.equal(panel['--panel-radius'], panel['border-radius'])
  assert.equal(panel['--card-shell-shadow'], 'none')
  const avatar = declarations(card, '.product-directory-card__avatar.ant-avatar[data-v-products]')
  assert.equal(avatar['border-radius'], 'var(--r-5, 12px)')
  assert.equal(avatar.overflow, 'hidden')
  assert.equal(menu.padding, '6px')
  const item = declarations(card, '.product-action-menu[data-v-products] .ant-btn')
  assert.equal(item['border-radius'], 'var(--r-4, 10px)')
  const sizedItem = declarations(card, '.product-action-menu[data-v-products] .ant-btn:is(.ant-btn-sm, .ant-btn-lg)')
  assert.equal(sizedItem['border-radius'], item['border-radius'])

  const icon = declarations(card, '.product-directory-card__icon-btn.ant-btn[data-v-products]')
  assert.equal(icon.width, '44px')
  assert.equal(icon['min-width'], '44px')
  assert.equal(icon.height, '44px')
  assert.equal(icon.padding, '0')
  assert.equal(icon['border-radius'], 'var(--r-pill, 999px)')
  const count = declarations(card, '.product-device-count.ant-btn[data-v-products]')
  assert.equal(count.height, '44px')
  assert.equal(count.padding, '0 8px')
  assert.equal(count['margin-inline-start'], '-8px')
  assert.equal(count['border-radius'], 'var(--r-pill, 999px)')
  const countFocus = declarations(card, '.product-device-count.ant-btn[data-v-products]:focus-visible')
  assert.equal(countFocus['border-radius'], count['border-radius'])
})

test('all three product card icon buttons keep their icons in the default slot', () => {
  const source = readFileSync(new URL('../views/device/Product/components/ProductDirectoryCard.vue', import.meta.url), 'utf8')
  const buttons = [...source.matchAll(/<a-button\b([^>]*)>\s*<AIcon :?type="([^"]+)"\s*\/>\s*<\/a-button\s*>/g)]
  assert.deepEqual(buttons.map(([, , icon]) => icon).sort(), ['ApartmentOutlined', 'EllipsisOutlined', 'detailMetaIcons.access'])
  for (const [, attrs] of buttons) {
    assert.match(attrs, /class="product-directory-card__icon-btn"/)
    assert.match(attrs, /type="text"/)
    assert.match(attrs, /size="small"/)
  }
})

const code = transformSync(
  readFileSync(new URL('../views/device/Product/hooks/useProductDirectory.ts', import.meta.url), 'utf8'),
  { loader: 'ts', format: 'cjs' }
).code
const flush = async () => {
  await nextTick()
  await Promise.resolve()
  await Promise.resolve()
  await nextTick()
}
function deferred() {
  let resolve
  const promise = new Promise((done) => (resolve = done))
  return { promise, resolve }
}
function fixture(api) {
  const lifecycle = {}
  const scope = effectScope(),
    params = ref({ terms: [] }),
    module = { exports: {} }
  const vue = {
    ref,
    shallowRef,
    watch,
    onActivated: (fn) => (lifecycle.activate = fn),
    onDeactivated: (fn) => (lifecycle.deactivate = fn),
    onScopeDispose: (fn) => (lifecycle.dispose = fn),
  }
  new Function('require', 'module', 'exports', code)(
    (name) => (name === 'vue' ? vue : api),
    module,
    module.exports
  )
  const list = scope.run(() => module.exports.useProductDirectory(() => params.value))
  return {
    list,
    params,
    lifecycle,
    stop() {
      lifecycle.dispose()
      scope.stop()
    },
  }
}
const page = (data, total = data.length) => ({ status: 200, result: { data, total } })
const records = Array.from({ length: 24 }, (_, i) => ({ id: `p${i}`, deviceCount: 100 + i }))

test('renders counts before one bounded base-field query completes', async () => {
  const base = deferred(),
    calls = []
  const f = fixture({
    queryDetailList: async () => page(records),
    queryNoPagingPost: (query) => {
      calls.push(query)
      return base.promise
    },
  })
  await flush()
  assert.equal(f.list.items.value[0].deviceCount, 100)
  assert.equal(f.list.items.value[0].informationLoading, true)
  assert.equal(calls.length, 1)
  assert.deepEqual(
    calls[0].terms[0].value,
    records.map((p) => p.id)
  )
  assert.equal(calls[0].includes.includes('metadata'), false)
  base.resolve({ status: 200, result: records.map((p) => ({ id: p.id, manufacturer: 'Factory' })) })
  await flush()
  assert.equal(f.list.items.value[0].manufacturer, 'Factory')
  assert.equal(f.list.items.value[0].informationLoading, false)
  f.stop()
})
test('a late old filter response cannot replace the new directory', async () => {
  const old = deferred(),
    calls = []
  const f = fixture({
    queryDetailList: (query, config) => {
      calls.push({ query, config })
      return calls.length === 1 ? old.promise : Promise.resolve(page([{ id: 'new', deviceCount: 0 }]))
    },
    queryNoPagingPost: async () => ({ status: 200, result: [] }),
  })
  f.params.value = { terms: [{ column: 'state', value: 1 }] }
  await flush()
  assert.equal(calls[0].config.signal.aborted, true)
  assert.equal(calls[1].query.pageIndex, 0)
  old.resolve(page([{ id: 'old', deviceCount: 1 }]))
  await flush()
  assert.deepEqual(
    f.list.items.value.map((p) => p.id),
    ['new']
  )
  f.stop()
})
test('append failure keeps accepted rows and retries the same page', async () => {
  let calls = 0
  const indices = []
  const f = fixture({
    queryDetailList: async (query) => {
      indices.push(query.pageIndex)
      calls++
      if (calls === 1) return page(records, 25)
      if (calls === 2) throw Error('network')
      return page([{ id: 'last', deviceCount: 0 }], 25)
    },
    queryNoPagingPost: async () => ({ status: 200, result: [] }),
  })
  await flush()
  await f.list.loadMore()
  assert.equal(f.list.error.value, true)
  assert.equal(f.list.items.value.length, 24)
  await f.list.loadMore()
  assert.deepEqual(indices, [0, 1, 1])
  assert.equal(f.list.items.value.length, 25)
  assert.equal(f.list.more.value, false)
  f.stop()
})
test('missing base data ends its skeleton without pretending fields are empty', async () => {
  const f = fixture({
    queryDetailList: async () => page([{ id: 'p', deviceCount: 0 }]),
    queryNoPagingPost: async () => {
      throw Error('network')
    },
  })
  await flush()
  assert.equal(f.list.items.value[0].informationLoading, false)
  assert.equal(f.list.items.value[0].informationError, true)
  assert.equal(f.list.items.value[0].deviceCount, 0)
  f.stop()
})
test('deactivation resumes pending enrichment without reloading accepted cards', async () => {
  const base = deferred()
  let requests = 0
  const f = fixture({
    queryDetailList: async () => {
      requests++
      return page([{ id: 'p', deviceCount: 0 }])
    },
    queryNoPagingPost: () => base.promise,
  })
  await flush()
  f.lifecycle.deactivate()
  base.resolve({ status: 200, result: [{ id: 'p', manufacturer: 'stale' }] })
  await flush()
  assert.equal(f.list.items.value[0].manufacturer, undefined)
  f.lifecycle.activate()
  await flush()
  assert.equal(requests, 1)
  f.stop()
})

test('cached activation and equivalent parameters do not reload completed results', async () => {
  let requests = 0
  const f = fixture({
    queryDetailList: async () => { requests++; return page([{ id: 'p', deviceCount: 3 }]) },
    queryNoPagingPost: async () => ({ status: 200, result: [{ id: 'p', manufacturer: 'Factory' }] }),
  })
  await flush()
  f.lifecycle.deactivate()
  f.params.value = { terms: [] }
  f.lifecycle.activate()
  await flush()
  assert.equal(requests, 1)
  assert.equal(f.list.items.value[0].manufacturer, 'Factory')
  f.stop()
})

test('refresh preserves accepted cards until its first page replaces them', async () => {
  const pending = deferred()
  let requests = 0
  const f = fixture({
    queryDetailList: async () => ++requests === 1 ? page([{ id: 'old', deviceCount: 1 }]) : pending.promise,
    queryNoPagingPost: async () => ({ status: 200, result: [] }),
  })
  await flush()
  f.list.reload()
  assert.equal(f.list.loading.value, true)
  assert.equal(f.list.items.value[0].id, 'old')
  pending.resolve(page([{ id: 'new', deviceCount: 2 }]))
  await flush()
  assert.deepEqual(f.list.items.value.map(p => p.id), ['new'])
  f.stop()
})

test('activation resumes an interrupted append at the existing cursor', async () => {
  const pending = deferred(), indices = []
  const f = fixture({
    queryDetailList: async query => { indices.push(query.pageIndex); return indices.length === 1 ? page(records, 25) : indices.length === 2 ? pending.promise : page([{ id: 'last', deviceCount: 0 }], 25) },
    queryNoPagingPost: async () => ({ status: 200, result: records }),
  })
  await flush()
  void f.list.loadMore()
  f.lifecycle.deactivate()
  f.lifecycle.activate()
  await flush()
  assert.deepEqual(indices, [0, 1, 1])
  assert.equal(f.list.items.value.length, 25)
  pending.resolve(page([{ id: 'stale', deviceCount: 0 }], 25))
  await flush()
  assert.equal(f.list.items.value.at(-1).id, 'last')
  f.stop()
})

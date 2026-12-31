import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const moduleRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const {
  getProtocolPackageDisplay,
  getProtocolTypeTone,
  getProtocolVersionDisplay,
  isProtocolResponseSuccess,
  mergeProtocolConfiguration,
  normalizeProtocolType,
  sanitizeProtocolLocation,
} = runtimeModules().load('views/link/Protocol/protocolPresentation.ts')

test('normalizeProtocolType handles string, array, object enum and empty values', () => {
  assert.equal(normalizeProtocolType('jar'), 'jar')
  assert.equal(normalizeProtocolType('  marketplace  '), 'marketplace')
  assert.equal(normalizeProtocolType(['local']), 'local')
  assert.equal(normalizeProtocolType([{ value: 'jar' }]), 'jar')
  assert.equal(normalizeProtocolType({ value: 'marketplace', text: '能力市场' }), 'marketplace')
  assert.equal(normalizeProtocolType(''), undefined)
  assert.equal(normalizeProtocolType(null), undefined)
  assert.equal(normalizeProtocolType(undefined), undefined)
})

test('protocol presentation separates package/path from version and strips accessKey from location', () => {
  assert.equal(getProtocolTypeTone('marketplace'), 'info')
  assert.equal(getProtocolTypeTone('local'), 'warning')
  assert.equal(getProtocolTypeTone('jar'), 'neutral')

  assert.equal(
    sanitizeProtocolLocation('/api/file/88912031?accessKey=secret123'),
    '/api/file/88912031',
  )
  assert.equal(
    sanitizeProtocolLocation('/api/file/88912031?accessKey=secret&foo=bar'),
    '/api/file/88912031?foo=bar',
  )

  const mpRecord = {
    type: 'marketplace',
    configuration: {
      location: '/file/mp-mqtt?accessKey=abc',
      pkgName: 'jetlinks-official-protocol',
      pkgVersion: 'v2.4.1',
    },
  }
  assert.deepEqual(getProtocolPackageDisplay(mpRecord), {
    text: 'jetlinks-official-protocol',
    title: 'jetlinks-official-protocol',
  })
  assert.equal(getProtocolVersionDisplay(mpRecord), 'v2.4.1')

  const jarRecord = {
    type: 'jar',
    configuration: {
      location: '/api/file/88912031?accessKey=4fa92c',
      fileName: 'modbus-tcp-1.8.0.jar',
    },
  }
  assert.deepEqual(getProtocolPackageDisplay(jarRecord), {
    text: 'modbus-tcp-1.8.0.jar',
    title: '/api/file/88912031',
  })
  assert.equal(getProtocolVersionDisplay(jarRecord), '')

  const localRecord = {
    type: 'local',
    configuration: {
      location: '/opt/jetlinks/protocols/target/classes',
    },
  }
  assert.deepEqual(getProtocolPackageDisplay(localRecord), {
    text: '/opt/jetlinks/protocols/target/classes',
    title: '/opt/jetlinks/protocols/target/classes',
  })
  assert.equal(getProtocolVersionDisplay(localRecord), '')
  assert.deepEqual(getProtocolPackageDisplay(null), { text: '', title: '' })
})

test('isProtocolResponseSuccess rejects HTTP 200 business failures and mergeProtocolConfiguration preserves unknown keys', () => {
  assert.equal(isProtocolResponseSuccess({ status: 200, success: true }), true)
  assert.equal(isProtocolResponseSuccess({ status: 200 }), true)
  assert.equal(isProtocolResponseSuccess({ status: 200, success: false, message: 'duplicate' }), false)
  assert.equal(isProtocolResponseSuccess({ status: 500, success: false }), false)
  assert.equal(isProtocolResponseSuccess(null), false)

  const merged = mergeProtocolConfiguration(
    { location: '/old.jar', provider: 'custom-v2', pkgId: 'p1', pkgVersion: '1.0.0' },
    { location: '/new.jar' },
  )
  assert.deepEqual(merged, {
    location: '/new.jar',
    provider: 'custom-v2',
    pkgId: 'p1',
    pkgVersion: '1.0.0',
  })
})

test('useProtocolTypeProviders recovers after transient failure instead of caching failure forever', async () => {
  let attempts = 0
  const loader = runtimeModules({
    '../../../api/link/protocol': {
      getProtocolProviders: async () => {
        attempts += 1
        if (attempts === 1) throw new Error('network down')
        if (attempts === 2) return { status: 200, success: false }
        return { status: 200, success: true, result: ['jar', 'local', 'marketplace'] }
      },
    },
  })
  const mod = loader.load('views/link/Protocol/useProtocolTypeProviders.ts')
  mod.resetProtocolProvidersCache()
  const api = mod.useProtocolTypeProviders()

  await api.load()
  assert.deepEqual(api.supportedTypes.value, ['jar', 'local'])

  await api.load()
  assert.deepEqual(api.supportedTypes.value, ['jar', 'local'])

  await api.load()
  assert.deepEqual(api.supportedTypes.value, ['jar', 'local', 'marketplace'])
  assert.equal(attempts, 3)
})

test('all protocol SFCs compile cleanly, stay within 300 lines, and have complete zh/en/ja i18n keys', () => {
  const sfcPaths = [
    'views/link/Protocol/index.vue',
    'views/link/Protocol/Save/index.vue',
    'views/link/Protocol/Save/FileUpload.vue',
    'views/link/Protocol/components/MarketplaceProtocolInstallModal.vue',
  ]
  const hookPaths = [
    'views/link/Protocol/hooks/useProtocolList.ts',
    'views/link/Protocol/Save/useProtocolSave.ts',
    'views/link/Protocol/Save/useProtocolFileUpload.ts',
    'views/link/Protocol/components/useMarketplaceProtocolInstall.ts',
  ]
  const lessPaths = [
    'views/link/Protocol/protocolList.less',
    'views/link/Protocol/Save/protocolSave.less',
  ]

  const zh = JSON.parse(readFileSync(resolve(moduleRoot, 'locales/lang/zh.json'), 'utf8'))
  const en = JSON.parse(readFileSync(resolve(moduleRoot, 'locales/lang/en.json'), 'utf8'))
  const ja = JSON.parse(readFileSync(resolve(moduleRoot, 'locales/lang/ja.json'), 'utf8'))
  const keyRegex = /(?:\$t|\bt)\(\s*['"]((?:Protocol|Save)\.[^'"]+)['"]/g

  for (const rel of sfcPaths) {
    const source = readFileSync(resolve(moduleRoot, rel), 'utf8')
    const lineCount = source.split('\n').length
    assert.ok(lineCount <= 300, `${rel} exceeds 300 lines (${lineCount})`)
    assert.ok(!source.includes('@jetlinks-web/utils'), `${rel} still imports deprecated @jetlinks-web/utils`)
    assert.ok(!source.includes(':z-index='), `${rel} still contains magic z-index`)

    const { descriptor, errors } = parse(source, { filename: rel })
    assert.deepEqual(errors, [], `Parse errors in ${rel}`)
    compileScript(descriptor, { id: rel })
    if (descriptor.template) {
      const tpl = compileTemplate({
        source: descriptor.template.content,
        filename: rel,
        id: rel,
      })
      assert.deepEqual(tpl.errors, [], `Template errors in ${rel}`)
    }
  }

  for (const rel of [...sfcPaths, ...hookPaths]) {
    const source = readFileSync(resolve(moduleRoot, rel), 'utf8')
    assert.ok(!source.includes('@jetlinks-web/utils'), `${rel} still imports deprecated @jetlinks-web/utils`)
    let match
    while ((match = keyRegex.exec(source)) !== null) {
      const key = match[1]
      assert.ok(key in zh, `Missing zh key ${key} in ${rel}`)
      assert.ok(key in en, `Missing en key ${key} in ${rel}`)
      assert.ok(key in ja, `Missing ja key ${key} in ${rel}`)
    }
  }

  for (const rel of lessPaths) {
    const css = readFileSync(resolve(moduleRoot, rel), 'utf8')
    assert.ok(!css.includes('!important'), `${rel} should not use !important`)
    assert.ok(!css.includes('@primary-color'), `${rel} should use CSS var(--primary-color)`)
    assert.ok(!/rgba?\(|#[0-9a-fA-F]{3,6}/.test(css), `${rel} should not hardcode light-mode colors`)
  }
})

test('protocol module keeps required structural and permission guardrails', () => {
  const indexTs = readFileSync(resolve(moduleRoot, 'index.ts'), 'utf8')
  assert.ok(indexTs.includes("'link/Protocol': { padding: 0 }"))

  const listSfc = readFileSync(resolve(moduleRoot, 'views/link/Protocol/index.vue'), 'utf8')
  assert.ok(listSfc.includes("defineOptions({ name: 'ProtocolListPage' })"))
  assert.ok(listSfc.includes('mode="TABLE"'))
  assert.ok(listSfc.includes('v-if="loadedSuccessfully && !loadError"'))
  assert.ok(listSfc.includes('<TableActions>'))

  const listHook = readFileSync(resolve(moduleRoot, 'views/link/Protocol/hooks/useProtocolList.ts'), 'utf8')
  assert.ok(listHook.includes("value === 'true' && canCreate.value"))

  const saveHook = readFileSync(resolve(moduleRoot, 'views/link/Protocol/Save/useProtocolSave.ts'), 'utf8')
  const lockIdx = saveHook.indexOf('loading.value = true')
  const validateIdx = saveHook.indexOf('await formRef.value?.validate()')
  assert.ok(lockIdx > 0 && validateIdx > lockIdx, 'loading lock must be acquired before form validation')
  assert.ok(saveHook.includes('fileLoading.value = false'))
  assert.ok(saveHook.includes('mergeProtocolConfiguration'))
})

test('useProtocolList keeps raw terms for URL q round-trip and builds query terms once, and retries failed first page at pageIndex 0', async () => {
  const vue = await import('vue')
  const route = vue.reactive({ query: {} })
  const replacedQueries = []
  const listCalls = []
  let failNextFirstPage = false

  const mockBuildQueryFilter = (terms = []) => ({
    terms: terms.map((term) => {
      if (term.termType === 'like') {
        const val = String(term.value ?? '')
        return { ...term, value: `%${val.replace(/%/g, '\\%')}%` }
      }
      if (term.termType === 'isnull') {
        return { ...term, value: 1 }
      }
      return { ...term }
    }),
  })
  const mockEncode = (terms = []) => (terms.length ? JSON.stringify(terms) : '')
  const mockDecode = (raw) => (typeof raw === 'string' && raw ? JSON.parse(raw) : [])

  const loader = runtimeModules({
    'vue-router': {
      useRoute: () => route,
      useRouter: () => ({
        replace: async ({ query }) => {
          route.query = { ...query }
          replacedQueries.push({ ...query })
        },
      }),
    },
    '@jetlinks-web-core/components/ConditionFilter': {
      buildQueryFilter: mockBuildQueryFilter,
      encodeConditionFilterQuery: mockEncode,
      decodeConditionFilterQuery: mockDecode,
    },
    '@jetlinks-web-core/store': {
      useAuthStore: () => ({ hasPermission: () => true }),
    },
    '@jetlinks-web-core/utils': {
      onlyMessage: () => {},
    },
    '../../../api/link/protocol': {
      getProtocolProviders: async () => ({ status: 200, success: true, result: ['jar', 'local'] }),
    },
    '../../../../api/link/protocol': {
      list: async (params) => {
        listCalls.push(params)
        if (failNextFirstPage) {
          failNextFirstPage = false
          return { status: 200, success: false, message: 'boom' }
        }
        return { status: 200, success: true, result: { data: [], pageIndex: params.pageIndex, pageSize: 12, total: 0 } }
      },
      remove: async () => ({ status: 200, success: true }),
      getProtocolProviders: async () => ({ status: 200, success: true, result: ['jar', 'local'] }),
    },
  })

  const { useProtocolList } = loader.load('views/link/Protocol/hooks/useProtocolList.ts')
  const page = useProtocolList()

  // 1) handleFilterChange reads raw v-model filterTerms for URL ?q= while payload.terms/filter.terms carry built query terms
  const rawTerms = [
    { column: 'name', termType: 'like', value: 'mqtt' },
    { column: 'description', termType: 'isnull', value: undefined },
  ]
  const built = mockBuildQueryFilter(rawTerms)
  page.filterTerms.value = rawTerms
  page.handleFilterChange({ terms: built.terms, filter: built, where: '' })
  await Promise.resolve()

  assert.equal(route.query.q, JSON.stringify(rawTerms))
  assert.equal(page.submittedTerms.value[0].value, '%mqtt%')
  assert.equal(page.tableParams.value.terms[0].value, '%mqtt%')
  assert.equal(page.tableParams.value.terms[1].value, 1)

  // 2) Direct ?q= route restoration populates raw filterTerms and builds query terms once
  const urlRaw = [{ column: 'name', termType: 'like', value: 'coap' }]
  route.query = { q: JSON.stringify(urlRaw) }
  await vue.nextTick()

  assert.equal(page.filterTerms.value[0].value, 'coap')
  assert.equal(page.tableParams.value.terms[0].value, '%coap%')

  // 3) After a failed first-page request, retryLoad forces pageIndex: 0 even if ProTable.reload keeps stale pageIndex: 1
  failNextFirstPage = true
  const abortController = new AbortController()
  await page.loadPage({ pageIndex: 0, pageSize: 12, terms: page.tableParams.value.terms }, { signal: abortController.signal })
  assert.equal(page.loadError.value, true)

  page.tableRef.value = {
    reload: () => {
      // Simulate ProTable.reload overriding with stale page.pageIndex = 1
      void page.loadPage({ pageIndex: 1, pageSize: 12, terms: page.tableParams.value.terms }, { signal: abortController.signal })
    },
  }
  page.retryLoad()
  await Promise.resolve()
  assert.equal(listCalls[listCalls.length - 1].pageIndex, 0)
  assert.ok(replacedQueries.length >= 1)
})

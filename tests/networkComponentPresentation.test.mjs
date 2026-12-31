import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const moduleRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const {
  formatClusterNodeLabel,
  formatNetworkEndpoints,
  getNetworkStatusTone,
  getNetworkTypeDisplayName,
  getNetworkTypeVisualMeta,
} = runtimeModules().load('views/link/Type/networkPresentation.ts')

const labels = {
  publicPrefix: '公网',
  remotePrefix: '远程',
  sharedCluster: '共享配置',
}

test('formatNetworkEndpoints safely handles null, empty cluster and missing configuration without throwing', () => {
  assert.deepEqual(formatNetworkEndpoints(null, labels), {
    primary: null,
    all: [],
    extraCount: 0,
    secure: false,
  })
  assert.deepEqual(formatNetworkEndpoints({ shareCluster: false, cluster: [] }, labels), {
    primary: null,
    all: [],
    extraCount: 0,
    secure: false,
  })
  assert.deepEqual(formatNetworkEndpoints({ shareCluster: true, type: 'MQTT_SERVER', configuration: null }, labels), {
    primary: null,
    all: [],
    extraCount: 0,
    secure: false,
  })
})

test('formatNetworkEndpoints maps protocol schemes by enum value including TLS and multi-node clusters', () => {
  const sharedMqttTls = formatNetworkEndpoints(
    {
      shareCluster: true,
      typeObject: { value: 'MQTT_SERVER', name: 'MQTT Server' },
      configuration: { publicHost: 'broker.example.com', publicPort: 8883, secure: true },
    },
    labels,
  )
  assert.equal(sharedMqttTls.primary?.address, 'mqtts://broker.example.com:8883')
  assert.equal(sharedMqttTls.primary?.prefix, '公网')
  assert.equal(sharedMqttTls.extraCount, 0)
  assert.equal(sharedMqttTls.secure, true)

  const multiNodeTcp = formatNetworkEndpoints(
    {
      shareCluster: false,
      typeObject: { value: 'TCP_SERVER', name: 'TCP Server' },
      cluster: [
        {
          id: 'c-1',
          tagsFilter: [{ column: 'id', value: 'node-01' }],
          configuration: { publicHost: '10.0.0.1', publicPort: 9001, secure: false },
        },
        {
          id: 'c-2',
          tagsFilter: [{ column: 'id', value: 'node-02' }],
          configuration: { remoteHost: '10.0.0.2', remotePort: 9002, secure: false },
        },
      ],
    },
    labels,
  )
  assert.equal(multiNodeTcp.primary?.address, 'tcp://10.0.0.1:9001')
  assert.equal(multiNodeTcp.extraCount, 1)
  assert.equal(multiNodeTcp.all.length, 2)
  assert.equal(multiNodeTcp.all[0].nodeLabel, 'id=node-01')
  assert.equal(multiNodeTcp.all[1].address, 'tcp://10.0.0.2:9002')
  assert.equal(multiNodeTcp.all[1].prefix, '远程')

  const httpTls = formatNetworkEndpoints(
    {
      shareCluster: true,
      type: 'HTTP_SERVER',
      configuration: { publicHost: 'push.example.com', publicPort: 443, secure: true },
    },
    labels,
  )
  assert.equal(httpTls.primary?.address, 'https://push.example.com:443')
})

test('status tone and visual metadata follow JetLinks semantic rules', () => {
  assert.equal(getNetworkStatusTone('enabled'), 'success')
  assert.equal(getNetworkStatusTone('disabled'), 'disabled')
  assert.equal(getNetworkStatusTone('unknown'), 'default')
  assert.equal(getNetworkTypeVisualMeta('MQTT_CLIENT').shortCode, 'MQ-C')
  assert.equal(getNetworkTypeDisplayName({ typeObject: { name: 'MQTT 服务' }, type: 'MQTT_SERVER' }), 'MQTT 服务')
  assert.equal(formatClusterNodeLabel([{ column: 'zone', value: 'east' }], undefined, 0), 'zone=east')
  assert.equal(formatClusterNodeLabel([], 'node-a', 0), 'node-a')
  assert.equal(formatClusterNodeLabel([], undefined, 1), '#2')
})

test('all refactored network component Vue SFCs compile cleanly and have complete zh/en/ja i18n keys', () => {
  const sfcPaths = [
    'views/link/Type/index.vue',
    'views/link/Type/components/NetworkEndpointsCell.vue',
    'views/link/Type/components/NetworkDetailDrawer.vue',
    'views/link/Type/Detail/index.vue',
    'views/link/Type/Detail/LocalAddressSelect.vue',
    'views/link/Type/Detail/NodeSelect.vue',
  ]
  const zh = JSON.parse(readFileSync(resolve(moduleRoot, 'locales/lang/zh.json'), 'utf8'))
  const en = JSON.parse(readFileSync(resolve(moduleRoot, 'locales/lang/en.json'), 'utf8'))
  const ja = JSON.parse(readFileSync(resolve(moduleRoot, 'locales/lang/ja.json'), 'utf8'))
  const keyRegex = /\$t\(\s*['"]([^'"]+)['"]/g

  for (const rel of sfcPaths) {
    const full = resolve(moduleRoot, rel)
    const source = readFileSync(full, 'utf8')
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
    let match
    while ((match = keyRegex.exec(source)) !== null) {
      const key = match[1]
      assert.ok(key in zh, `Missing zh key ${key} in ${rel}`)
      assert.ok(key in en, `Missing en key ${key} in ${rel}`)
      assert.ok(key in ja, `Missing ja key ${key} in ${rel}`)
    }
  }
})

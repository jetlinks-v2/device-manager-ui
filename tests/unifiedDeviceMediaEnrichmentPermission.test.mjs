import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const listSource = await readFile(new URL('../views/device/list/unified/useUnifiedDeviceRows.ts', import.meta.url), 'utf8')
const modulesRoot = process.env.JETLINKS_RUNTIME_MODULES_DIR ? new URL(`file://${process.env.JETLINKS_RUNTIME_MODULES_DIR}/`) : new URL('../../', import.meta.url)
const gatewayProvider = await readFile(new URL('edge-master-ui/deviceListProvider.ts', modulesRoot), 'utf8')
const mediaRegister = await readFile(new URL('jetlinks-media-ui/register.ts', modulesRoot), 'utf8')
const mediaChannelCountApi = await readFile(new URL('jetlinks-media-ui/api/deviceChannelCount.ts', modulesRoot), 'utf8')

test('all devices do not trigger media enrichment before a media category is selected', () => {
  assert.match(listSource, /const selectedProvider = context\.provider[\s\S]*?selectedProvider\?\.enrich[\s\S]*?selectedProvider\.enrich\(data\.filter\(device => device\.category === selectedProvider\.id\), signal\)/)
  assert.doesNotMatch(listSource, /providers\.value\.filter\(provider => provider\.enrich\)/)
})

test('gateway list requests channel counts through the public media capability, not the video device catalogue', () => {
  assert.match(mediaRegister, /queryMediaDeviceChannelCounts/)
  assert.match(mediaChannelCountApi, /request\.post\('\/media\/device\/channel\/_agg'/)
  assert.match(mediaChannelCountApi, /column: 'deviceId', termType: 'in', value: ids/)
  assert.match(gatewayProvider, /accessProvider === MEDIA_GATEWAY_PROVIDER/)
  assert.match(gatewayProvider, /'jetlinks-media-ui', 'apis', 'queryMediaDeviceChannelCounts'/)
  assert.doesNotMatch(gatewayProvider, /useMenuStore|deviceListProviders', 'video'|video\?\.enrich/)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, ref } from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'

function createSaveHook(data, available) {
  const supportedTypes = ref(available)
  const loader = runtimeModules({
    '../useProtocolTypeProviders': {
      useProtocolTypeProviders: () => ({
        supportedTypes,
        typeLabel: type => type || '',
        typeHint: () => '',
        coerceType: type => supportedTypes.value.includes(type) ? type : supportedTypes.value[0],
      }),
    },
    '../../../../api/link/protocol': {
      detail: async () => ({ success: true, result: data || {} }),
      save: async () => ({ success: true }),
      update: async () => ({ success: true }),
    },
    '@jetlinks-web-core/store': { useAuthStore: () => ({ hasPermission: () => true }) },
    '@jetlinks-web-core/hooks': { useTabSaveSuccessBack: () => ({ onBack() {} }) },
    '@jetlinks-web-core/utils': { onlyMessage: () => {} },
  })
  const useProtocolSave = loader.load('views/link/Protocol/Save/useProtocolSave.ts').useProtocolSave
  const scope = effectScope()
  const hook = scope.run(() => useProtocolSave({ data: ref(data), onDone() {} }))
  return { hook, dispose: () => scope.stop() }
}

test('editing exposes only the saved protocol type, including historical types', t => {
  for (const type of ['jar', 'local', 'marketplace', 'legacy']) {
    const { hook, dispose } = createSaveHook({ id: 'protocol-1', type }, ['jar', 'marketplace'])
    t.after(dispose)
    assert.deepEqual(hook.displayTypes.value, [type])
  }
})

test('creation exposes only provider-advertised protocol types', t => {
  const { hook, dispose } = createSaveHook(undefined, ['jar', 'marketplace'])
  t.after(dispose)
  assert.deepEqual(hook.displayTypes.value, ['jar', 'marketplace'])
})

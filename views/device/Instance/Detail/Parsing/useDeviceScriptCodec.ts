import { message } from 'ant-design-vue'
import { computed, onActivated, onDeactivated, reactive, ref, watch } from 'vue'
import { useFullscreen } from '@vueuse/core'
import type * as Monaco from 'monaco-editor'
import { useInstanceStore } from '../../../../../store/instance'
import { getProtocal, testCode, saveDeviceCode, delDeviceCode, queryCodeTips } from '../../../../../api/instance'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { useI18n } from 'vue-i18n'
import { useDeviceRequestSession } from '../../../list/hooks/useDeviceRequestSession'

export interface DeviceScriptCodecConfiguration {
  provider?: string
  deviceId?: string
  configuration?: { script?: string; lang?: string }
}
export type DeviceScriptCodecProps = { codec: DeviceScriptCodecConfiguration | null }
export type DeviceScriptCodecEvents = { (event: 'updated' | 'restored'): void }
interface CodecResponse<T> {
  status?: number
  success?: boolean
  result?: T
  message?: string
}
interface CodecTestResult {
  success?: boolean
  outputs?: unknown[]
  reason?: string
}
function result<T>(response: CodecResponse<T>): T | undefined {
  if (response.status !== 200 && !response.success)
    throw new Error(response.message || `HTTP ${response.status || 500}`)
  return response.result
}

/** 提示、调试和写入分别拥有会话，切换设备或停用后使所有旧回执失效。 */
export function useDeviceScriptCodec(props: Readonly<DeviceScriptCodecProps>, emit: DeviceScriptCodecEvents) {
  const { t: $t } = useI18n()
  const fallback = () => $t('AgentMapping.loadFailed')
  const tipsRequest = useDeviceRequestSession(fallback),
    topicsRequest = useDeviceRequestSession(fallback)
  const testing = useDeviceRequestSession(fallback),
    mutation = useDeviceRequestSession(fallback)
  const defaultValue = () =>
    `//${$t('Parsing.index.217769-20')}\ncodec.onDownstream(function(ctx){\n\n});\n\n//${$t('Parsing.index.217769-21')}\ncodec.onUpstream(function(ctx){\n\n});\n`
  const el = ref<HTMLElement | null>(null)
  const { toggle } = useFullscreen(el)
  const instanceStore = useInstanceStore()
  const topTitle = ref('edit'),
    readOnly = ref(true),
    url = ref(''),
    topic = ref(''),
    simulation = ref(''),
    editorValue = ref('')
  const topicList = ref<{ value: string }[]>([])
  const resultValue = ref<CodecTestResult>({})
  const typescriptTip = reactive({ typescript: '' })
  const color = computed(() => ({ color: readOnly.value ? '#415ed1' : '#a6a6a6' }))
  const resStyle = computed(() => ({
    'margin-top': '10px',
    ...(typeof resultValue.value.success === 'boolean'
      ? { 'border-color': resultValue.value.success ? 'green' : 'red' }
      : {}),
  }))
  const filterOption = (inputValue: string, option?: { value?: string | number }) =>
    String(option?.value || '').includes(inputValue)
  const isDisabled = computed(() => simulation.value === '' || readOnly.value)
  const resultDisplay = computed(() =>
    resultValue.value.success ? JSON.stringify(resultValue.value.outputs?.[0]) : resultValue.value.reason,
  )
  const error = computed(
    () => mutation.error.value || testing.error.value || tipsRequest.error.value || topicsRequest.error.value,
  )
  let active = true

  function editorInit(_editor: Monaco.editor.IStandaloneCodeEditor, monaco: typeof Monaco) {
    monaco.languages.typescript.javascriptDefaults.setDiagnosticsOptions({
      noSemanticValidation: true,
      noSyntaxValidation: false,
    })
    monaco.languages.typescript.javascriptDefaults.setCompilerOptions({
      allowJs: true,
      checkJs: true,
      allowNonTsExtensions: true,
      target: monaco.languages.typescript.ScriptTarget.ESNext,
      strictNullChecks: false,
      strictPropertyInitialization: true,
      strictFunctionTypes: true,
      strictBindCallApply: true,
      useDefineForClassFields: true,
      moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
      module: monaco.languages.typescript.ModuleKind.CommonJS,
      typeRoots: ['types'],
      lib: ['esnext'],
    })
  }
  function applyCodecFromProps() {
    const codec = props.codec
    const valid = !codec?.deviceId || codec.deviceId === instanceStore.current.id
    editorValue.value = valid && codec?.configuration?.script ? codec.configuration.script : defaultValue()
    readOnly.value = !valid || !codec?.deviceId
    topTitle.value = readOnly.value ? 'edit' : 'rest'
  }
  async function loadMetadata() {
    const device = { ...instanceStore.current }
    if (!device.id || !device.productId) return
    await Promise.all([
      tipsRequest.run(
        async () => result<string>(await queryCodeTips(device.productId, device.id)) || '',
        (value) => {
          typescriptTip.typescript = value
        },
      ),
      topicsRequest.run(
        async () => {
          if (!device.protocol || !device.transport) return []
          const routes =
            result<{ routes?: { topic?: string }[] }>(await getProtocal(device.protocol, device.transport))?.routes ||
            []
          return routes
            .filter((route): route is { topic: string } => typeof route.topic === 'string')
            .map((route) => ({ value: route.topic }))
        },
        (value) => {
          topicList.value = value
        },
      ),
    ])
  }
  async function retry() {
    mutation.error.value = ''
    testing.error.value = ''
    await loadMetadata()
  }
  async function rest() {
    if (mutation.loading.value) return
    const { id, productId } = instanceStore.current
    if (!id || !productId) return
    await mutation.run(
      async () => {
        result(await delDeviceCode(productId, id))
      },
      () => {
        readOnly.value = true
        emit('restored')
        onlyMessage($t('Parsing.index.217769-16'))
      },
    )
  }
  async function saveCodec() {
    if (readOnly.value || mutation.loading.value) return
    const { id, productId } = instanceStore.current
    if (!id || !productId) return
    const body = { provider: 'jsr223', configuration: { script: editorValue.value, lang: 'javascript' } }
    await mutation.run(
      async () => {
        result(await saveDeviceCode(productId, id, body))
      },
      () => {
        onlyMessage($t('Parsing.index.217769-17'))
        emit('updated')
      },
    )
  }
  async function debug() {
    if (testing.loading.value) return
    const mqtt = instanceStore.current.transport === 'MQTT'
    const address = mqtt ? topic.value : url.value
    if (!address) {
      onlyMessage($t(mqtt ? 'Parsing.index.217769-18' : 'Parsing.index.217769-19'), 'error')
      return
    }
    const body = {
      headers: mqtt ? { topic: address } : { url: address },
      configuration: { script: editorValue.value, lang: 'javascript' },
      provider: 'jsr223',
      payload: simulation.value,
    }
    await testing.run(
      async () => result<CodecTestResult>(await testCode(body)) || {},
      (value) => {
        resultValue.value = value
      },
    )
  }
  function cancelTest() {
    testing.invalidate()
  }
  watch(() => props.codec, applyCodecFromProps, { deep: true, immediate: true })
  watch(
    [
      () => instanceStore.current.id,
      () => instanceStore.current.productId,
      () => instanceStore.current.protocol,
      () => instanceStore.current.transport,
    ],
    () => {
      for (const request of [tipsRequest, topicsRequest, testing, mutation]) {
        request.invalidate()
        request.error.value = ''
      }
      typescriptTip.typescript = ''
      topicList.value = []
      resultValue.value = {}
      topic.value = ''
      url.value = ''
      simulation.value = ''
      applyCodecFromProps()
      void loadMetadata()
    },
    { immediate: true, flush: 'sync' },
  )
  onDeactivated(() => {
    active = false
  })
  onActivated(() => {
    if (!active) {
      active = true
      void loadMetadata()
    }
  })
  return {
    message,
    saveCodec,
    savingConfig: mutation.loading,
    $t,
    el,
    toggle,
    instanceStore,
    topTitle,
    readOnly,
    url,
    topic,
    topicList,
    simulation,
    loading: testing.loading,
    editorValue,
    typescriptTip,
    color,
    resStyle,
    filterOption,
    isDisabled,
    resultDisplay,
    editorInit,
    rest,
    debug,
    error,
    retry,
    cancelTest,
  }
}

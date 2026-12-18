import { computed, onActivated, onDeactivated, ref, shallowRef, watch } from 'vue'
import { createAccessDocumentRenderer } from './createAccessDocumentRenderer'
import { getProviders } from '../../../../../api/product'
import { existsDevicePrincipalSupport, getDevicePrincipal, queryDeviceAccessDetail } from '../../../../../api/instance'
import { useInstanceStore } from '../../../../../store/instance'
import { useMenuStore } from '@jetlinks-web-core/store/menu'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import useClipboard from 'vue-clipboard3'
import { useDeviceRequestSession } from '../../../list/hooks/useDeviceRequestSession'

type AccessGuidePrincipal = Parameters<
  ReturnType<typeof createAccessDocumentRenderer>['renderDocumentWithBuiltins']
>[1]['principals'][number]

interface AccessProvider {
  id: string
  description?: string
}
interface AccessGuideDetail {
  id?: string
  name?: string
  description?: string
  provider?: string
  channelInfo?: { addresses?: { address: string; health?: number }[] }
  transportDetail?: { document?: string; [key: string]: unknown }
}
interface GuideResponse<T> {
  status?: number
  success?: boolean
  message?: string
  result?: T
}
function requireSuccess<T>(response: GuideResponse<T>): T | undefined {
  if (response.status !== 200 && !response.success)
    throw new Error(response.message || `HTTP ${response.status || 500}`)
  return response.result
}

/** 凭证、接入配置和文档在同一设备会话内原子接受，取消后不再请求旧设备凭证。 */
export function useInstanceAccessGuide() {
  const { t: $t } = useI18n()
  const { renderDocumentWithBuiltins } = createAccessDocumentRenderer()
  const { toClipboard } = useClipboard()
  const instanceStore = useInstanceStore()
  const menuStore = useMenuStore()
  const request = useDeviceRequestSession(() => $t('AgentMapping.loadFailed'))
  const auxiliaryError = ref('')
  const empty = ref(false)
  const pluginOnly = ref(false)
  const access = ref<AccessGuideDetail>({})
  const protocolDocument = shallowRef('')
  const dataSource = ref<AccessProvider[]>([])
  const principalRef = ref<{ refresh?: () => void } | null>(null)
  const protocolDocBodyRef = ref<HTMLElement | null>(null)
  const showProtocolDoc = computed(() => !!protocolDocument.value)
  const providerDesc = computed(
    () => dataSource.value.find((item) => item.id === access.value.provider)?.description || '',
  )
  let active = true

  async function load() {
    request.invalidate()
    request.error.value = ''
    auxiliaryError.value = ''
    empty.value = false
    pluginOnly.value = false
    access.value = {}
    protocolDocument.value = ''
    const device = { ...instanceStore.current }
    if (!device.id) {
      empty.value = true
      return
    }
    await request.run(
      async (signal) => {
        async function optional<T>(read: () => Promise<T>): Promise<{ value?: T; error: string }> {
          try {
            return { value: await read(), error: '' }
          } catch (reason) {
            return { error: reason instanceof Error ? reason.message : $t('AgentMapping.loadFailed') }
          }
        }
        const [support, accessResponse, providers] = await Promise.all([
          optional(async () => requireSuccess<boolean>(await existsDevicePrincipalSupport())),
          queryDeviceAccessDetail(device.id) as Promise<GuideResponse<AccessGuideDetail>>,
          optional(async () => requireSuccess<AccessProvider[]>(await getProviders()) || []),
        ])
        signal.throwIfAborted()
        const detail = requireSuccess(accessResponse)
        // 凭证与 Provider 描述属于可选能力，失败时仍显示主要详情和可渲染的文档。
        const principalResult =
          support.value && detail
            ? await optional(
                async () => requireSuccess<AccessGuidePrincipal[]>(await getDevicePrincipal(device.id)) || [],
              )
            : { value: [], error: '' }
        signal.throwIfAborted()
        return {
          detail,
          providers: providers.value || [],
          principals: principalResult.value || [],
          auxiliaryError: [support.error, providers.error, principalResult.error].filter(Boolean).join(' · '),
        }
      },
      ({ detail, providers, principals, auxiliaryError: warning }) => {
        auxiliaryError.value = warning
        dataSource.value = providers
        access.value = detail || {}
        empty.value = !detail
        pluginOnly.value = detail?.provider === 'plugin_gateway'
        protocolDocument.value = pluginOnly.value
          ? ''
          : renderDocumentWithBuiltins(detail?.transportDetail?.document, {
              device,
              access: detail,
              config: detail?.transportDetail || {},
              principals,
            })
      },
    )
  }
  async function copyProtocolDocText(text: string) {
    if (!text.trim()) {
      onlyMessage($t('InstanceDeviceAccess.952800-35'), 'warning')
      return
    }
    try {
      await toClipboard(text)
      onlyMessage($t('InstanceDeviceAccess.952800-7'))
    } catch {
      onlyMessage($t('InstanceDeviceAccess.952800-36'), 'error')
    }
  }
  function onProtocolDocClick(event: MouseEvent) {
    const root = protocolDocBodyRef.value
    const target = event.target
    if (!root || !(target instanceof Element)) return
    const element = target.closest('[data-copy], [copy-content]')
    if (!element || !root.contains(element)) return
    event.preventDefault()
    event.stopPropagation()
    const value = element.getAttribute(element.hasAttribute('data-copy') ? 'data-copy' : 'copy-content') || ''
    void copyProtocolDocText(value.trim() ? value : (element.textContent || '').trim())
  }
  function onConfigSaved() {
    principalRef.value?.refresh?.()
    void load()
  }
  function jumpProduct() {
    menuStore.jumpPage('device/Product/Detail', { params: { id: instanceStore.current.productId, tab: 'Device' } })
  }
  watch(
    () => instanceStore.current.id,
    () => {
      void load()
    },
    { immediate: true, flush: 'sync' },
  )
  onDeactivated(() => {
    active = false
  })
  onActivated(() => {
    if (!active) {
      active = true
      void load()
    }
  })
  return {
    $t,
    loading: request.loading,
    error: request.error,
    auxiliaryError,
    retry: load,
    empty,
    pluginOnly,
    access,
    protocolDocument,
    principalRef,
    protocolDocBodyRef,
    showProtocolDoc,
    providerDesc,
    onProtocolDocClick,
    onConfigSaved,
    jumpProduct,
  }
}

import { computed, ref, shallowRef, onScopeDispose, type InjectionKey } from 'vue'
import { productCode, getTransparentCodecSupports } from '../../../../../api/instance'

type CodecProvider = { id: string; name?: string }
export type ProductCodecSupport = ReturnType<typeof createProductCodecSupport>
export const productCodecSupportKey: InjectionKey<ProductCodecSupport> = Symbol('productCodecSupport')

/** 详情导航与编辑器共用后端能力，解析器类型由实际注册结果决定。 */
export function createProductCodecSupport() {
  const providers = shallowRef<CodecProvider[]>()
  const failed = ref(false)
  let pending: Promise<NonNullable<typeof providers.value>> | undefined
  function load(refresh = false): Promise<CodecProvider[]> {
    if (pending) return pending
    if (!refresh && providers.value) return Promise.resolve(providers.value)
    failed.value = false
    const request: Promise<CodecProvider[]> = getTransparentCodecSupports().then((response: { success?: boolean; status?: number; result?: unknown }) => {
      if (response.status !== 200 || response.success === false || !Array.isArray(response.result)) throw new Error('Failed to load codec providers')
      providers.value = response.result.filter((option): option is CodecProvider => typeof option?.id === 'string' && !!option.id.trim())
      return providers.value
    }).catch((error: unknown) => { failed.value = true; throw error }).finally(() => { pending = undefined })
    pending = request
    return request
  }
  return { providers, failed, load }
}

interface ProductCodec {
  provider?: string
  configuration?: { script?: string; lang?: string; [key: string]: unknown }
}

/** 按实际解析器读取与构建配置；项目和后台共用编辑逻辑。 */
export function useProductCodec(productId: () => string | undefined, defaultScript: string) {
  const editorValue = ref('')
  const codec = ref<ProductCodec>()
  const codecLoading = ref(false)
  const codecFailed = ref(false)
  let request = 0
  onScopeDispose(() => { request++ })
  const editorLanguage = computed(() => codec.value && codec.value.provider !== 'jsr223' && typeof codec.value.configuration?.script !== 'string' ? 'json' : 'javascript')

  function selectProvider(provider: string) {
    if (provider === codec.value?.provider) return
    codec.value = provider === 'jsr223'
      ? { provider, configuration: { script: defaultScript, lang: 'javascript' } }
      : { provider, configuration: {} }
    editorValue.value = provider === 'jsr223' ? defaultScript : '{}'
  }

  function buildProductCode(): ProductCodec {
    if (editorLanguage.value === 'json') {
      const configuration: unknown = JSON.parse(editorValue.value)
      if (!configuration || typeof configuration !== 'object' || Array.isArray(configuration)) throw new Error('Invalid codec configuration')
      return { provider: codec.value?.provider, configuration: configuration as ProductCodec['configuration'] }
    }
    return {
      provider: codec.value?.provider || 'jsr223',
      configuration: { ...codec.value?.configuration, script: editorValue.value, lang: codec.value?.configuration?.lang || 'javascript' },
    }
  }

  async function getProductCode() {
    const id = productId()
    const currentRequest = ++request
    if (!id) return
    codecLoading.value = true
    codecFailed.value = false
    try {
      const res = await productCode(id)
      if (currentRequest !== request || id !== productId()) return
      if (res.status !== 200 || res.success === false) throw new Error('Failed to load product codec')
      codec.value = res.result as ProductCodec | undefined
      editorValue.value = editorLanguage.value === 'javascript'
        ? codec.value?.configuration?.script ?? defaultScript : JSON.stringify(codec.value?.configuration ?? {}, null, 2)
    } catch {
      if (currentRequest !== request || id !== productId()) return
      codecFailed.value = true
      codec.value = undefined
      editorValue.value = ''
    } finally {
      if (currentRequest === request) codecLoading.value = false
    }
  }

  return { codec, editorValue, editorLanguage, codecLoading, codecFailed, getProductCode, buildProductCode, selectProvider }
}

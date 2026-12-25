import { computed, nextTick, onActivated, onDeactivated, onMounted, onScopeDispose, provide, ref, watch, type InjectionKey, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useProductStore } from '../../../../../store/product'
import { useMenuStore } from '@jetlinks-web-core/store/menu'
import { useAuthStore } from '@jetlinks-web-core/store'
import { EventEmitter } from '@jetlinks-web-core/utils'
import { Modal } from 'ant-design-vue'
import { _deploy } from '../../../../../api/product'
import { hasProductCreatedGuide, updateProductCreatedGuide } from '../../hooks/useProductCreatedGuide'
import { isProjectRuntime } from '@jetlinks-web-core/utils/project-runtime'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'
import type { ProductDetailTabKey } from '../detailTabs'

export const productAccessSelectorRegisterKey: InjectionKey<(open: () => void) => () => void> =
  Symbol('productAccessSelectorRegister')

/** 产品创建引导只在显式 onboarding 路由中订阅事件，停用时释放监听和延迟任务。 */
export function useProductDetailOnboarding(activeTab: Ref<ProductDetailTabKey>, handleTabChange: (tab: ProductDetailTabKey) => void, refreshCurrent: () => Promise<unknown>) {
const { t: $t } = useI18n()
const route = useRoute(), router = useRouter(), productStore = useProductStore(), menuStore = useMenuStore()
const auth = useAuthStore()
const activeTabView = ref<{ openAccessSelector?: () => void }>()
const registeredAccessSelector = ref<(() => void) | undefined>()
provide(productAccessSelectorRegisterKey, (open: () => void) => {
  registeredAccessSelector.value = open
  return () => {
    if (registeredAccessSelector.value === open) registeredAccessSelector.value = undefined
  }
})
let openingAccessGuide = false, active = true, subscribed = false
let timer: ReturnType<typeof setTimeout> | undefined, releaseWait: (() => void) | undefined
const isCreatedProductOnboarding = computed(() => (!isProjectRuntime() || isPrivateDeployment()) && route.query.onboarding === 'product-created' && hasProductCreatedGuide(typeof route.params.id === 'string' ? route.params.id : undefined))
function waitForAccess() {
  return new Promise<void>(resolve => { releaseWait = resolve; timer = setTimeout(() => { timer = undefined; releaseWait = undefined; resolve() }, 350) })
}
function returnToCreatedProductGuide() {
  const productId = typeof route.params.id === 'string' ? route.params.id : productStore.current?.id
  if (!productId) return
  menuStore.jumpPage('device/Product', { query: { productOnboarding: 'resume', productId } })
}

/** Handles the only two transitions that may interrupt a newly-created product's detail workflow. */
function promptEnableProduct() {
  const productId = typeof route.params.id === 'string' ? route.params.id : productStore.current?.id
  const canEnable = () => active && isCreatedProductOnboarding.value &&
    (route.params.id ?? productStore.current?.id) === productId && auth.hasPermission('device/Product:action')
  if (!productId || !canEnable()) return
  Modal.confirm({
    title: $t('DialogTips.index.379211-29'),
    content: $t('DialogTips.index.379211-30'),
    okText: $t('DialogTips.index.379211-27'),
    cancelText: $t('DialogTips.index.379211-17'),
    onOk: async () => {
      if (!canEnable()) return
      const response = await _deploy(productId)
      if (response?.status !== 200 || response?.success === false || !canEnable()) return response
      updateProductCreatedGuide(productId, { enabled: true })
      await refreshCurrent()
      if (canEnable()) returnToCreatedProductGuide()
      return response
    },
    onCancel: returnToCreatedProductGuide,
  })
}

function handleAccessConfigured(data: { id?: string }) {
  const productId = typeof route.params.id === 'string' ? route.params.id : productStore.current?.id
  if (!productId || data?.id !== productId || !isCreatedProductOnboarding.value) return
  updateProductCreatedGuide(productId, { accessConfigured: true, accessProvider: productStore.current?.accessProvider })
  Modal.confirm({
    title: $t('DialogTips.index.379211-31'),
    content: $t('DialogTips.index.379211-32'),
    okText: $t('DialogTips.index.379211-20'),
    cancelText: $t('DialogTips.index.379211-17'),
    onOk: () => handleTabChange('Metadata'),
    onCancel: returnToCreatedProductGuide,
  })
}

function handleMetadataChanged(data: { type?: string; id?: string }) {
  const productId = typeof route.params.id === 'string' ? route.params.id : productStore.current?.id
  if (!productId || data?.type !== 'product' || data.id !== productId || !isCreatedProductOnboarding.value)
    return
  updateProductCreatedGuide(productId, { metadataSaved: true })
  promptEnableProduct()
}

watch(
  [() => route.query.guide, activeTab, activeTabView, registeredAccessSelector, () => productStore.current?.id],
  async ([guide, tab, view, openRegistered, productId]) => {
    if (!active) return
    if (guide === 'enable-product' && productId && isCreatedProductOnboarding.value) {
      const { guide: _guide, ...query } = route.query
      await router.replace({ query })
      promptEnableProduct()
      return
    }
    const openSelector = view?.openAccessSelector ?? openRegistered
    if (
      guide !== 'configure-access' ||
      tab !== 'Device' ||
      !productId ||
      !openSelector ||
      openingAccessGuide
    )
      return

    // Route intent is consumed only once the async access tab exposes its stable command.
    openingAccessGuide = true
    try {
      await nextTick()
      // Leave the product summary visible briefly before presenting the next configuration step.
      await waitForAccess()
      if (!active || productStore.current?.id !== productId || route.query.guide !== 'configure-access') return
      openSelector()
      const { guide: _guide, ...query } = route.query
      await router.replace({ query })
    } finally {
      openingAccessGuide = false
    }
  },
  { flush: 'post' }
)


function subscribe() {
  active = true
  if (subscribed) return
  subscribed = true
  EventEmitter.subscribe(['ProductAccessConfigured'], handleAccessConfigured)
  EventEmitter.subscribe(['MetadataChanged'], handleMetadataChanged)
}
function cleanup() {
  active = false
  if (timer) clearTimeout(timer)
  releaseWait?.()
  releaseWait = undefined
  timer = undefined
  if (!subscribed) return
  subscribed = false
  EventEmitter.unSubscribe(['ProductAccessConfigured'], handleAccessConfigured)
  EventEmitter.unSubscribe(['MetadataChanged'], handleMetadataChanged)
}
onMounted(subscribe)
onActivated(subscribe)
onDeactivated(cleanup)
onScopeDispose(cleanup)
return { activeTabView, isCreatedProductOnboarding }
}

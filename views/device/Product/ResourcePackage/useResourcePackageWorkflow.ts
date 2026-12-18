import type { FormInstance } from 'ant-design-vue'
import type { ResourcePackageProduct } from './resourcePackageTypes'
import type { Rule } from 'ant-design-vue/es/form'
import { computed, onBeforeUnmount, reactive, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { filterSelectNode } from '@jetlinks-web-core/utils'
import { device } from '../../../../assets'
import {
  type ProductResourcePackageManifest,
  type ProductResourcePackageParseResult,
} from '../../../../api/product'
import { useResourcePackageOptions } from './useResourcePackageOptions'
import { useResourcePackageProgress } from './useResourcePackageProgress'
import { createPackageSession } from './resourcePackageData'
import { useResourcePackageFiles } from './useResourcePackageFiles'
import { useResourcePackagePreflight } from './useResourcePackagePreflight'
import type { ProductTransferType } from '../hooks/useProductTransfer'


export const useResourcePackageWorkflow = (
  emit: (event: 'success') => void,
  importType: Ref<ProductTransferType>,
) => {
const { t: $t } = useI18n()

const visible = ref(false)
const step = ref(0)
const maxReachableStep = ref(0)
const loading = ref(false)
const parsed = ref<ProductResourcePackageParseResult>()
const packageFile = ref<File>()
const productFormRef = ref<FormInstance>()
const product = reactive<ResourcePackageProduct>({})
const metadataVisible = ref(false)
const showSelectionValidation = ref(false)
const preflight = useResourcePackagePreflight()
const resourceTypes = [
  { key: 'gateway', label: 'Product.resourcePackage.001-26' },
  { key: 'network', label: 'Product.resourcePackage.001-25' },
  { key: 'protocol', label: 'Product.resourcePackage.001-22' },
  { key: 'certificate', label: 'Product.resourcePackage.001-24' },
  { key: 'plugin', label: 'Product.resourcePackage.001-23' },
] as const
const imageTypes = ['image/jpeg', 'image/png', 'image/jfif', 'image/pjp']
const productRules = computed<Record<string, Rule[]>>(() => ({
  name: [{ required: true, message: $t('Product.resourcePackage.001-42'), trigger: 'blur' }, { max: 64, message: $t('Product.resourcePackage.001-43'), trigger: 'blur' }],
  deviceType: [{ required: true, message: $t('Product.resourcePackage.001-44'), trigger: 'change' }],
  describe: [{ max: 200, message: $t('Product.resourcePackage.001-45'), trigger: 'blur' }],
}))
const deviceTypes = computed(() => [
  { label: $t('Save.index.912481-11'), value: 'device', iconUrl: device.deviceType1, tooltip: $t('Save.index.912481-12') },
  { label: $t('Save.index.912481-13'), value: 'childrenDevice', iconUrl: device.deviceType2, tooltip: $t('Save.index.912481-14') },
  { label: $t('Save.index.912481-15'), value: 'gateway', iconUrl: device.deviceType3, tooltip: $t('Save.index.912481-16') },
])
const session = createPackageSession()

const manifest = computed<ProductResourcePackageManifest | undefined>(() => parsed.value?.manifest)
const options = useResourcePackageOptions(product, manifest, session)
const { deviceTypeDisabled, categoryTree, resourceSelections, localOptions, localNetworks, changeCategory, changeDeviceType } = options
const storagePolicyOptions = computed(() => preflight.environment.value.storagePolicies.map(item => ({ label: item.name, value: item.id })))
const preflightErrors = preflight.errors
const storagePolicyError = computed(() => preflight.isStoragePolicyAvailable(product.storePolicy)
  ? undefined
  : $t('Product.resourcePackage.001-57'))
// 存储策略在基础信息步骤已单独处理，设备接入页只展示接入资源的校验结果。
const accessPreflightErrors = computed(() => preflightErrors.value
  .filter(error => error !== $t('Product.resourcePackage.001-57')))
const hasAccessResources = computed(() => resourceTypes
  .some(type => !!manifest.value?.accessResources?.[type.key]))
const isBasicImport = computed(() => importType.value === 'basic')
const isResultStep = computed(() => isBasicImport.value ? step.value === 2 : step.value === 3)
const visibleSteps = computed(() => isBasicImport.value
  ? [
      { key: 'upload', label: 'Product.transfer.001-9' },
      { key: 'basic', label: 'Product.resourcePackage.001-38' },
      { key: 'result', label: 'Product.resourcePackage.001-3' },
    ]
  : [
      { key: 'upload', label: 'Product.transfer.001-9' },
      { key: 'basic', label: 'Product.resourcePackage.001-38' },
      { key: 'access', label: 'Product.resourcePackage.001-39' },
      { key: 'result', label: 'Product.resourcePackage.001-3' },
    ])
const visibleStep = computed(() => {
  if (isResultStep.value) return visibleSteps.value.length - 1
  return step.value
})
const canJumpToStep = (targetStep: number) => !isResultStep.value
  && targetStep < visibleSteps.value.length - 1
  && targetStep <= maxReachableStep.value
const changeStep = async (targetStep: number) => {
  if (!canJumpToStep(targetStep)) return
  const current = session.current()
  if (step.value === 1 && targetStep > step.value) {
    try {
      await productFormRef.value?.validate()
    } catch {
      return
    }
    if (!session.accepts(current) || storagePolicyError.value) return
    validate()
  }
  step.value = targetStep
}
const dependentResourceTypes = computed(() => resourceTypes
  .filter(type => type.key !== 'gateway' && !!manifest.value?.accessResources?.[type.key]))
const isLocalGateway = computed(() => resourceSelections.gateway?.source === 'LOCAL')
const gatewayProviderName = computed(() => {
  const provider = preflight.environment.value.gatewayProviders
    .find(item => (item.value || item.id || item.provider) === product.accessProvider)
  return provider?.name || provider?.text || product.accessProvider
})
const metadataPreview = computed(() => {
  const metadata = product.metadata
  if (!metadata) return undefined
  try {
    return typeof metadata === 'string' ? JSON.parse(metadata) : metadata
  } catch {
    return metadata
  }
})
const hasIncompleteLocalSelection = computed(() => Object
  .values(resourceSelections)
  .some(resource => resource?.source === 'LOCAL' && !resource.id))
const { progress, importing, progressStatus, formatProgressMessage, startBasicImport, startImport, stop, resetProgress } = useResourcePackageProgress({
  session, step, product, parsed, packageFile, manifest, isLocalGateway, resourceSelections, localOptions, emit,
})
const canContinue = computed(() => {
  if (step.value === 0) return !!parsed.value
  return true
})

const show = () => {
  reset()
  visible.value = true
}

const reset = () => {
  step.value = 0
  maxReachableStep.value = 0
  loading.value = false
  parsed.value = undefined
  packageFile.value = undefined
  metadataVisible.value = false
  showSelectionValidation.value = false
  Object.keys(product).forEach(key => delete product[key])
  session.next()
  preflight.cancel?.()
  options.resetOptions()
  resetProgress()
}

const close = () => {
  loading.value = false
  // 取消 NDJSON 订阅后立即复位，避免下次打开弹窗被上一次导入状态阻塞。
  session.next()
  preflight.cancel?.()
  stop()
  visible.value = false
}

const { beforeUpload, prepareBasicProduct } = useResourcePackageFiles({
  session, product, parsed, packageFile, loading, step, maxReachableStep, reset, preflight, options, hasAccessResources, validate: () => validate(),
})

const validate = () => {
  if (isLocalGateway.value) {
    return preflight.validate(product)
  }
  const selectedNetwork = resourceSelections.network
  const network = selectedNetwork
    ? selectedNetwork.source === 'PACKAGE' ? selectedNetwork : undefined
    : manifest.value?.accessResources?.network
  return preflight.validate(product, network, localNetworks.value)
}

const handleGatewaySelection = () => {
  // 本地资源切换期间只重算预检，不在用户真正提交前显示“请选择”提示。
  showSelectionValidation.value = false
  if (isLocalGateway.value) {
    dependentResourceTypes.value.forEach(type => delete resourceSelections[type.key])
  }
  validate()
}

const handleResourceSelection = () => {
  showSelectionValidation.value = false
  validate()
}

let transitioning = false
const next = async () => {
  if (transitioning || importing.value) return
  const current = session.current()
  transitioning = true
  try {
  if (step.value === 0) return
  if (step.value === 1) {
    try {
      await productFormRef.value?.validate()
    } catch {
      return
    }
    if (!session.accepts(current) || storagePolicyError.value) return
    showSelectionValidation.value = false
    if (isBasicImport.value) {
      if (!validate()) return
      startBasicImport()
      return
    }
    // 使用当前基础信息重算预检，避免资源包原始存储策略的历史错误带入下一步。
    validate()
    step.value = 2
    maxReachableStep.value = 2
    return
  }
  if (step.value === 2) {
    showSelectionValidation.value = true
    if (hasIncompleteLocalSelection.value) return
    if (!validate()) return
    startImport()
  }
  } finally { transitioning = false }
}

const previous = () => {
  step.value -= 1
}



  onBeforeUnmount(close)

  return {
    visible,
    step,
    loading,
    importing,
    productFormRef,
    product,
    deviceTypeDisabled,
    metadataVisible,
    preflightErrors,
    accessPreflightErrors,
    storagePolicyError,
    showSelectionValidation,
    categoryTree,
    resourceSelections,
    localOptions,
    manifest,
    storagePolicyOptions,
    dependentResourceTypes,
    isLocalGateway,
    gatewayProviderName,
    metadataPreview,
    hasIncompleteLocalSelection,
    hasAccessResources,
    isBasicImport,
    isResultStep,
    visibleSteps,
    visibleStep,
    canJumpToStep,
    changeStep,
    validate,
    canContinue,
    imageTypes,
    productRules,
    deviceTypes,
    beforeUpload,
    prepareBasicProduct,
    changeCategory,
    changeDeviceType,
    handleGatewaySelection,
    handleResourceSelection,
    filterSelectNode,
    next,
    previous,
    progress,
    progressStatus,
    formatProgressMessage,
    close,
    show,
  }
}

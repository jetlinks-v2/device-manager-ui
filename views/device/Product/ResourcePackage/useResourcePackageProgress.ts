import { cloneDeep } from 'lodash-es'
import { toRaw, ref, type Ref, type ComputedRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { importProductResourcePackage, updateDevice, type ProductResourcePackageImportProgress, type ProductResourcePackageManifest, type ProductResourcePackageParseResult } from '../../../../api/product'
import { productErrorMessage } from '../services/productError'
import type { LocalResourceOption, ResourcePackageProduct, ResourceSelection } from './resourcePackageTypes'
import type { PackageSession } from './resourcePackageData'
interface ImportContext {
  session: PackageSession
  step: Ref<number>
  product: ResourcePackageProduct
  parsed: Ref<ProductResourcePackageParseResult | undefined>
  packageFile: Ref<File | undefined>
  manifest: ComputedRef<ProductResourcePackageManifest | undefined>
  isLocalGateway: ComputedRef<boolean>
  resourceSelections: Partial<Record<string, ResourceSelection>>
  localOptions: Record<string, LocalResourceOption[]>
  emit: (event: 'success') => void
}
/** 导入进度只接受当前会话；关闭时同时取消 NDJSON 和 JSON 导入的状态回写。 */
export function useResourcePackageProgress(context: ImportContext) {
const { t: $t } = useI18n()
const { session, step, product, parsed, packageFile, manifest, isLocalGateway, resourceSelections, localOptions, emit } = context
const progress = ref<ProductResourcePackageImportProgress[]>([]), importing = ref(false)
let subscription: { unsubscribe: () => void } | undefined
const startBasicImport = async () => {
  if (importing.value) return
  const current = session.current()
  importing.value = true
  step.value = 2
  try {
    const response = await updateDevice(cloneDeep(toRaw(product)))
    if (!session.accepts(current)) return
    if (response.status !== 200) {
      throw new Error($t('Product.index.660348-19'))
    }
    progress.value.push({
      type: 'completed',
      message: $t('Product.transfer.001-12', { name: product.name }),
    })
    emit('success')
  } catch (error) {
    if (!session.accepts(current)) return
    progress.value.push({
      type: 'error',
      stage: 'import',
      message: productErrorMessage(error, $t('Product.index.660348-19')),
    })
  } finally {
    if (session.accepts(current)) importing.value = false
  }
}

const progressStatus = (type: string) => {
  if (type === 'error') return 'error'
  return type === 'success' || type === 'completed' ? 'success' : 'processing'
}

const formatProgressMessage = (event: ProductResourcePackageImportProgress) => {
  if (!event.resourceType || !event.action) return event.message || ''
  const resourceType = getProgressResourceTypeLabel(event.resourceType)
  const resourceName = getProgressResourceName(event)
  if (!resourceType || !resourceName) return event.message || ''
  const actionMessageKeys: Record<string, string> = {
    create: 'Product.resourcePackage.001-66',
    save: 'Product.resourcePackage.001-66',
    update: 'Product.resourcePackage.001-67',
    reference: 'Product.resourcePackage.001-68',
  }
  const messageKey = actionMessageKeys[event.action]
  return messageKey ? $t(messageKey, { resourceType, name: resourceName }) : event.message || ''
}

const getProgressResourceTypeLabel = (resourceType: string) => {
  const labels: Record<string, string> = {
    gateway: 'Product.resourcePackage.001-26',
    network: 'Product.resourcePackage.001-25',
    protocol: 'Product.resourcePackage.001-22',
    certificate: 'Product.resourcePackage.001-24',
    plugin: 'Product.resourcePackage.001-23',
    category: 'Product.resourcePackage.001-64',
    product: 'Product.resourcePackage.001-63',
    preprocessor: 'Product.resourcePackage.001-65',
  }
  const label = labels[resourceType]
  return label ? $t(label) : undefined
}

const getProgressResourceName = (event: ProductResourcePackageImportProgress) => {
  const resourceId = event.resourceId
  if (!resourceId) return undefined
  const resourceType = event.resourceType
  if (!resourceType) return resourceId
  if (resourceType === 'product') return product.name || resourceId
  if (resourceType === 'category') {
    return manifest.value?.categories?.find(item => item.id === resourceId)?.name || resourceId
  }
  if (resourceType === 'preprocessor') {
    return manifest.value?.preprocessors?.find(item => item.id === resourceId)?.name || resourceId
  }
  const localResource = resourceSelections[resourceType]?.source === 'LOCAL'
    ? localOptions[resourceType]?.find(item => item.value === resourceId)
    : undefined
  return localResource?.label || manifest.value?.accessResources?.[resourceType]?.name || resourceId
}

/** 仅接受后端 NDJSON 返回的阶段记录，避免异常载荷进入导入结果列表。 */
const isImportProgress = (value: unknown): value is ProductResourcePackageImportProgress =>
  Boolean(value && typeof value === 'object' && 'type' in value && typeof value.type === 'string')

const startImport = () => {
  if (!parsed.value || !packageFile.value || importing.value) return
  const current = session.current()
  importing.value = true
  step.value = 3
  const data = new FormData()
  data.append('file', packageFile.value)
  data.append('request', new Blob([JSON.stringify({
    accessMode: isLocalGateway.value ? 'LOCAL_GATEWAY' : 'PACKAGE',
    gatewayId: isLocalGateway.value ? resourceSelections.gateway?.id : undefined,
    product,
    categories: manifest.value!.categories,
    // 只提交本地引用的 ID，不回传资源配置或 ZIP 的预览正文。
    resourceSelections: Object.fromEntries(Object.entries(resourceSelections)
      .filter(([, resource]) => resource?.source === 'LOCAL')
      .map(([type, resource]) => [type, { source: 'LOCAL', id: resource?.id }])),
  })], { type: 'application/json' }))
  try {
  subscription = importProductResourcePackage(data).subscribe({
    next: item => {
      if (!session.accepts(current)) return
      if (!isImportProgress(item)) {
        importing.value = false
        progress.value.push({ type: 'error', stage: 'import', message: $t('Product.resourcePackage.001-21') })
        return
      }
      progress.value.push(item)
      if (item.type === 'completed') {
        importing.value = false
        if (!progress.value.some(event => event.type === 'error')) emit('success')
      }
    },
    complete: () => {
      if (!session.accepts(current) || !importing.value) return
      importing.value = false
      if (!progress.value.some(event => event.type === 'error')) progress.value.push({ type: 'error', stage: 'import', message: $t('Product.resourcePackage.001-21') })
    },
    error: (error: unknown) => {
      if (!session.accepts(current)) return
      importing.value = false
      progress.value.push({ type: 'error', stage: 'import', message: productErrorMessage(error, $t('Product.resourcePackage.001-21')) })
    },
  })
  } catch (error) {
    if (session.accepts(current)) { importing.value = false; progress.value.push({ type: 'error', stage: 'import', message: productErrorMessage(error, $t('Product.resourcePackage.001-21')) }) }
  }
}

function stop() { subscription?.unsubscribe(); subscription = undefined; importing.value = false }
function resetProgress() { stop(); progress.value = [] }
return { progress, importing, progressStatus, formatProgressMessage, startBasicImport, startImport, stop, resetProgress }
}

import { onlyMessage } from '@jetlinks-web/utils'
import { useI18n } from 'vue-i18n'
import type { ComputedRef, Ref } from 'vue'
import { parseProductResourcePackage, type ProductResourcePackageParseResult } from '../../../../api/product'
import { device } from '../../../../assets'
import { clearProductAuditFields, getEnumValue, readUtf8File, type PackageSession } from './resourcePackageData'
import type { ResourcePackageProduct } from './resourcePackageTypes'
import type { useResourcePackageOptions } from './useResourcePackageOptions'
import type { useResourcePackagePreflight } from './useResourcePackagePreflight'
import { productErrorMessage } from '../services/productError'
interface PackageFileContext {
  session: PackageSession
  product: ResourcePackageProduct
  parsed: Ref<ProductResourcePackageParseResult | undefined>
  packageFile: Ref<File | undefined>
  loading: Ref<boolean>
  step: Ref<number>
  maxReachableStep: Ref<number>
  reset: () => void
  preflight: ReturnType<typeof useResourcePackagePreflight>
  options: ReturnType<typeof useResourcePackageOptions>
  hasAccessResources: ComputedRef<boolean>
  validate: () => boolean
}
/** 文件选择阶段只准备草稿和资源选项，不执行产品写入。 */
export function useResourcePackageFiles(context: PackageFileContext) {
const { t: $t } = useI18n()
const { session, product, parsed, packageFile, loading, step, maxReachableStep, reset, preflight, options, hasAccessResources, validate } = context
const { loadCategoryTree, loadExistingProduct, loadLocalOptions, loadCompatibleGateways } = options
const beforeUpload = async (file: File) => {
  if (!file.name.toLowerCase().endsWith('.zip')) {
    onlyMessage($t('Product.resourcePackage.001-19'), 'warning')
    return false
  }
  reset()
  const current = session.current()
  loading.value = true
  try {
    const data = new FormData()
    data.append('file', file)
    const response = await parseProductResourcePackage(data)
    if (!session.accepts(current)) return false
    parsed.value = response.result
    if (!parsed.value?.manifest?.product?.id) {
      throw new Error($t('Product.resourcePackage.001-20'))
    }
    packageFile.value = file
    Object.assign(product, JSON.parse(JSON.stringify(parsed.value.manifest.product)))
    product.deviceType = getEnumValue(product.deviceType)
    product.photoUrl = product.photoUrl || device.deviceProduct
    const loadTasks = [preflight.load(() => session.accepts(current)), loadCategoryTree(current), loadExistingProduct(current)]
    if (hasAccessResources.value) {
      loadTasks.push(loadLocalOptions(current), loadCompatibleGateways(current))
    }
    await Promise.all(loadTasks)
    if (!session.accepts(current)) return false
    validate()
    step.value = 1
    maxReachableStep.value = 1
  } catch (error) {
    if (!session.accepts(current)) return false
    onlyMessage(productErrorMessage(error, $t('Product.resourcePackage.001-20')), 'error')
  } finally {
    if (session.accepts(current)) loading.value = false
  }
  return false
}

/** JSON 仅在用户确认后提交；上传阶段只解析、校验并准备基础信息。 */
const prepareBasicProduct = async (file: File) => {
  if (!file.name.toLowerCase().endsWith('.json')) {
    onlyMessage($t('Product.index.660348-23'), 'error')
    return false
  }

  reset()
  const current = session.current()
  loading.value = true
  try {
    const content = await readUtf8File(file)
    if (!session.accepts(current)) return false
    if (!content.trim()) {
      onlyMessage($t('Product.index.660348-24'), 'error')
      return false
    }

    let parsedProduct: object
    try {
      const data: unknown = JSON.parse(content)
      if (!data || Array.isArray(data) || typeof data !== 'object') {
        throw new Error()
      }
      parsedProduct = data
    } catch {
      onlyMessage($t('Product.index.660348-25'), 'error')
      return false
    }

    Object.assign(product, parsedProduct)
    clearProductAuditFields(product)
    delete product.state
    if (!product.name) product.name = `${$t('Product.index.660348-15')}${Date.now()}`
    product.deviceType = getEnumValue(product.deviceType)
    await Promise.all([preflight.load(() => session.accepts(current)), loadCategoryTree(current), loadExistingProduct(current)])
    if (!session.accepts(current)) return false
    if (!product.deviceType) {
      onlyMessage($t('Product.index.660348-26'), 'error')
      return false
    }

    validate()
    step.value = 1
    maxReachableStep.value = 1
  } catch (error) {
    if (!session.accepts(current)) return false
    onlyMessage(productErrorMessage(error, $t('Product.index.660348-19')), 'error')
  } finally {
    if (session.accepts(current)) loading.value = false
  }
  return false
}

return { beforeUpload, prepareBasicProduct }
}

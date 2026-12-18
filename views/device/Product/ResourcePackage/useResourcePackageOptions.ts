import { computed, reactive, ref, type ComputedRef } from 'vue'
import { encodeQuery } from '@jetlinks-web-core/utils'
import { category, queryPluginDriverList, queryProtocolList, queryGatewayList, queryNoPagingPost, type ProductResourcePackageManifest } from '../../../../api/product'
import { certificates, queryNetworkConfigList } from '../../../../api/link/type'
import type { ProductItem } from '../typings'
import { getEnumValue, mergePackageCategories, type PackageSession } from './resourcePackageData'
import type { ResourcePackageProduct, PackageCategory, ResourceSelection, LocalResourceOption, PackageResource } from './resourcePackageTypes'
export type { LocalResourceOption } from './resourcePackageTypes'

/** 资源候选、分类与本地同 ID 产品查询由当前上传会话统一持有。 */
export function useResourcePackageOptions(product: ResourcePackageProduct, manifest: ComputedRef<ProductResourcePackageManifest | undefined>, session: PackageSession) {
const existingProduct = ref<ProductItem>()
const deviceTypeDisabled = computed(() => !!existingProduct.value)
const categoryTree = ref<PackageCategory[]>([])
const resourceSelections = reactive<Partial<Record<string, ResourceSelection>>>({})
const localOptions = reactive<Record<string, LocalResourceOption[]>>({ protocol: [], plugin: [], certificate: [], network: [], gateway: [] })
const localNetworks = ref<PackageResource[]>([])
const loadCompatibleGateways = async (current: number) => {
  const response = await queryGatewayList({
    paging: false,
    terms: [{ column: 'provider', value: manifest.value?.product?.accessProvider, termType: 'eq' }],
  })
  if (!session.accepts(current)) return
  localOptions.gateway = (response.result || []).map((gateway: PackageResource & { id: string; name: string }) => ({
    label: gateway.name,
    value: gateway.id,
    type: getEnumValue(gateway.provider || gateway.type),
    version: gateway.version,
    description: gateway.description || gateway.describe,
    resource: gateway,
  }))
}

/** 为包内各个可替换资源加载本地候选项；网关单独按 accessProvider 过滤。 */
const loadLocalOptions = async (current: number) => {
  const [protocols, plugins, certificatesResult, networks] = await Promise.all([
    queryProtocolList(), queryPluginDriverList(), certificates(), queryNetworkConfigList(),
  ])
  if (!session.accepts(current)) return
  const toOptions = (response: { result?: (PackageResource & { id: string; name: string })[] }) => (response.result || []).map((item) => ({
    label: item.name,
    value: item.id,
    type: getEnumValue(item.type || item.provider),
    version: item.version,
    description: item.description || item.describe,
    resource: item,
  }))
  localOptions.protocol = toOptions(protocols)
  localOptions.plugin = toOptions(plugins)
  localOptions.certificate = toOptions(certificatesResult)
  localOptions.network = toOptions(networks)
  localNetworks.value = networks.result || []
}


const loadCategoryTree = async (current: number) => {
  const response = await category(encodeQuery({ sorts: { sortIndex: 'asc' } }))
  if (!session.accepts(current)) return
  categoryTree.value = mergePackageCategories(response.result || [], manifest.value?.categories?.filter((entry): entry is PackageCategory => typeof entry.id === 'string') || [])
}

/** 同 ID 导入属于更新：以本地产品类型回显并锁定，不能被文件中的类型覆盖。 */
const loadExistingProduct = async (current: number) => {
  if (!product.id) return
  const response = await queryNoPagingPost({
    terms: [{ column: 'id', termType: 'eq', value: product.id }],
  })
  if (!session.accepts(current)) return
  existingProduct.value = (response.result || []).find((item: ProductItem) => item.id === product.id)
  if (existingProduct.value) product.deviceType = getEnumValue(existingProduct.value.deviceType)
}

const changeCategory = (_value: string, label: string | string[]) => {
  product.classifiedName = Array.isArray(label) ? label[0] : label
}

const changeDeviceType = (value: string | string[]) => {
  product.deviceType = existingProduct.value
    ? getEnumValue(existingProduct.value.deviceType)
    : Array.isArray(value) ? value[0] : value
}


function resetOptions() {
  existingProduct.value = undefined
  categoryTree.value = []
  localNetworks.value = []
  Object.keys(resourceSelections).forEach(key => delete resourceSelections[key])
  Object.keys(localOptions).forEach(key => { localOptions[key] = [] })
}
return { existingProduct, deviceTypeDisabled, categoryTree, resourceSelections, localOptions, localNetworks,
  loadCompatibleGateways, loadLocalOptions, loadCategoryTree, loadExistingProduct, changeCategory, changeDeviceType, resetOptions }
}

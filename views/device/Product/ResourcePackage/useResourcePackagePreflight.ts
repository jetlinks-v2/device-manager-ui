import type { PackageResource, ResourcePackageProduct, ResourceConfiguration } from './resourcePackageTypes'
import { getEnumValue } from './resourcePackageData'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { allResources, resourceClusters, supports } from '../../../../api/link/type'
import { queryProductAccessProviders, getStoragList } from '../../../../api/product'

export interface ResourcePackageEnvironment {
  resources: { host: string; ports?: Partial<Record<'TCP' | 'UDP', number[]>> }[]
  clusters: Record<string, unknown>[]
  networkTypes: { id: string }[]
  gatewayProviders: { id?: string; value?: string; provider?: string; name?: string; text?: string }[]
  storagePolicies: { id: string; name: string }[]
}

interface NetworkPortBinding {
  host: string
  port: number
  transport: 'TCP' | 'UDP'
}

/**
 * 复用网络组件页面的环境数据源，为导入确认提供客户端预检；服务端启动仍是最终端口校验。
 */
export const useResourcePackagePreflight = () => {
  const { t: $t } = useI18n()
  const environment = ref<ResourcePackageEnvironment>({
    resources: [], clusters: [], networkTypes: [], gatewayProviders: [], storagePolicies: [],
  })
  const errors = ref<string[]>([])
  const loading = ref(false)

  /** 产品存储策略只依赖基础信息，应在进入接入资源选择前单独校验。 */
  const isStoragePolicyAvailable = (policy?: string) => !policy
    || environment.value.storagePolicies.some(item => item.id === policy)

  let version = 0
  const load = async (accepts: () => boolean = () => true) => {
    const current = ++version
    loading.value = true
    try {
      const [resources, clusters, networkTypes, gatewayProviders, storagePolicies] = await Promise.all([
        allResources(), resourceClusters(), supports(), queryProductAccessProviders(), getStoragList(),
      ])
      if (current !== version || !accepts()) return
      environment.value = {
        resources: resources.result || [],
        clusters: clusters.result || [],
        networkTypes: networkTypes.result || [],
        gatewayProviders: gatewayProviders.result || [],
        storagePolicies: storagePolicies.result || [],
      }
    } finally {
      if (current === version && accepts()) loading.value = false
    }
  }

  /**
   * 对照网络组件页面的端口资源规则预检。
   * 当资源包要覆盖同 ID 且端口绑定完全相同的本地网络组件时，该组件自身的已占用端口不应阻断更新。
   */
  const validate = (product: ResourcePackageProduct, network?: PackageResource, localNetworks: PackageResource[] = []) => {
    const messages: string[] = []
    const policy = product.storePolicy
    if (!isStoragePolicyAvailable(policy)) {
      messages.push($t('Product.resourcePackage.001-57'))
    }
    const networkType = getEnumValue(network?.type)
    if (networkType && !environment.value.networkTypes.some(item => item.id === networkType)) {
      messages.push($t('Product.resourcePackage.001-58'))
    }
    const bindings = getPortBindings(network)
    const current = localNetworks.find(item => item.id === network?.id)
    const isCurrentNetworkBinding = !!current && isSamePortBindings(bindings, getPortBindings(current))
    bindings.forEach(({ host, port, transport }) => {
      if (isCurrentNetworkBinding) return
      const candidates = environment.value.resources.filter(resource => host === '0.0.0.0' || resource.host === host)
      if (!candidates.length || candidates.some(resource => !resource.ports?.[transport]?.includes(port))) {
        messages.push($t('Product.resourcePackage.001-59', { host, port, transport }))
      }
    })
    errors.value = messages
    return messages.length === 0
  }

  function cancel() { version++; loading.value = false }
  return { environment, errors, loading, load, cancel, validate, isStoragePolicyAvailable }
}

/** 将单机与集群网络组件收敛成可比较的监听端口集合。 */
const getPortBindings = (network?: PackageResource): NetworkPortBinding[] => {
  if (!network) return []
  const configurations = network.shareCluster === false
    ? (network.cluster || []).map((item) => item.configuration)
    : [network.configuration]
  return configurations
    .filter((configuration): configuration is ResourceConfiguration => !!configuration)
    .map((configuration) => ({
      port: Number(configuration.port || configuration.publicPort || configuration.remotePort),
      host: configuration.host || configuration.publicHost || configuration.remoteHost || '0.0.0.0',
      transport: String(configuration.transport || getEnumValue(network.type) || '').toUpperCase().includes('UDP') ? 'UDP' as const : 'TCP' as const,
    }))
    .filter(binding => binding.port > 0)
    .sort((left, right) => `${left.transport}:${left.host}:${left.port}`.localeCompare(`${right.transport}:${right.host}:${right.port}`))
}

const isSamePortBindings = (left: NetworkPortBinding[], right: NetworkPortBinding[]) => left.length === right.length
  && left.every((binding, index) => binding.host === right[index].host
    && binding.port === right[index].port
    && binding.transport === right[index].transport)

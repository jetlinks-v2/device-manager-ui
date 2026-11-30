import { computed, markRaw, ref, type ComputedRef, type Ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { LocationQueryRaw, RouteLocationNormalizedLoaded, Router } from 'vue-router'
import {
  buildQueryFilter,
  decodeConditionFilterQuery,
  encodeConditionFilterQuery,
  type ConditionFilterField,
  type ConditionFilterTerm,
} from '@jetlinks-web-core/components/ConditionFilter'
import type { DeviceLibraryProductFilterOption, DeviceQueryTerm } from '@device-manager-ui/api/device'
import { queryDeviceLibraryProductFilterOptions_api } from '@device-manager-ui/api/device-library'
import { queryDeviceGroupDetailList_api, type DeviceGroup } from '@device-manager-ui/api/deviceGroup'
import {
  existsDeviceSpaceAreaSupport_api,
  queryDeviceSpaceAreaBindings_api,
  queryProjectSpaceAreaSettings_api,
  type DeviceSpaceAreaBinding,
} from '@device-manager-ui/api/spaceArea'
import type { ProjectArea } from '@device-manager-ui/modules/defaults/types'
import { mergeDeviceBoundAreas } from './iotAreaTreeOptions'
import { buildDeviceScopeTerms } from './iotDeviceScopeTerms'
import LatestConditionEditor from '../components/LatestConditionEditor.vue'
import { latestConditionTerm, type LatestFilterValue } from '@device-manager-ui/api/deviceLatestData'

import type { IotDevice, IotDeviceConnectionStatus } from '../types'

type ConnectionStatusMeta = (status: IotDeviceConnectionStatus) => { label: string }

export { IOT_UNBOUND_AREA_SCOPE_ID, IOT_UNASSIGNED_GROUP_SCOPE_ID } from './iotDeviceScopeTerms'

export function cloneConditionTerms(terms: ConditionFilterTerm[] = []): ConditionFilterTerm[] {
  return terms.map((item) => ({
    ...item,
    value: Array.isArray(item.value) ? [...item.value] : item.value,
    terms: Array.isArray(item.terms)
      ? cloneConditionTerms(item.terms as ConditionFilterTerm[]) as ConditionFilterTerm['terms']
      : item.terms,
  }))
}

export function useIotDeviceAssetFilters(
  projectId: Ref<string>,
  devices: Ref<IotDevice[]>,
  connectionStatusMeta: ConnectionStatusMeta,
  route: RouteLocationNormalizedLoaded,
  router: Router,
  onSearch: () => void,
) {
  const { t: $t } = useI18n()
  const filterTerms = ref<ConditionFilterTerm[]>([])
  const submittedTerms = ref<ConditionFilterTerm[]>([])
  const accessibleAreaOptions = ref<ProjectArea[]>([])
  const visibleDeviceAreaBindings = ref<DeviceSpaceAreaBinding[]>([])
  let visibleBindingsRequestVersion = 0
  const groupOptions = ref<DeviceGroup[]>([])
  const spaceAreaSupported = ref<boolean>()
  const deviceLibraryProducts = ref<DeviceLibraryProductFilterOption[]>([])
  const scopeType = ref<'area' | 'group'>(route.query.scopeType === 'group' ? 'group' : 'area')
  const scopeId = ref(String(route.query.scopeId || ''))

  const areaOptions = computed(() => mergeDeviceBoundAreas(
    accessibleAreaOptions.value,
    visibleDeviceAreaBindings.value,
    projectId.value,
  ))

  const areaChildrenByParent = computed(() => {
    const map = new Map<string, ProjectArea[]>()
    for (const area of areaOptions.value) {
      const parentId = area.parentId || ''
      map.set(parentId, [...(map.get(parentId) ?? []), area])
    }
    return map
  })

  const areaFilterOptions = computed(() => areaOptions.value.map((area) => ({ label: area.name, value: area.id })))
  const groupFilterOptions = computed(() => groupOptions.value.map((group) => ({ label: group.name, value: group.id })))

  const productFilterOptions = computed(() => {
    const grouped = new Map<string, { label: string; value: string }>()
    deviceLibraryProducts.value.forEach((product) => {
      if (!product.productId) return
      grouped.set(product.productId, {
        label: product.productName || product.productId,
        value: product.productId,
      })
    })

    return [...grouped.values()]
  })

  const accessModeOptions = computed(() => {
    const grouped = new Map<string, { label: string; value: string }>()
    deviceLibraryProducts.value.forEach((product) => {
      const value = String(product.accessProvider ?? '').trim()
      if (!value) return
      grouped.set(value, {
        label: product.accessName || value,
        value,
      })
    })
    return [...grouped.values()]
  })

  const statusOptions = computed(() => [
    { label: connectionStatusMeta('online').label, value: 'online' },
    { label: connectionStatusMeta('offline').label, value: 'offline' },
    { label: connectionStatusMeta('disabled').label, value: 'disabled' },
  ])

  const deviceTypeOptions = computed(() => [
    { label: $t('IotDeviceList.deviceType.device'), value: 'device' },
    { label: $t('IotDeviceList.deviceType.childrenDevice'), value: 'childrenDevice' },
    { label: $t('IotDeviceList.deviceType.gateway'), value: 'gateway' },
  ])

  const healthScoreOptions = computed(() => [
    { label: $t('IotDeviceList.filter.healthUrgent'), value: 'urgent' },
    { label: $t('IotDeviceList.filter.healthWatch'), value: 'watch' },
    { label: $t('IotDeviceList.filter.healthNormal'), value: 'normal' },
  ])

  const latestRootId = computed(() => {
    const roots = new Set<string>()
    const collect = (terms: ConditionFilterTerm[]) => terms.forEach(term => {
      if (term.column === 'productId' && ['eq', 'in'].includes(term.termType || '')) {
        const values = Array.isArray(term.value) ? term.value : [term.value]
        values.filter(Boolean).forEach(value => roots.add(String(value)))
      }
      if (term.terms) collect(term.terms)
    })
    collect(filterTerms.value)
    return roots.size === 1 ? [...roots][0] : ''
  })

  const filterFields = computed<ConditionFilterField[]>(() => [
    {
      dataIndex: 'name',
      title: $t('IotDeviceList.filter.keyword'),
      search: {
        type: 'string',
        defaultTermType: 'like',
        matchTokens: ['设备名称', '名称', 'deviceName', 'name'],
      },
    },
    {
      dataIndex: 'id',
      title: $t('IotDeviceList.filter.identifier'),
      search: {
        type: 'string',
        defaultTermType: 'like',
        matchTokens: ['设备ID', 'ID', 'id'],
      },
    },
    {
      dataIndex: 'deviceType',
      title: $t('IotDeviceList.filter.type'),
      search: {
        type: 'select',
        defaultTermType: 'eq',
        options: deviceTypeOptions.value,
        matchTokens: ['设备类型', '类型', 'deviceType', 'type'],
        optionPanel: {
          multiple: false,
          showSearch: true,
        },
      },
    },
    {
      dataIndex: 'accessProvider',
      title: $t('IotDeviceList.filter.accessMode'),
      search: {
        type: 'select',
        defaultTermType: 'in',
        options: accessModeOptions.value,
        matchTokens: ['接入方式', '接入', 'accessProvider', 'accessMode'],
        optionPanel: {
          multiple: true,
          showSearch: true,
        },
      },
    },
    {
      dataIndex: 'productManufacturer',
      title: $t('IotDeviceList.filter.manufacturer'),
      search: {
        type: 'string',
        defaultTermType: 'like',
        matchTokens: ['厂商', '制造商', 'manufacturer'],
      },
    },
    {
      dataIndex: 'productModel',
      title: $t('IotDeviceList.filter.model'),
      search: {
        type: 'string',
        defaultTermType: 'like',
        matchTokens: ['型号', 'model'],
      },
    },
    {
      dataIndex: 'status',
      title: $t('IotDeviceList.filter.status'),
      search: {
        rename: 'state',
        type: 'select',
        defaultTermType: 'in',
        options: statusOptions.value,
        matchTokens: ['状态', '连接状态', 'status', 'state'],
        optionPanel: {
          multiple: true,
          showSearch: false,
        },
      },
    },
    ...(spaceAreaSupported.value === false ? [] : [{
      dataIndex: 'areaId',
      title: $t('IotDeviceList.filter.area'),
      search: {
        type: 'select',
        defaultTermType: 'eq',
        options: areaFilterOptions.value,
        matchTokens: ['空间', '所属空间', '区域分组', '所属区域', '区域', 'area'],
        optionPanel: {
          multiple: false,
          showSearch: true,
        },
      },
    }]),
    {
      dataIndex: 'groupId',
      title: $t('IotDeviceList.filter.group'),
      search: {
        type: 'select',
        defaultTermType: 'eq',
        options: groupFilterOptions.value,
        matchTokens: ['业务分组', '分组', 'group'],
        optionPanel: {
          multiple: false,
          showSearch: true,
        },
      },
    },
    {
      dataIndex: 'productId',
      title: $t('IotDeviceList.filter.deviceLibrary'),
      search: {
        type: 'select',
        defaultTermType: 'in',
        routeAlias: 'productId',
        matchTokens: ['产品', '产品ID', 'productId', 'product'],
        optionPanel: {
          multiple: true,
          showSearch: true,
          loadOptions: async (keyword = '', params = {}) => {
            const searchText = keyword.trim().toLowerCase()
            const pageIndex = params.pageIndex ?? 0
            const pageSize = params.pageSize ?? 20
            const list = productFilterOptions.value.filter((item) => {
              if (!searchText) return true
              return [item.label, item.value].some((text) => text.toLowerCase().includes(searchText))
            })
            return list.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize)
          },
          loadSelectedOptions: async (values = []) => {
            const selected = new Set(values.map((item) => String(item ?? '').trim()).filter(Boolean))
            return productFilterOptions.value.filter((item) => selected.has(item.value))
          },
        },
      },
    },
    {
      dataIndex: 'healthScore',
      title: $t('IotDeviceList.filter.health'),
      search: {
        type: 'select',
        defaultTermType: 'eq',
        options: healthScoreOptions.value,
        matchTokens: ['健康评分', '健康', '风险', 'health', 'risk'],
        optionPanel: {
          multiple: false,
          showSearch: false,
        },
      },
    },
    {
      dataIndex: 'latestValue',
      title: $t('LatestValue.title'),
      search: {
        type: 'component', components: markRaw(LatestConditionEditor),
        componentProps: { rootId: latestRootId.value },
        defaultTermType: 'eq', termOptions: [{ value: 'eq', label: $t('LatestValue.matches') }],
        matchTokens: ['温度', '属性', '指标', '最新值', 'temperature', 'metric', 'latest'],
        handleTerms: term => latestConditionTerm(term.value as LatestFilterValue, term.type),
        formatValuePreview: value => {
          const condition = value as LatestFilterValue
          if (!condition?.source) return $t('LatestValue.unavailable')
          const name = condition.label || condition.source.metadataId
          const operation = $t(`LatestValue.operator.${condition.operator}`)
          const comparison = ['exists', 'missing', 'isnull', 'notnull'].includes(condition.operator)
            ? operation : `${operation} ${String(condition.value ?? '')}${condition.unit || ''}`
          return `${comparison} · ${name}`
        },
      },
    },
  ])
  const commonFilterFields = computed(() => [
    'name', 'id', 'deviceType', 'accessProvider', 'productManufacturer', 'productModel', 'status',
    ...(spaceAreaSupported.value === false ? [] : ['areaId']),
    'groupId', 'productId', 'healthScore', 'latestValue',
  ])

  function collectAreaScopeIds(areaId: string): string[] {
    const ids = new Set<string>([areaId])
    for (const child of areaChildrenByParent.value.get(areaId) ?? []) {
      for (const id of collectAreaScopeIds(child.id)) ids.add(id)
    }
    return [...ids]
  }

  function normalizeTermValues(value: unknown): string[] {
    const values = Array.isArray(value) ? value : [value]
    return [...new Set(values
      .map((item) => String(item ?? '').trim())
      .filter(Boolean))]
  }

  function normalizeLikeValue(value: unknown) {
    if (typeof value !== 'string') return value
    const text = value.trim()
    if (!text || text.includes('%')) return text
    return `%${text}%`
  }

  function hasProductFilter(terms: ConditionFilterTerm[] = []): boolean {
    return terms.some((term) =>
      term.column === 'productId'
      || (Array.isArray(term.terms) && hasProductFilter(term.terms as ConditionFilterTerm[])),
    )
  }

  function normalizeDeviceQueryTerm(term: DeviceQueryTerm): DeviceQueryTerm | null {
    if (Array.isArray(term.terms)) {
      const terms = term.terms
        .map(normalizeDeviceQueryTerm)
        .filter((item): item is DeviceQueryTerm => Boolean(item))

      return terms.length ? { ...term, terms } : null
    }

    if (term.column === 'areaId') {
      if (spaceAreaSupported.value !== true) return null
      const ids = [...new Set(normalizeTermValues(term.value).flatMap(collectAreaScopeIds))]
      if (!ids.length) return null
      // 所属空间是独立空间绑定关系，转成后端已有的设备 ID 自定义 term 查询。
      return {
        column: 'id',
        termType: 'space-bind$device',
        value: ids.length === 1 ? ids[0] : ids,
      }
    }

    if (term.column === 'groupId') {
      const ids = normalizeTermValues(term.value)
      if (!ids.length) return null
      return {
        column: 'id',
        termType: 'dev-group-tree',
        value: ids.length === 1 ? ids[0] : ids,
      }
    }

    if (term.column === 'productId') {
      const productIds = normalizeTermValues(term.value)
      return {
        column: 'productId',
        termType: productIds.length ? 'in' : 'eq',
        value: productIds.length ? productIds : '__empty_product__',
      }
    }

    if (term.column === 'name') {
      return {
        ...term,
        value: normalizeLikeValue(term.value),
        skipKeywordExpand: true,
      }
    }

    if (term.column === 'id') {
      return {
        ...term,
        value: normalizeLikeValue(term.value),
      }
    }

    if (term.column === 'deviceType') {
      // 设备详情聚合查询按产品信息过滤设备类型，跟随原版设备管理列表的 product-info term 结构。
      return {
        type: term.type,
        column: 'productId$product-info',
        value: [{
          column: 'deviceType',
          termType: term.termType,
          value: term.value,
        }],
      }
    }

    if (term.column === 'productManufacturer' || term.column === 'productModel') {
      const productColumn = term.column === 'productManufacturer' ? 'manufacturer' : 'model'
      return {
        type: term.type,
        column: 'productId$product-info',
        value: [{
          column: productColumn,
          termType: term.termType,
          value: normalizeLikeValue(term.value),
        }],
      }
    }

    if (term.column === 'state') {
      if (Array.isArray(term.value)) {
        return {
          ...term,
          value: term.value.map((item) => item === 'disabled' ? 'notActive' : item),
        }
      }

      return {
        ...term,
        value: term.value === 'disabled' ? 'notActive' : term.value,
      }
    }

    if (term.column === 'healthScore') {
      return {
        column: 'risk',
        termType: term.termType,
        value: term.value,
      }
    }

    return term
  }

  function buildDeviceQueryTerms() {
    const filter = buildQueryFilter(submittedTerms.value, filterFields.value)
    const terms = (filter.terms as DeviceQueryTerm[])
      .map(normalizeDeviceQueryTerm)
      .filter((item): item is DeviceQueryTerm => Boolean(item))
    if (scopeType.value !== 'area' || spaceAreaSupported.value === true) terms.push(...buildDeviceScopeTerms(
      scopeType.value, scopeId.value, groupOptions.value.map(group => group.id).filter(Boolean), collectAreaScopeIds(scopeId.value),
    ))
    return terms
  }

  function handleScopeChange(scope: { type: 'area' | 'group'; id: string }) {
    if (scope.type === 'area' && spaceAreaSupported.value !== true) return
    scopeType.value = scope.type
    scopeId.value = scope.id
    const nextQuery: LocationQueryRaw = { ...route.query, scopeType: scope.type }
    if (scope.id) nextQuery.scopeId = scope.id
    else delete nextQuery.scopeId
    void router.replace({ query: nextQuery })
    onSearch()
  }

  function syncRouteQuery(terms: ConditionFilterTerm[]) {
    const q = encodeConditionFilterQuery(terms, filterFields.value)
    const nextQuery = { ...route.query }
    if (q) nextQuery.q = q
    else delete nextQuery.q
    void router.replace({ query: nextQuery })
  }

  function applyRouteTerms() {
    const decoded = cloneConditionTerms(decodeConditionFilterQuery(route.query.q, filterFields.value))
    filterTerms.value = decoded
    submittedTerms.value = decoded
  }

  function handleFilterTermsUpdate(terms: ConditionFilterTerm[] = []) {
    filterTerms.value = cloneConditionTerms(terms)
  }

  function handleFilterSearch() {
    // change 携带已转换的查询条件；路由和提交快照均使用编辑态，查询时只转换一次。
    const terms = cloneConditionTerms(filterTerms.value)
    filterTerms.value = terms
    submittedTerms.value = terms
    syncRouteQuery(terms)
    onSearch()
  }

  function fallbackVisibleDeviceAreaBindings(rows: IotDevice[]): DeviceSpaceAreaBinding[] {
    return rows.flatMap((device) => (
      device.areaBindings?.map((binding) => ({ deviceId: device.id, ...binding })) ?? []
    ))
  }

  /**
   * 列表加载已完成的区域关联可作为侧栏查询的兜底。
   *
   * 两处查询使用相同的设备视角接口；当侧栏的补查暂时返回空结果时，不能覆盖列表已拿到的无权限区域，
   * 否则区域名称能展示、区域树却缺少对应节点。
   */
  function mergeVisibleDeviceAreaBindings(
    bindings: DeviceSpaceAreaBinding[],
    fallbackBindings: DeviceSpaceAreaBinding[],
  ): DeviceSpaceAreaBinding[] {
    const merged = new Map<string, DeviceSpaceAreaBinding>()
    for (const binding of [...fallbackBindings, ...bindings]) {
      const deviceId = String(binding.deviceId || '').trim()
      const areaId = String(binding.areaId || '').trim()
      if (!deviceId || !areaId) continue
      merged.set(`${deviceId}:${areaId}`, { ...binding, deviceId, areaId })
    }
    return [...merged.values()]
  }

  function refreshVisibleDeviceAreaBindings(rows: IotDevice[]) {
    const requestVersion = ++visibleBindingsRequestVersion
    const deviceIds = rows.map((device) => device.id).filter(Boolean)
    if (!deviceIds.length) {
      visibleDeviceAreaBindings.value = []
      return
    }

    const fallbackBindings = fallbackVisibleDeviceAreaBindings(rows)
    // 设备列表自身仍负责区域名称展示；此处额外保存绑定 ID，供无空间权限的侧栏构造可筛选节点。
    void queryDeviceSpaceAreaBindings_api(deviceIds)
      .then((bindings) => {
        if (requestVersion === visibleBindingsRequestVersion) {
          visibleDeviceAreaBindings.value = mergeVisibleDeviceAreaBindings(bindings, fallbackBindings)
        }
      })
      .catch(() => {
        if (requestVersion === visibleBindingsRequestVersion) {
          visibleDeviceAreaBindings.value = fallbackBindings
        }
      })
  }

  watch(
    () => route.query.q,
    () => applyRouteTerms(),
    { immediate: true },
  )

  watch(devices, (rows) => refreshVisibleDeviceAreaBindings(rows), { immediate: true })

  watch(
    projectId,
    async (value) => {
      if (!value) {
        accessibleAreaOptions.value = []
        visibleDeviceAreaBindings.value = []
        groupOptions.value = []
        deviceLibraryProducts.value = []
        return
      }

      const supported = await existsDeviceSpaceAreaSupport_api()
      spaceAreaSupported.value = supported
      if (!supported && scopeType.value === 'area') {
        scopeType.value = 'group'
        scopeId.value = ''
        const nextQuery: LocationQueryRaw = { ...route.query, scopeType: 'group' }
        delete nextQuery.scopeId
        void router.replace({ query: nextQuery })
      }
      const [areaSettings, groups, products] = await Promise.all([
        supported ? queryProjectSpaceAreaSettings_api(value).catch(() => ({ areas: [] })) : Promise.resolve({ areas: [] }),
        queryDeviceGroupDetailList_api().catch(() => []),
        queryDeviceLibraryProductFilterOptions_api(value).catch(() => []),
      ])
      accessibleAreaOptions.value = areaSettings.areas
    groupOptions.value = groups
      deviceLibraryProducts.value = products
      if (hasProductFilter(submittedTerms.value)) onSearch()
    },
    { immediate: true },
  )

  async function reloadGroups() {
    groupOptions.value = await queryDeviceGroupDetailList_api().catch(() => [])
  }

  return {
    filterTerms,
    filterFields: filterFields as ComputedRef<ConditionFilterField[]>,
    commonFilterFields,
    areaOptions,
    groupOptions,
    spaceAreaSupported,
    scopeType,
    scopeId,
    submittedTerms,
    reloadGroups,
    buildDeviceQueryTerms,
    handleFilterTermsUpdate,
    handleFilterSearch,
    handleScopeChange,
  }
}

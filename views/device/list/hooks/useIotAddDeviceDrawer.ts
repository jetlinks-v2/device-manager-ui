import { computed, nextTick, reactive, ref, watch } from 'vue'
import type { Rule } from 'ant-design-vue/es/form'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { cloneDeep } from 'lodash-es'
import {
  createDevice_api,
  queryDeviceProductCategoryTree_api,
  queryDeviceProductPage_api,
  type DeviceCreationSource,
  type DeviceQueryTerm,
  type DeviceLibraryCapabilityState,
  type DeviceLibraryInstallProgress,
  type DeviceLibraryInstallRecovery,
  type DeviceLibraryTemplateQueryInput,
  type DeviceTemplateProductInput,
  type IotDeviceLibraryTagGroup,
  type IotDeviceProductTemplate,
} from '@device-manager-ui/api/device'
import {
  DEVICE_LIBRARY_TEMPLATE_PAGE_SIZE,
  installDeviceLibraryAndCreateDevice_api,
  probeDeviceLibraryCapability_api,
  queryDeviceLibraryTags_api,
  queryDeviceLibraryTemplateById_api,
  queryDeviceLibraryTemplates_api,
} from '@device-manager-ui/api/device-library'
import { queryDeviceGroupDetailList_api, type DeviceGroup } from '@device-manager-ui/api/deviceGroup'
import { existsDeviceSpaceAreaSupport_api, queryProjectSpaceAreaSettings_api } from '@device-manager-ui/api/spaceArea'
import type { ProjectArea } from '@device-manager-ui/modules/defaults/types'
import type { ProductCategoryTreeNode } from '@device-manager-ui/views/device/Product/components/ProductCategoryTree.vue'
import type { IotDevice } from '../types'
import type { DeviceCreateDrawerOptions } from '@device-manager-ui/deviceListProvider'
import { buildAreaTreeData, isSelectableDeviceArea } from './iotAreaTreeOptions'
import { buildDeviceGroupTreeData } from './iotDeviceGroupTreeOptions'
import { toTemplateProductOption } from './iotAddDeviceProductOptions'
import { saveIotDeviceAreaGroupBindings } from './iotDeviceAreaGroupBindings'
import {
  collectProductCategoryScopeIds,
} from '@device-manager-ui/utils/deviceCreationSources'
import { useMenuStore } from '@jetlinks-web-core/store'
import { deviceCloudSave, isExists } from '@device-manager-ui/api/instance'
import { isForbiddenRequest } from '../services/shared/requestError'

const UNCLASSIFIED_CATEGORY_ID = '__product-unclassified__'

type VisibleMenuNode = { name?: string | symbol; children?: VisibleMenuNode[] }

const hasVisibleMenu = (menus: VisibleMenuNode[], code: string): boolean =>
  menus.some((menu) => menu.name === code || (menu.children && hasVisibleMenu(menu.children, code)))

export type IotAddDeviceDrawerProps = {
  open: boolean
  allowed?: boolean
  projectId: string
  initialProductId?: string
  initialTemplateId?: string
  deviceType?: string
  parentId?: string
  productFilter?: DeviceCreateDrawerOptions
}

export type IotAddDeviceCreatedPayload = {
  deviceId: string
  deviceName?: string
  deviceType?: string
  device?: IotDevice
}

export type IotAddDeviceInstallProgressLog = DeviceLibraryInstallProgress & { id: string }

export type IotAddDeviceInstallProgressState = {
  logs: IotAddDeviceInstallProgressLog[]
  running: boolean
  hasError: boolean
}

type IotAddDeviceDrawerHandlers = {
  updateOpen: (value: boolean) => void
  created: (payload: IotAddDeviceCreatedPayload) => void
  templateReady?: () => void
}

/**
 * 新增抽屉会话拥有步骤来源、表单草稿、远程候选分页和提交锁，组件只负责展示与事件转发。
 * 打开或预设模板变化时初始化会话，来源、分类、分页和设备库能力请求按当前 openSequence 写入；
 * 关闭重开会递增代次，使旧候选、安装进度和配置目录不能回填新会话。onSubmit 在首次校验前
 * 拒绝重复提交，提交组装和绑定由本 Hook 统一完成，卸载后的资源仅由请求代次自然失效。
 */

function normalizeCategoryTree(nodes: Record<string, any>[] = []): ProductCategoryTreeNode[] {
  return nodes.map((node) => ({
    ...node,
    id: String(node.id),
    name: String(node.name ?? ''),
    children: normalizeCategoryTree(node.children ?? node._children ?? []),
  }))
}

export function useIotAddDeviceDrawer(props: IotAddDeviceDrawerProps, handlers: IotAddDeviceDrawerHandlers) {
  const { t: $t } = useI18n()
  const menuStore = useMenuStore()
  const creationSource = ref<DeviceCreationSource>('product')
  const creationMode = ref<'local' | 'cloud'>('local')
  const marketplaceCapability = ref<DeviceLibraryCapabilityState>('checking')
  const selectedProductKey = ref('')
  const selectedTemplateKey = ref('')
  const selectedProduct = ref<IotDeviceProductTemplate | null>(null)
  const selectedTemplate = ref<DeviceTemplateProductInput | null>(null)
  const productMessage = ref('')
  const libraryMessage = ref('')
  const errorMessage = ref('')
  const productLoading = ref(false)
  const libraryLoading = ref(false)
  const initialTemplateLoading = ref(false)
  const libraryTagLoading = ref(false)
  const configOptionsLoading = ref(false)
  const configOptionsFailed = ref(false)
  const busy = ref(false)
  const submitAction = ref<'create' | 'install' | ''>('')
  const installProgressLogs = ref<IotAddDeviceInstallProgressLog[]>([])
  const installRecovery = ref<DeviceLibraryInstallRecovery>()
  const installUnconfirmed = ref(false)
  const areaOptions = ref<ProjectArea[]>([])
  const groupOptions = ref<DeviceGroup[]>([])
  const spaceAreaSupported = ref<boolean>()
  const categoryTree = ref<ProductCategoryTreeNode[]>([])
  const categoryLoading = ref(false)
  const categoryFailed = ref(false)
  const totalProductCount = ref(0)
  const unclassifiedProductCount = ref(0)
  const selectedCategoryId = ref<string>()
  const productCandidates = ref<IotDeviceProductTemplate[]>([])
  const productTotal = ref(0)
  const productPageIndex = ref(0)
  const productPageSize = ref(8)
  const productFilterTerms = ref<DeviceQueryTerm[]>([])
  const libraryTemplates = ref<DeviceTemplateProductInput[]>([])
  const libraryTagGroups = ref<IotDeviceLibraryTagGroup[]>([])
  const libraryPageIndex = ref(0)
  const libraryPageSize = ref(DEVICE_LIBRARY_TEMPLATE_PAGE_SIZE)
  const libraryTotal = ref(0)
  const libraryKeyword = ref('')
  const libraryTags = ref<string[]>([])
  const formRef = ref<{ validate?: () => Promise<unknown>; clearValidate?: () => void } | null>(null)
  let openSequence = 0
  let productRequestSequence = 0
  let initialSelection: string | undefined
  let libraryRequestSequence = 0
  let submitSequence = 0
  let installAbortController: AbortController | undefined

  const form = reactive({
    id: '', name: '', areaId: '', area: '', groupId: [] as string[], description: '', imageUrl: '', i18nMessages: {} as Record<string, Record<string, string>>,
    // 返回上一步时可能保留之前的图标，预览来源应随图标而非新选中的产品变化。
    libraryImageUrl: '',
  })
  const selectableAreas = computed(() => areaOptions.value)
  const areaTreeData = computed(() => buildAreaTreeData(selectableAreas.value))
  const groupTreeData = computed(() => buildDeviceGroupTreeData(groupOptions.value))
  const isProductOnly = computed(() => props.productFilter?.productOnly === true)
  const isLibraryAvailable = computed(() => !isProductOnly.value && marketplaceCapability.value === 'available')
  // hasMenu 还会包含 hideInMenu 的权限路由；这里只按当前项目实际可见菜单决定是否开放按产品创建。
  const productMenuAvailable = computed(() => hasVisibleMenu(menuStore.siderMenus, 'device/Product'))
  function canUseInitialProduct(id: string) {
    const check = props.productFilter?.canPreselectProduct
    return props.open && props.allowed !== false && props.initialProductId === id
      && (!check || (productMenuAvailable.value && check(id)))
  }
  const selectedSource = computed<IotDeviceProductTemplate | DeviceTemplateProductInput | null>(() => (
    creationSource.value === 'library' ? selectedTemplate.value : selectedProduct.value
  ))
  const installProgressState = computed<IotAddDeviceInstallProgressState>(() => ({
    logs: installProgressLogs.value,
    running: busy.value && submitAction.value === 'install',
    hasError: installProgressLogs.value.some((item) => item.type === 'error'),
  }))
  const libraryProducts = computed(() => libraryTemplates.value.map(toTemplateProductOption))
  // 入口预设同时回显在条件筛选中；接口层仍会附加同一白名单，避免用户编辑条件后越过网关产品范围。
  const createProductFilterTerms = (): DeviceQueryTerm[] => {
    const accessProviders = [...new Set(props.productFilter?.accessProviders?.filter(Boolean) ?? [])]
    return accessProviders.length
      ? [{ column: 'accessProvider', termType: 'in', value: accessProviders }]
      : []
  }
  const formRules: Record<string, Rule[]> = {
    id: [
      { pattern: /^[a-zA-Z0-9_-]+$/, message: $t('Save.index.902471-2'), trigger: 'blur' },
      { max: 64, message: $t('Save.index.902471-3'), trigger: 'blur' },
      {
        validator: async (_rule, value) => {
          if (!value) return
          const response = await isExists(String(value))
          if (response.success && response.result) throw new Error($t('Save.index.902471-15'))
        },
        trigger: 'blur',
      },
    ],
    name: [{ required: true, message: $t('IotDeviceList.add.nameRequired'), trigger: 'blur' }],
    areaId: [{
      validator: async (_rule, value) => {
        if (value && !isSelectableDeviceArea(selectableAreas.value, String(value))) throw new Error($t('IotDeviceList.add.areaLevelRequired'))
      },
      trigger: 'change',
    }],
  }

  function applySourceDefaults(source?: Pick<IotDeviceProductTemplate, 'name' | 'photoUrl'> | null) {
    form.name = source?.name || ''
    form.imageUrl = source?.photoUrl || ''
    form.libraryImageUrl = creationSource.value === 'library' ? form.imageUrl : ''
  }

  function onAreaChange() {
    form.area = selectableAreas.value.find((item) => item.id === form.areaId)?.name ?? ''
  }

  function selectProduct(productId: string, preserveForm = false) {
    errorMessage.value = ''
    creationMode.value = 'local'
    selectedProductKey.value = productId
    selectedProduct.value = productCandidates.value.find((item) => item.id === productId) ?? null
    if (!preserveForm) applySourceDefaults(selectedProduct.value)
  }

  function selectTemplate(templateId: string, preserveForm = false) {
    errorMessage.value = ''
    selectedTemplateKey.value = templateId
    selectedTemplate.value = libraryTemplates.value.find((item) => item.id === templateId) ?? null
    if (!preserveForm) applySourceDefaults(selectedTemplate.value)
  }

  function clearSelectedSource() {
    selectedProductKey.value = ''
    selectedTemplateKey.value = ''
    selectedProduct.value = null
    selectedTemplate.value = null
  }

  function selectSource(source: DeviceCreationSource) {
    if (source === 'library' && !isLibraryAvailable.value) return
    creationMode.value = 'local'
    // 两种来源的产品集合不同，切换时必须撤销产品侧的在途请求并清空筛选，避免隐藏条件污染返回后的列表。
    ++productRequestSequence
    productFilterTerms.value = source === 'product' ? createProductFilterTerms() : []
    productPageIndex.value = 0
    productTotal.value = 0
    creationSource.value = source
    errorMessage.value = ''
    if (source === 'product' && productMenuAvailable.value) void loadProductCandidates()
    else void loadDeviceLibraryTemplates()
  }

  function selectProductCategory(id?: string) {
    selectedCategoryId.value = id
    productPageIndex.value = 0
    void loadProductCandidates(true)
  }

  function selectUnclassifiedProductCategory() {
    selectedCategoryId.value = UNCLASSIFIED_CATEGORY_ID
    productPageIndex.value = 0
    void loadProductCandidates(true)
  }

  // 分类树及“全部/未分类”数量必须来自同一统计响应，避免筛选范围与展示数量不一致。
  async function loadProductCategories() {
    if (categoryLoading.value) return
    const requestSequence = openSequence
    categoryFailed.value = false
    categoryLoading.value = true
    try {
      const statistics = await queryDeviceProductCategoryTree_api()
      if (requestSequence !== openSequence || !props.open) return
      categoryTree.value = normalizeCategoryTree(statistics.categories)
      totalProductCount.value = statistics.total
      unclassifiedProductCount.value = statistics.unclassified
    } catch {
      if (requestSequence === openSequence && props.open) categoryFailed.value = true
    } finally {
      if (requestSequence === openSequence) categoryLoading.value = false
    }
  }

  /** 产品来源独占分页、分类和条件筛选状态，切换设备库不会覆盖其浏览位置。 */
  async function loadProductCandidates(force = false, query?: { terms?: DeviceQueryTerm[]; pageIndex?: number }) {
    if (productLoading.value && !force) return
    const requestSequence = ++productRequestSequence
    // 仅初次加载预选。用户另行搜索、切换分类或选择产品后，不把引导产品重新插回列表。
    const id = initialSelection
    initialSelection = undefined
    productLoading.value = true
    productMessage.value = ''
    if (query?.terms !== undefined) productFilterTerms.value = query.terms
    if (query?.pageIndex !== undefined) productPageIndex.value = query.pageIndex
    try {
      const page = await queryDeviceProductPage_api({
        pageIndex: productPageIndex.value,
        pageSize: productPageSize.value,
        terms: productFilterTerms.value,
        classifiedIds: selectedCategoryId.value && selectedCategoryId.value !== UNCLASSIFIED_CATEGORY_ID
          ? collectProductCategoryScopeIds(categoryTree.value, selectedCategoryId.value)
          : undefined,
        unclassified: selectedCategoryId.value === UNCLASSIFIED_CATEGORY_ID,
        deviceType: props.deviceType,
        accessProviders: props.productFilter?.accessProviders,
      })
      if (requestSequence !== productRequestSequence || !props.open) return
      if (id && !canUseInitialProduct(id)) return
      productCandidates.value = page.data
      productTotal.value = page.total
      productPageIndex.value = page.pageIndex
      productPageSize.value = page.pageSize
      if (id && creationSource.value === 'product' && !selectedProductKey.value) {
        const canPreselect = () => requestSequence === productRequestSequence
          && !selectedProductKey.value && creationSource.value === 'product' && canUseInitialProduct(id)
        // 跨页预选也必须使用当前项目允许创建的启用产品，与手选使用同一来源和限制。
        const initial = page.data.find(item => item.id === id) ?? (await queryDeviceProductPage_api({
          pageSize: 1, terms: [{ column: 'id', termType: 'eq', value: id }],
          deviceType: props.deviceType, accessProviders: props.productFilter?.accessProviders,
        }).catch(() => undefined))?.data.find(item => item.id === id)
        if (!initial || !canPreselect()) return
        await new Promise<void>(resolve => window.setTimeout(resolve, 250))
        if (!canPreselect()) return
        if (!productCandidates.value.some(item => item.id === id)) productCandidates.value.unshift(initial)
        selectProduct(id)
      }
    } catch (error) {
      if (requestSequence !== productRequestSequence) return
      productCandidates.value = []
      productTotal.value = 0
      productMessage.value = error instanceof Error ? error.message : $t('IotDeviceList.add.productLoadFailed')
    } finally {
      if (requestSequence === productRequestSequence) productLoading.value = false
    }
  }

  async function loadDeviceLibraryTags() {
    if (libraryTagLoading.value) return
    const requestSequence = openSequence
    libraryTagLoading.value = true
    try {
      const groups = await queryDeviceLibraryTags_api()
      if (requestSequence === openSequence && props.open) libraryTagGroups.value = groups
    } catch {
      if (requestSequence === openSequence) libraryTagGroups.value = []
    } finally {
      if (requestSequence === openSequence) libraryTagLoading.value = false
    }
  }

  /** 标准分页接口返回 total，设备库卡片列表可直接使用现有分页组件。 */
  async function loadDeviceLibraryTemplates(force = false, query: DeviceLibraryTemplateQueryInput = {}) {
    if (libraryLoading.value && !force) return
    const requestSequence = ++libraryRequestSequence
    const requestedPageIndex = query.pageIndex ?? libraryPageIndex.value
    libraryLoading.value = true
    libraryMessage.value = ''
    if (query.keyword !== undefined) libraryKeyword.value = query.keyword.trim()
    if (query.tags !== undefined) libraryTags.value = query.tags
    try {
      const page = await queryDeviceLibraryTemplates_api({
        pageIndex: requestedPageIndex, pageSize: libraryPageSize.value, keyword: libraryKeyword.value,
        tags: libraryTags.value, deviceType: props.deviceType,
      })
      if (requestSequence !== libraryRequestSequence || !props.open) return
      libraryTemplates.value = page.data
      libraryPageIndex.value = page.pageIndex
      libraryPageSize.value = page.pageSize
      libraryTotal.value = page.total
    } catch (error) {
      if (requestSequence !== libraryRequestSequence) return
      libraryTemplates.value = []
      libraryTotal.value = 0
      libraryMessage.value = error instanceof Error ? error.message : $t('IotDeviceList.add.templateLoadFailed')
    } finally {
      if (requestSequence === libraryRequestSequence) libraryLoading.value = false
    }
  }

  async function probeMarketplace() {
    if (isProductOnly.value) {
      marketplaceCapability.value = 'unavailable'
      creationSource.value = 'product'
      return
    }
    const requestSequence = openSequence
    marketplaceCapability.value = 'checking'
    try {
      const available = await probeDeviceLibraryCapability_api()
      if (requestSequence !== openSequence || !props.open) return
      if (!available) {
        // 私有化未部署能力市场时，新增设备只能从当前项目产品中选择，不能保留设备库空态。
        marketplaceCapability.value = 'unavailable'
        creationSource.value = 'product'
        void loadProductCategories()
        void loadProductCandidates(true)
        return
      }
      marketplaceCapability.value = 'available'
      creationSource.value = 'library'
      void loadDeviceLibraryTags()
      void loadDeviceLibraryTemplates()
    } catch {
      // 市场缺失、无权限或网络异常只影响设备库入口，产品创建路径始终可用。
      if (requestSequence !== openSequence || !props.open) return
      marketplaceCapability.value = 'unavailable'
      creationSource.value = 'product'
      void loadProductCategories()
      void loadProductCandidates(true)
    }
  }

  // 工作台模板可能在分页之外。精确回查成功后只打开配置，安装仍由确认操作触发。
  async function openInitialTemplate(id: string) {
    const sequence = openSequence
    initialTemplateLoading.value = true
    const template = await queryDeviceLibraryTemplateById_api(id).catch(() => null)
    if (sequence !== openSequence || !props.open || props.initialTemplateId !== id) return
    initialTemplateLoading.value = false
    if (!template || template.id !== id) {
      errorMessage.value = $t('IotDeviceList.add.initialTemplateUnavailable')
      await probeMarketplace()
      if (sequence === openSequence && props.open && isLibraryAvailable.value && productMenuAvailable.value) {
        void loadProductCategories()
      }
      return
    }
    marketplaceCapability.value = 'available'
    creationSource.value = 'library'
    selectedTemplate.value = template
    selectedTemplateKey.value = id
    applySourceDefaults(template)
    handlers.templateReady?.()
  }

  function browseTemplates() {
    // 直达模板未加载过选择页。返回时不要让用户提交当前分页中不可见的预选项。
    if (!props.initialTemplateId || selectedTemplateKey.value !== props.initialTemplateId || libraryTemplates.value.length) return
    clearSelectedSource()
    void loadDeviceLibraryTags()
    void loadDeviceLibraryTemplates(true)
    if (productMenuAvailable.value) void loadProductCategories()
  }

  async function loadConfigOptions() {
    if (configOptionsLoading.value) return
    const sequence = openSequence
    configOptionsFailed.value = false
    configOptionsLoading.value = true
    try {
      const supported = await existsDeviceSpaceAreaSupport_api()
      if (sequence !== openSequence || !props.open) return
      if (supported === undefined) throw new Error()
      spaceAreaSupported.value = supported
      const [areaSettings, groups] = await Promise.all([
        supported ? queryProjectSpaceAreaSettings_api(props.projectId) : Promise.resolve({ areas: [] }),
        queryDeviceGroupDetailList_api(),
      ])
      if (sequence !== openSequence || !props.open) return
      areaOptions.value = areaSettings.areas
      groupOptions.value = groups
    } catch {
      if (sequence === openSequence && props.open) configOptionsFailed.value = true
    } finally {
      if (sequence === openSequence) configOptionsLoading.value = false
    }
  }

  function appendInstallProgress(progress: DeviceLibraryInstallProgress, requestSequence = submitSequence) {
    if (requestSequence !== submitSequence || !props.open) return
    if (!progress.message) return
    installProgressLogs.value = [...installProgressLogs.value, { ...progress, id: `${Date.now()}-${installProgressLogs.value.length}` }]
  }

  function clearBasicFields() {
    creationMode.value = 'local'
    form.id = ''; form.name = ''; form.areaId = ''; form.area = ''; form.groupId = []; form.description = ''; form.i18nMessages = {}
    form.imageUrl = ''
    form.libraryImageUrl = ''
    errorMessage.value = ''
    installProgressLogs.value = []
    void nextTick(() => formRef.value?.clearValidate?.())
  }

  function resetForm() {
    installAbortController?.abort()
    installAbortController = undefined
    creationMode.value = 'local'
    openSequence += 1; productRequestSequence += 1; libraryRequestSequence += 1; submitSequence += 1
    initialTemplateLoading.value = categoryLoading.value = libraryTagLoading.value = false
    configOptionsLoading.value = configOptionsFailed.value = false
    spaceAreaSupported.value = undefined
    productLoading.value = false
    libraryLoading.value = false
    creationSource.value = 'product'; marketplaceCapability.value = 'checking'
    clearSelectedSource()
    selectedCategoryId.value = undefined
    categoryFailed.value = false
    categoryTree.value = []
    totalProductCount.value = unclassifiedProductCount.value = 0
    productCandidates.value = []; productTotal.value = 0; productPageIndex.value = 0; productFilterTerms.value = createProductFilterTerms()
    libraryTemplates.value = []; libraryTagGroups.value = []; libraryPageIndex.value = 0; libraryKeyword.value = ''; libraryTags.value = []; libraryTotal.value = 0
    areaOptions.value = []; groupOptions.value = []
    productMessage.value = ''; libraryMessage.value = ''; errorMessage.value = ''; installProgressLogs.value = []
    busy.value = false; submitAction.value = ''
    installRecovery.value = undefined; installUnconfirmed.value = false
    form.id = ''; form.name = ''; form.areaId = ''; form.area = ''; form.groupId = []; form.description = ''; form.i18nMessages = {}
    form.imageUrl = ''
    form.libraryImageUrl = ''
  }

  async function onClose() {
    installAbortController?.abort()
    installAbortController = undefined
    const recovery = installRecovery.value
    const template = selectedTemplate.value
    if (recovery?.deviceId && template) {
      try {
        await saveIotDeviceAreaGroupBindings({
          deviceId: recovery.deviceId,
          deviceName: form.name,
          productName: template.name,
          areaId: form.areaId,
          groupIds: [...form.groupId],
        })
      } catch {
        onlyMessage($t('UnifiedDeviceList.createdBindingFailed', { deviceId: recovery.deviceId }), 'warning', { key: `device-binding-${recovery.deviceId}` })
      }
    }
    handlers.updateOpen(false)
  }

  function buildDeviceCreateInput(product: IotDeviceProductTemplate | undefined, imageUrl: string) {
    return {
      id: form.id || undefined, projectId: props.projectId, productKey: product?.id || '', productName: product?.name, productDeviceType: product?.deviceType,
      parentId: props.parentId, name: form.name, areaId: form.areaId, area: form.area, groupId: form.groupId[0],
      // 设备实例的历史场景字段只能存一个值，完整分组关系在创建后通过绑定接口保存。
      scenario: groupOptions.value.find((group) => group.id === form.groupId[0])?.name,
      imageUrl, description: form.description, i18nMessages: cloneDeep(form.i18nMessages),
      ...(creationSource.value === 'product' && creationMode.value === 'cloud' ? {
        configuration: { type: 'cloud' as const },
        masterProductId: product?.masterProductId,
        masterId: product?.edgeMasterId,
      } : {}),
    }
  }

  /** 媒体等专属创建面板完成实例保存后，仍由统一入口维护区域与业务分组绑定。 */
  async function bindCreatedDevice(deviceId: string, product: IotDeviceProductTemplate, draft = bindingDraft()) {
    try {
      await saveIotDeviceAreaGroupBindings({
        deviceId, productName: product.name, ...draft,
      })
    } catch {
      onlyMessage($t('UnifiedDeviceList.createdBindingFailed', { deviceId }), 'warning', { key: `device-binding-${deviceId}` })
    }
  }

  function bindingDraft() {
    return { deviceName: form.name, areaId: form.areaId, groupIds: [...form.groupId] }
  }

  const canSubmit = () => props.allowed !== false
  async function onSubmit() {
    if (!canSubmit() || !props.open || busy.value || installUnconfirmed.value || configOptionsLoading.value || configOptionsFailed.value) return
    errorMessage.value = ''
    if (!selectedSource.value) {
      errorMessage.value = $t('IotDeviceList.add.selectSourceFirst')
      return
    }
    const requestSequence = ++submitSequence
    const isCurrent = () => requestSequence === submitSequence && props.open
    busy.value = true
    submitAction.value = 'create'
    try {
      try {
        if (!installRecovery.value) await formRef.value?.validate?.()
      } catch {
        return
      }
      if (!canSubmit() || !isCurrent()) return
      installProgressLogs.value = []
      const draft = bindingDraft()
      const cloud = creationSource.value === 'product' && creationMode.value === 'cloud'
      const imageUrl = form.imageUrl
      let product: IotDeviceProductTemplate | null = null
      let device: IotDevice
      if (installRecovery.value && (creationSource.value !== 'library' || !selectedTemplate.value)) {
        throw new Error($t('IotDeviceApi.error.installRecoveryScopeChanged'))
      }
      if (creationSource.value === 'library' && selectedTemplate.value) {
        // 设备库始终沿用 install/update 闭环，由后端自动创建或更新产品并创建设备。
        submitAction.value = 'install'
        const streamController = new AbortController()
        installAbortController = streamController
        const result = await installDeviceLibraryAndCreateDevice_api({
          projectId: props.projectId,
          template: selectedTemplate.value,
          productName: selectedTemplate.value.name,
          device: buildDeviceCreateInput(undefined, imageUrl),
        }, {
          recovery: installRecovery.value,
          onProgress: (progress) => appendInstallProgress(progress, requestSequence),
          onBaseInstalled: (installation) => { if (isCurrent()) installRecovery.value = installation },
          onUnconfirmed: () => { if (isCurrent()) installUnconfirmed.value = true },
          signal: streamController.signal,
        })
        if (!isCurrent()) return
        product = result.product
        device = result.device
      } else {
        product = selectedProduct.value
        if (!product) throw new Error($t('IotDeviceList.add.selectSourceFirst'))
        device = await createDevice_api(buildDeviceCreateInput(product, imageUrl))
      }
      if (!isCurrent()) return
      if (!product) throw new Error($t('IotDeviceList.add.selectSourceFirst'))
      await bindCreatedDevice(device.id, product, draft)
      if (!isCurrent()) return
      try {
        if (cloud && product.masterProductId) {
          await deviceCloudSave({
            masterProductId: product.masterProductId,
            deviceId: device.id,
            masterId: product.edgeMasterId,
            masterDeviceName: device.name,
            masterAutoCreate: true,
          })
        }
      } catch {
        onlyMessage($t('UnifiedDeviceList.createdCloudFailed', { deviceId: device.id }), 'warning', { key: `device-cloud-${device.id}` })
      }
      if (!isCurrent()) return
      // 本地设备已保存，绑定失败也刷新列表，避免用户重复创建。
      installRecovery.value = undefined
      installUnconfirmed.value = false
      handlers.created({
        deviceId: device.id,
        deviceName: device.name,
        deviceType: product.deviceType,
        device: { ...device, accessProvider: device.accessProvider || product.accessProvider },
      })
      onClose()
    } catch (error) {
      if (!isCurrent()) return
      // 403 已由请求层在右上角通知；抽屉内不重复渲染错误横幅。
      if (installRecovery.value || installUnconfirmed.value || !isForbiddenRequest(error)) {
        errorMessage.value = error instanceof Error && error.message ? error.message : $t('IotDeviceList.add.createFailed')
        const last = installProgressLogs.value.at(-1)
        if ((creationSource.value === 'library' || installRecovery.value) && (last?.type !== 'error' || last.message !== errorMessage.value)) {
          appendInstallProgress({ type: 'error', message: errorMessage.value })
        }
      }
    } finally {
      if (installAbortController?.signal === undefined || requestSequence === submitSequence) {
        installAbortController = undefined
      }
      if (requestSequence === submitSequence) {
        busy.value = false
        submitAction.value = ''
      }
    }
  }

  // 快捷入口会让抽屉首次挂载时就处于打开状态，必须立即初始化，不能只响应后续按钮触发的 false -> true。
  watch([() => props.open, () => props.initialTemplateId, () => props.projectId, () => props.initialProductId], ([open, templateId], _, onCleanup) => {
    onCleanup(() => {
      installAbortController?.abort()
      installAbortController = undefined
      openSequence++; productRequestSequence++; libraryRequestSequence++; submitSequence++
      busy.value = false
    })
    if (!open) return
    resetForm()
    initialSelection = props.initialProductId
    // 受限新增（如私有化边缘网关）只允许从产品创建，不探测设备库能力。
    if (isProductOnly.value) {
      marketplaceCapability.value = 'unavailable'
      creationSource.value = 'product'
      void loadProductCategories()
      void loadProductCandidates(true)
      return
    }
    if (props.initialProductId) {
      // Guided creation must remain on the selected product even when the device library is available.
      creationSource.value = 'product'
      void loadProductCategories()
      void loadProductCandidates(true)
      return
    }
    if (templateId && !props.deviceType) {
      void openInitialTemplate(templateId)
      return
    }
    // 先展示当前项目产品；仅在市场服务确认可用后才切换到设备库来源。
    void loadProductCategories()
    void loadProductCandidates(true)
    void probeMarketplace()
  }, { immediate: true })

  return {
    creationSource, creationMode, marketplaceCapability, isLibraryAvailable, productMenuAvailable, canUseInitialProduct,
    selectedProductKey, selectedTemplateKey, selectedProduct, selectedTemplate, selectedSource,
    productMessage, libraryMessage, errorMessage, productLoading, productFilterTerms, libraryLoading, libraryTagLoading, initialTemplateLoading,
    busy, submitAction, installProgressState, installRecovery, installUnconfirmed,
    formRef, form, formRules, areaTreeData, groupTreeData, spaceAreaSupported,
    configOptionsLoading, configOptionsFailed,
    categoryTree, categoryLoading, categoryFailed, loadProductCategories, totalProductCount, unclassifiedProductCount, selectedCategoryId, productCandidates, productTotal, productPageIndex, productPageSize,
    libraryProducts, libraryTagGroups, libraryPageIndex, libraryPageSize, libraryTotal,
    onAreaChange,
    selectSource, selectProduct, selectTemplate, clearSelectedSource, selectProductCategory, selectUnclassifiedProductCategory,
    loadProductCandidates, loadDeviceLibraryTemplates, browseTemplates, loadConfigOptions,
    clearBasicFields, onClose, onSubmit, bindCreatedDevice, bindingDraft,
  }
}

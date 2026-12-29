import type { IotDevice, IotDeviceConnectionStatus } from '@device-manager-ui/views/device/list/types'

export type MaybeEnum = string | {
  value?: string
  text?: string
  label?: string
  name?: string
}
export type IotDeviceTypeValue = 'device' | 'childrenDevice' | 'gateway'

/** 新增设备首屏的能力来源；两端筛选和选择状态不得共用。 */
export type DeviceCreationSource = 'library' | 'product'

export type DeviceLibraryCapabilityState = 'checking' | 'available' | 'unavailable'

type DeviceTag = {
  key?: string
  name?: string
  value?: string
}

type DeviceRelation = {
  label?: string
  name?: string
  value?: string
  hint?: string
}

export type DeviceExtension = {
  iot?: {
    projectId?: string
    areaId?: string
    area?: string
    location?: string
    scenario?: string
    owner?: string
    tags?: string[]
  }
  projectId?: string
  areaId?: string
  area?: string
  location?: string
  scenario?: string
  owner?: string
  tags?: string[]
}

type IotTemplateExtension = {
  templateId?: string
  category?: IotDeviceProductCategory
  sourceProduct?: string
  supportedManufacturers?: string[]
  modelKeywords?: string[]
}

export type DeviceQueryTerm = {
  column?: string
  termType?: string
  value?: unknown
  type?: string
  terms?: DeviceQueryTerm[]
  skipKeywordExpand?: boolean
}

export type DeviceQueryParams = {
  context?: Record<string, unknown>
  pageIndex?: number
  pageSize?: number
  terms?: DeviceQueryTerm[]
  sorts?: Array<{
    name: string
    order?: 'asc' | 'desc' | string
  }>
}

export type DeviceDetailResponse = {
  directoryCursor?: string
  latestValues?: import('../deviceLatestData').LatestPageValue[]
  id?: string
  name?: string
  productId?: string
  productName?: string
  productManufacturer?: string
  productModel?: string
  productPhotoUrl?: string
  devicePhotoUrl?: string
  photoUrl?: string
  deviceType?: MaybeEnum
  state?: MaybeEnum
  address?: string
  orgName?: string
  classifiedName?: string
  accessName?: string
  accessId?: string
  accessProvider?: string
  protocol?: string
  protocolName?: string
  transport?: string
  parentId?: string
  parentName?: string
  description?: string
  i18nMessages?: Record<string, Record<string, string>>
  describe?: string
  identifier?: string
  configuration?: Record<string, unknown>
  extensions?: DeviceExtension
  createTime?: number
  registerTime?: number
  registryTime?: number
  onlineTime?: number
  offlineTime?: number
  creatorName?: string
  modifierName?: string
  tags?: DeviceTag[]
  relations?: DeviceRelation[]
}

export type PagerResult<T> = {
  data?: T[]
  total?: number
  pageIndex?: number
  pageSize?: number
}

export type ApiResponse<T> = {
  success?: boolean
  result?: T
  message?: string
}

export type FileUploadResponse = {
  accessUrl?: string
  url?: string
  fileUrl?: string
}

export type DeviceDocumentType =
  | 'access-guide'
  | 'protocol-doc'
  | 'maintenance'
  | 'market-doc'
  | 'other'

export type DeviceDocumentBind = {
  defaultBinding?: boolean
  i18nFileId?: string
  i18nName?: string
  id?: string
  fileId?: string
  documentType?: DeviceDocumentType | string
  objectType?: string
  objectId?: string
  name?: string
  sortIndex?: number
  createTime?: number
  modifyTime?: number
}

export type ProjectRuntimeContext = {
  projectId: string
  apiUrl: string
  token: string
  domain?: string
}

export type IotDeviceProductCategory =
  | 'video'
  | 'meter'
  | 'sensor'
  | 'industrial'
  | 'integration'

export type IotDeviceTemplateTagGroup = {
  key: string
  label: string
  values: string[]
}

export type IotDeviceProductTemplate = {
  id: string
  masterProductId?: string
  edgeMasterId?: string
  name: string
  summary: string
  category: IotDeviceProductCategory
  accessName: string
  sourceProduct: string
  manufacturer?: string
  model?: string
  tags?: string[]
  tagIds?: string[]
  tagGroups?: IotDeviceTemplateTagGroup[]
  installed?: boolean
  installedProductId?: string
  supportedManufacturers: string[]
  modelKeywords: string[]
  templateId?: string
  deviceType?: string
  /** 设备库卡片使用的已确认类型；不参与设备创建与可选性判断。 */
  displayDeviceType?: string
  productName?: string
  classifiedId?: string
  classifiedName?: string
  photoUrl?: string
  faultCodeDict?: unknown[]
  version?: string
  accessId?: string
  accessProvider?: string
  networkWay?: string
  transportProtocol?: string
  messageProtocol?: string
  protocolName?: string
  gatewayBizKey?: string
  configuration?: Record<string, unknown>
  accessModes?: string[]
  supportedModels?: DeviceTemplateProductInput['supportedModels']
  dataPoints?: DeviceTemplateProductInput['dataPoints']
  /** 产品共享的数据存储策略，不属于设备实例创建参数。 */
  storePolicy?: string
}

export type DeviceLibraryProductFilterOption = {
  templateId: string
  productId: string
  productName: string
  accessName?: string
  accessProvider?: string
}

export type IotDeviceLibraryTag = {
  id: string
  name: string
}

export type IotDeviceLibraryTagGroup = {
  id: string
  name: string
  tags: IotDeviceLibraryTag[]
}

export type DeviceLibraryTemplateQueryInput = {
  projectId?: string
  pageIndex?: number
  pageSize?: number
  keyword?: string
  tags?: string[]
  deviceType?: string
}

export type DeviceLibraryTemplatePageResult = {
  data: DeviceTemplateProductInput[]
  total: number
  pageIndex: number
  pageSize: number
}

export type DeviceProductPageQueryInput = {
  /** 创建设备和导入默认仅启用产品；导出可浏览全部状态。 */
  enabledOnly?: boolean
  pageIndex?: number
  pageSize?: number
  /** 由通用条件筛选组件生成，多个条件按标准 terms 逻辑组合。 */
  terms?: DeviceQueryTerm[]
  classifiedIds?: string[]
  unclassified?: boolean
  deviceType?: string
  accessProvider?: string
  /** 固定产品接入方式白名单，用于受限新增入口。 */
  accessProviders?: string[]
}

export type DeviceProductPageResult = {
  data: IotDeviceProductTemplate[]
  total: number
  pageIndex: number
  pageSize: number
}
export type ProductDetailResponse = {
  id?: string
  masterProductId?: string
  edgeMasterId?: string
  name?: string
  createTime?: number | string
  projectId?: string
  photoUrl?: string
  description?: string
  describe?: string
  classifiedId?: string
  classifiedName?: string
  templateId?: string
  manufacturer?: string
  model?: string
  accessId?: string
  accessName?: string
  accessProvider?: string
  networkWay?: string
  transportProtocol?: string
  deviceType?: MaybeEnum
  state?: number | string
  messageProtocol?: string
  protocolName?: string
  gatewayBizKey?: string
  metadata?: unknown
  configuration?: Record<string, unknown>
  storePolicy?: string
  extensions?: {
    iotTemplate?: IotTemplateExtension
  }
}

export type DeviceLibraryGatewayDetail = {
  id?: string
  provider?: string
  protocol?: string
  transport?: string
}

export type CreateDeviceApiInput = {
  id?: string
  configuration?: { type: 'cloud' }
  masterProductId?: string
  masterId?: string
  projectId: string
  productKey: string
  productName?: string
  productDeviceType?: string
  parentId?: string
  name: string
  areaId?: string
  area?: string
  location?: string
  scenario?: string
  owner?: string
  groupId?: string
  imageUrl?: string
  description?: string
  i18nMessages?: Record<string, Record<string, string>>
  tags?: string[]
}

export type UpdateDeviceBasicInfoApiInput = {
  id: string
  projectId: string
  productKey?: string
  productName?: string
  productDeviceType?: string
  name: string
  areaId?: string
  area?: string
  location?: string
  scenario?: string
  owner?: string
  imageUrl?: string
  description?: string
  i18nMessages?: Record<string, Record<string, string>>
  tags?: string[]
}

export type DeviceTemplateProductInput = {
  id: string
  name: string
  i18nMessages?: Record<string, Record<string, string>>
  summary?: string
  category?: IotDeviceProductCategory
  photoUrl?: string
  description?: string
  describe?: string
  classifiedId?: string
  classifiedName?: string
  accessId?: string
  sourceProduct?: string
  manufacturer?: string
  model?: string
  tags?: string[]
  tagIds?: string[]
  tagGroups?: IotDeviceTemplateTagGroup[]
  installed?: boolean
  installedProductId?: string
  supportedManufacturers?: string[]
  modelKeywords?: string[]
  deviceType?: MaybeEnum
  /** 设备库卡片使用的已确认类型；不参与设备创建与可选性判断。 */
  displayDeviceType?: string
  accessName?: string
  accessProvider?: string
  networkWay?: string
  transportProtocol?: string
  messageProtocol?: string
  protocolName?: string
  gatewayBizKey?: string
  metadata?: unknown
  configuration?: Record<string, unknown>
  storePolicy?: string
  accessModes?: string[]
  version?: string
  supportedModels?: Array<{
    manufacturer?: string
    models?: string[]
    accessMode?: string
    accessName?: string
    requirements?: string[]
  }>
  dataPoints?: Array<{
    key?: string
    name?: string
    desc?: string
    kind?: string
  }>
  faultCodeDict?: unknown[]
  telemetryNormalRanges?: unknown[]
  knowledgeBase?: unknown[]
}

export type CreateProductFromTemplateInput = {
  projectId: string
  template: DeviceTemplateProductInput
  productId?: string
}

export type JoinDeviceLibraryInput = {
  projectId: string
  template: DeviceTemplateProductInput
  productName?: string
  device?: Omit<CreateDeviceApiInput, 'productKey' | 'productName' | 'productDeviceType'>
}

export type DeviceLibraryInstallProgress = {
  type: string
  message: string
  extra?: unknown
  payload?: unknown
}

export type DeviceLibraryInstallRecovery = {
  capabilityId: string
  projectId: string
  version: string
  productId: string
  deviceId: string
}

export type DeviceLibraryInstallOptions = {
  onProgress?: (progress: DeviceLibraryInstallProgress) => void
  updateProduct?: boolean
}

export type IotDeviceAreaOption = {
  id: string
  name: string
  type?: string
  parentId?: string
}

export type IotDeviceRoleOption = {
  id: string
  name: string
}

export type TreeNodeResponse = {
  id?: string
  name?: string
  type?: string
  parentId?: string
  children?: TreeNodeResponse[]
  _children?: TreeNodeResponse[]
}

export type RoleResponse = {
  id?: string
  name?: string
}

export type DevicePageResult = {
  data: IotDevice[]
  total: number
  pageIndex: number
  pageSize: number
}

import {
  createDomainAgentInputError,
  resolveDomainAgentEnum,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import { getProjectIdFromLocation } from '@jetlinks-web-core/utils/project-runtime'
import type { DeviceQueryTerm } from '@device-manager-ui/api/device'
import {
  createDeviceIgnoreCaseLikeTerm,
  createDeviceKeywordQueryTerm,
} from '@device-manager-ui/api/deviceQueryTerms'
import { queryDeviceGroupPage_api } from '@device-manager-ui/api/deviceGroup'
import {
  queryProjectSpaceAreaSettings_api,
  querySpaceAreaDeviceIds_api,
} from '@device-manager-ui/api/spaceArea'
import { IOT_DEVICE_STATES } from './constants'

const normalizeText = (value: unknown) => String(value || '').trim()

const inputError = (code: string, key: string, params?: Record<string, string | number>) => (
  createDomainAgentInputError(code, `IotGeneralAgent.errors.${key}`, params)
)

/** Keep the applied public filters alongside the terms, without exposing resolved asset IDs. */
export const buildDeviceAnalysisScope = async (args: Record<string, unknown>) => {
  const terms: DeviceQueryTerm[] = []
  const filters: Record<string, string> = {}
  const keyword = normalizeText(args.keyword)
  if (keyword) {
    filters.keyword = keyword
    terms.push(createDeviceKeywordQueryTerm(keyword))
  }

  const state = normalizeText(args.state)
  if (state) {
    const value = resolveDomainAgentEnum(state, IOT_DEVICE_STATES, { name: 'state' })
    filters.state = value
    terms.push({ column: 'state', termType: 'eq', value: value === 'disabled' ? 'notActive' : value })
  }
  const productId = normalizeText(args.productId)
  const productName = normalizeText(args.productName)
  if (productId) {
    filters.productId = productId
    terms.push({ column: 'productId', termType: 'eq', value: productId })
  } else if (productName) {
    filters.productName = productName
    terms.push(createDeviceIgnoreCaseLikeTerm('productName', productName))
  }

  const group = normalizeText(args.group)
  if (group) {
    const groups = await queryDeviceGroupPage_api({
      pageIndex: 0,
      pageSize: 20,
      terms: [{ column: 'name', termType: 'like', value: group }],
    })
    const matched = groups.data.filter(item => item.id === group || item.name === group)
    if (matched.length !== 1) {
      throw inputError('DEVICE_GROUP_NOT_UNIQUE', 'groupNotUnique', { group })
    }
    filters.group = group
    terms.push({ column: 'id', termType: 'dev-group-tree', value: matched[0].id })
  }

  const area = normalizeText(args.area)
  if (area) {
    const settings = await queryProjectSpaceAreaSettings_api(getProjectIdFromLocation())
    const matched = settings.areas.filter(item => item.id === area || item.name === area || item.code === area)
    if (matched.length !== 1) {
      throw inputError('DEVICE_AREA_NOT_UNIQUE', 'areaNotUnique', { area })
    }
    const deviceIds = await querySpaceAreaDeviceIds_api([matched[0].id])
    filters.area = area
    terms.push({ column: 'id', termType: 'in', value: deviceIds.length ? deviceIds : ['__none__'] })
  }
  return { terms, filters }
}

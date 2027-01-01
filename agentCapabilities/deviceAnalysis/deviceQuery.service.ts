import {
  createDomainAgentPreviewCardinality,
  createDomainAgentRecordSetCardinality,
  createDomainAgentToolResult,
  resolveDomainAgentInteger,
  resolveDomainAgentMessage,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import i18n from '@jetlinks-web-core/locales'
import { queryDevicePage_api, toDevice } from '@device-manager-ui/api/device'
import { queryDeviceDirectory } from '@device-manager-ui/api/instance'
import {
  mapDevice,
  runDeviceTool,
} from './deviceAnalysis.shared'
import { buildDeviceAnalysisScope } from './deviceAnalysisScope'
import { queryDeviceStateMetrics } from './deviceMetrics.service'
import type { GeneralAgentContext } from '@jetlinks-web-core/layout/components/AiChat/generalAgentRuntime'
import type { AiClientToolCall } from '@jetlinks-web-core/layout/components/AiChat/clientTools'
import { reportDeviceCheck, receiptText } from '../deviceGuidance/receipt'
import { resolveSearchPage, withDeviceDisplayValues } from '../deviceSearchResult'
import { formatDeviceInstant } from '../deviceStateFields'
import { findDeviceAgentMenu } from '../deviceMenus'
import { resolveDeviceAgentDetailNavigation } from '../deviceAgentNavigation'

export const deviceQueryService = {
  search: (args: Record<string, unknown>, context: GeneralAgentContext, locale?: string, timeZone?: string, call?: AiClientToolCall) => runDeviceTool<Array<Record<string, unknown>>>([], async () => {
    const menu = findDeviceAgentMenu(context, 'instance')
    if (!menu) throw Object.assign(new Error(resolveDomainAgentMessage('Instance.homeAgent.tool.search.noPermission')), { status: 403 })
    const pageIndex = resolveDomainAgentInteger(args.pageIndex, { name: 'pageIndex', defaultValue: 0, min: 0, max: 10000 })
    const pageSize = resolveDomainAgentInteger(args.pageSize, { name: 'pageSize', defaultValue: 20, min: 1, max: 50 })
    const { terms, filters } = await buildDeviceAnalysisScope(args)
    const queriedAt = formatDeviceInstant(Date.now(), timeZone)
    const page = await queryDevicePage_api({
      pageIndex,
      pageSize,
      terms,
      sorts: [{ name: 'createTime', order: 'desc' }],
    })
    const mapped = page.data.map(device => withDeviceDisplayValues(mapDevice(device, context), locale))
    const singleResult = page.total === 1 && mapped.length === 1 ? mapped[0] : undefined
    if (singleResult?.id && findDeviceAgentMenu(context, 'instance')) {
      reportDeviceCheck(call, queriedAt, () => receiptText('registered'))
    }
    const singleNavigation = singleResult ? resolveDeviceAgentDetailNavigation(context, page.data[0]) : undefined
    return createDomainAgentToolResult({
      domain: 'device',
      filters,
      summary: {
        deviceScope: 'all',
        filters,
        queriedAt,
        returned: mapped.length,
        total: page.total,
        pageIndex,
        pageSize,
        nextPage: (pageIndex + 1) * pageSize < page.total ? pageIndex + 1 : undefined,
        matchType: page.total === 1 ? 'single' : page.total > 1 ? 'multiple' : 'none',
      },
      data: mapped,
      total: page.total,
      cardinality: createDomainAgentRecordSetCardinality({
        returnedCount: mapped.length,
        totalCount: page.total,
      }),
      truncated: (pageIndex + 1) * pageSize < page.total,
      nextPage: (pageIndex + 1) * pageSize < page.total ? pageIndex + 1 : undefined,
      navigation: singleResult?.navigation ? [{
        kind: 'detail',
        label: singleResult.name || singleResult.id,
        path: singleResult.navigation,
        menuCode: singleNavigation?.menu.code,
        subject: { type: 'device', id: singleResult.id, name: singleResult.name },
        requiresConfirmation: true,
      }] : undefined,
    })
  }),

  healthSummary: (args: Record<string, unknown>, context: GeneralAgentContext, locale?: string, timeZone?: string) => runDeviceTool<Record<string, unknown>>({}, async () => {
    const limit = resolveDomainAgentInteger(args.limit, { name: 'limit', defaultValue: 10, min: 1, max: 20 })
    const { terms, filters } = await buildDeviceAnalysisScope(args)
    const queriedAt = formatDeviceInstant(Date.now(), timeZone)
    const [counts, response] = await Promise.all([
      queryDeviceStateMetrics(terms),
      queryDeviceDirectory({
        pageIndex: 0,
        pageSize: limit,
        terms: [...terms, { column: 'state', termType: 'eq', value: 'offline' }],
        sorts: [{ name: 'offlineTime', order: 'desc' }],
      }),
    ])
    // The separately authorized directory sample is not a breakdown of the aggregation.
    const { list, total } = resolveSearchPage(response)
    const offlineDevices = list.map(item => mapDevice(toDevice(item), context))
    const partial = total === undefined || list.length < total
    return createDomainAgentToolResult({
      domain: 'device',
      filters,
      status: partial ? 'partial' : counts.total === 0 && total === 0 ? 'empty' : 'ok',
      summary: {
        deviceScope: 'all',
        filters,
        queriedAt,
        ...counts,
        offlinePreview: { returned: list.length, total },
      },
      data: { ...counts, offlineDevices },
      cardinality: createDomainAgentPreviewCardinality({
        displayedCount: list.length,
        totalCount: total,
      }),
      truncated: partial,
      supportsAbsenceClaim: counts.total === 0 && total === 0,
      warnings: [i18n.global.t('IotGeneralAgent.warnings.healthSnapshot', {}, { locale })],
    })
  }),
}

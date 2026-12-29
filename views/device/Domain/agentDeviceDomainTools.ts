/**
 * 首页 Domain 在工具执行时按设备或产品菜单授权，先确定主体再读已存物模型。设备缺少独立模型时
 * 沿用派生或产品模型，产品只用自身声明。分隔符输入和产品文案留在此处，聚合与引用复用纯解析。
 */
import {
  createDomainAgentInputError,
  createDomainAgentTimeScopeContract,
  domainAgentEnumValueType,
  domainAgentIntegerValueType,
  resolveDomainAgentEnum,
  resolveDomainAgentTimeRange,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools';
import i18n from '@jetlinks-web-core/locales';
import type { AiClientToolCall, AiClientToolDefinition } from '@jetlinks-web-core/layout/components/AiChat/clientTools';
import { clientToolOutput, clientToolResult, defineClientTool, type ClientToolInput, type ClientToolInputAlternative } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi';
import type { HomeAgentCapabilityContext } from '@jetlinks-web-core/layout/components/AiChat/homeAgentCapabilities';
import { getRawDevice } from '../../../agentCapabilities/deviceAnalysis/deviceAnalysis.shared';
import { detail as getProductDetail } from '../../../api/product';
import { iotDeviceDetailRealApi } from '../../../api/deviceDetail';
import { logPageQuery } from '../agentTools/deviceLogFilters';
import { readLogPage } from '../agentTools/deviceLogRecords';
import { propertyHistoryPage, propertyHistoryQuery } from '../agentTools/propertyHistoryRead';
import { createPropertyReadTools } from '../agentTools/latestPropertyRead';
import {
  dataTypeText,
  searchMetadataPage,
  metadataCounts,
  metadataFields,
  metadataItemId,
  metadataMarkdownTables,
  normalizeMetadataSection,
  normalizeMetadataTypes,
  parseJsonObject,
  pickMetadataSections,
  type MetadataSection,
  type MetadataItem,
} from '../agentTools/deviceMetadata';
import { createDevicePropertyAggregateTool } from '../agentTools/propertyAggregateTool';
import {
  createDeviceMetadataSearchTool,
  createDeviceModelGetTool,
  createDevicePropertyHistorySummaryTool,
  createDevicePropertyHistoryTool,
  devicePropertyAnalysisResult,
  metadataPageEvidence,
  DEVICE_PROPERTY_ANALYSIS_TOOL_IDS,
} from '../agentTools/devicePropertyAnalysisTools';
import {
  describeDeviceToolTimeRange,
  resolveDeviceToolTimeRange,
} from '../agentTools/timeRangeSupport';
import { createDeviceSubjectRequiredError } from '../agentTools/deviceSubjectContract';
import { findDeviceAgentMenu } from '../../../agentCapabilities/deviceMenus';
import { formatDeviceInstant } from '../../../agentCapabilities/deviceStateFields';
import { normalizePropertyAccessTypes } from '../../../agentCapabilities/deviceAnalysis/deviceModel.service';

const DEVICE_INSTANCE_MENU_CODE = 'device/Instance';
const DEVICE_PRODUCT_MENU_CODE = 'device/Product';

type DeviceDomainSubjectType = 'device' | 'product';

interface DeviceDomainSubject {
  type: DeviceDomainSubjectType;
  id: string;
  name?: string;
  productId?: string;
  productName?: string;
  state?: unknown;
  metadata: MetadataItem;
  raw: Record<string, any>;
}

export const DEVICE_DOMAIN_TOOL_IDS = {
  ...DEVICE_PROPERTY_ANALYSIS_TOOL_IDS,
  onlineOfflineSummary: 'device_online_offline_summary',
} as const;

const DEVICE_ONLY_TOOL_IDS = new Set<string>([
  DEVICE_DOMAIN_TOOL_IDS.latestProperties,
  DEVICE_DOMAIN_TOOL_IDS.propertySnapshot,
  DEVICE_DOMAIN_TOOL_IDS.propertyHistorySummary,
  DEVICE_DOMAIN_TOOL_IDS.propertyHistory,
  DEVICE_DOMAIN_TOOL_IDS.propertyAggregate,
  DEVICE_DOMAIN_TOOL_IDS.onlineOfflineSummary,
]);

interface CreateDeviceDomainToolsOptions {
  includeDeviceTools?: boolean;
  includeProductTools?: boolean;
}

export const isDeviceInstanceAvailable = (context: HomeAgentCapabilityContext) => (
  !!findDeviceAgentMenu(context, 'instance')
);

export const isDeviceProductAvailable = (context: HomeAgentCapabilityContext) => (
  !!findDeviceAgentMenu(context, 'product')
);

export const isDeviceDomainAvailable = (context: HomeAgentCapabilityContext) => (
  isDeviceInstanceAvailable(context) || isDeviceProductAvailable(context)
);

const normalizeText = (value: unknown) => String(value || '').trim();

const asArray = <T = any>(value: unknown): T[] => (Array.isArray(value) ? value as T[] : []);

const clampNumber = (value: unknown, min: number, max: number, defaultValue: number) => {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue)) {
    return defaultValue;
  }
  return Math.min(max, Math.max(min, Math.floor(numberValue)));
};

const responseResult = (response: any) => response?.result ?? response?.data ?? response;

const ensureSuccessResult = (response: any) => {
  if (response?.success === false) {
    throw new Error(response?.message || response?.result || 'request failed');
  }
  if (response?.status && response.status !== 200) {
    throw new Error(response?.message || `${response.status}`);
  }
  return responseResult(response);
};

const compactInlineValue = (value: unknown, maxLength = 1200) => {
  if (value === undefined || value === null) return value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  try {
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    return text.length > maxLength ? `${text.slice(0, maxLength)}...` : value;
  } catch {
    return String(value);
  }
};

const enumValue = (value: any) => {
  if (value && typeof value === 'object') {
    return value.value ?? value.id ?? value.key ?? value.text ?? value.name;
  }
  return value;
};

const enumText = (value: any) => {
  if (value && typeof value === 'object') {
    return value.text ?? value.name ?? value.label ?? value.value ?? value.id;
  }
  return value;
};

const firstTextArg = (args: Record<string, any>, ...keys: string[]) => {
  for (const key of keys) {
    const text = normalizeText(args[key]);
    if (text) return text;
  }
  return '';
};

const parseListArg = (value: unknown) => {
  if (Array.isArray(value)) {
    return value.map(normalizeText).filter(Boolean);
  }
  return String(value ?? '')
    .split(/[\s,，、/|]+/)
    .map(normalizeText)
    .filter(Boolean);
};

const metadataTypeName = (type: MetadataSection) => i18n.global.t(`Domain.homeAgent.metadata.${type}`);

const modelHeaders = {
  properties: '| ID | Name | Type | Access | Description |',
  functions: '| ID | Name | Inputs | Output | Description |',
  events: '| ID | Name | Type | Output | Description |',
  tags: '| ID | Name | Type | Description |',
};

const fallbackText = (value: unknown, fallback = '--') => {
  const text = enumText(value);
  if (text !== undefined && text !== null && text !== '') {
    return text;
  }
  const raw = enumValue(value);
  return raw === undefined || raw === null || raw === '' ? fallback : raw;
};

const getSubjectState = (subject: DeviceDomainSubject) => fallbackText(subject.state);

const buildMetadataMarkdown = (
  subject: DeviceDomainSubject,
  section: MetadataSection | 'all',
  limit: number,
) => {
  const subjectLabel = subject.type === 'device'
    ? i18n.global.t('Domain.homeAgent.subject.device')
    : i18n.global.t('Domain.homeAgent.subject.product');
  const lines = [
    `# ${subject.name || subject.id || subjectLabel}${i18n.global.t('Domain.homeAgent.metadata.titleSuffix')}`,
    '',
    `- ${subjectLabel}ID: ${subject.id || '--'}`,
    subject.type === 'device' ? `- ${i18n.global.t('Domain.homeAgent.metadata.product')}: ${subject.productName || subject.productId || '--'}` : '',
    `- ${i18n.global.t('Domain.homeAgent.metadata.state')}: ${getSubjectState(subject)}`,
    '',
  ].filter((line) => line !== '');

  const tables = metadataMarkdownTables(subject.metadata, section, limit, {
    heading: (key, count) => `## ${metadataTypeName(key)}（${count}）`,
    header: key => modelHeaders[key],
    empty: i18n.global.t('Domain.homeAgent.metadata.empty'),
    eventFallback: item => ({
      type: item.expands && typeof item.expands === 'object' && 'eventType' in item.expands
        ? item.expands.eventType : undefined,
      properties: item.valueType && typeof item.valueType === 'object' && 'properties' in item.valueType
        ? item.valueType.properties : undefined,
    }),
  });
  return [...lines, ...tables].join('\n');
};

const timeRangeInput = () => ({
  id: 'timeRange',
  name: 'timeRange',
  description: i18n.global.t('Domain.homeAgent.tool.common.timeRange'),
  required: false,
  valueType: 'string',
});

const resolveSubjectType = (args: Record<string, any>, deviceId: string): DeviceDomainSubjectType | undefined => {
  const value = firstTextArg(args, 'subjectType', 'type').toLowerCase();
  // 只有未指定主体时才按 ID 推断。显式类型缺少对应 ID 时不得借用另一主体的菜单和模型。
  if (!value) return deviceId ? 'device' : 'product';
  if (['device', 'instance', '设备', '设备实例'].includes(value)) return 'device';
  if (['product', '设备产品', '产品'].includes(value)) return 'product';
  return undefined;
};

const resolveDeviceMetadata = (record: Record<string, any>) => {
  const metadata = parseJsonObject(record.metadata);
  if (Object.keys(metadata).length) return metadata;
  return parseJsonObject(record.deriveMetadata || record.productMetadata);
};

const fetchDeviceSubject = async (deviceId: string): Promise<DeviceDomainSubject> => {
  const device = await getRawDevice(deviceId);
  return {
    type: 'device',
    id: device.id,
    name: device.name,
    productId: device.productId,
    productName: device.productName,
    state: device.state,
    metadata: resolveDeviceMetadata(device),
    raw: device,
  };
};

const displayName = (name: unknown, id: string) => {
  const text = typeof name === 'string' ? name.trim() : '';
  return text && text !== id && text.length <= 120 ? text : undefined;
};

const connectionSummaryOutput = clientToolOutput.detail<Record<string, unknown>>({
  name: 'connection-summary', shape: 'connection.summary',
  resolveLabel: result => typeof result.deviceName === 'string' ? result.deviceName : undefined,
});

// Use elapsed hours, including whole days. Calendar boundaries and daylight saving do not change the interval.
const elapsedClock = (ms: number) => {
  const parts = [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60];
  return parts.map(n => String(n).padStart(2, '0')).join(':') + '.' + String(ms % 1000).padStart(3, '0');
};

const historySourceLabel = async (deviceId: string, propertyId: string) => {
  const subject = await fetchDeviceSubject(deviceId);
  const device = displayName(subject.name, deviceId);
  if (!device) return;
  const properties = metadataFields(subject.metadata.properties);
  const matches = properties.filter(field => metadataItemId(field) === propertyId);
  const property = matches.length === 1 && displayName(matches[0].name, propertyId);
  if (!property || properties.some(field => field !== matches[0] && normalizeText(field.name) === property)) return;
  return [device, property].join(' · ');
};

const fetchProductSubject = async (productId: string): Promise<DeviceDomainSubject> => {
  const product = ensureSuccessResult(await getProductDetail(productId));
  return {
    type: 'product',
    id: normalizeText(product.id) || productId,
    name: product.name,
    productId: normalizeText(product.id) || productId,
    productName: product.name,
    state: product.state,
    metadata: parseJsonObject(product.metadata),
    raw: product,
  };
};

const ensureDevicePermission = (context: HomeAgentCapabilityContext) => {
  if (!isDeviceInstanceAvailable(context)) {
    throw new Error(i18n.global.t('Domain.homeAgent.tool.common.noDevicePermission'));
  }
};

const ensureProductPermission = (context: HomeAgentCapabilityContext) => {
  if (!isDeviceProductAvailable(context)) {
    throw new Error(i18n.global.t('Domain.homeAgent.tool.common.noProductPermission'));
  }
};

const resolveModelSubject = async (
  args: Record<string, any>,
  context: HomeAgentCapabilityContext,
) => {
  const deviceId = firstTextArg(args, 'deviceId');
  const productId = firstTextArg(args, 'productId');
  const subjectType = resolveSubjectType(args, deviceId);

  if (subjectType === 'device' && deviceId) {
    ensureDevicePermission(context);
    return fetchDeviceSubject(deviceId);
  }
  if (subjectType === 'product' && productId) {
    ensureProductPermission(context);
    return fetchProductSubject(productId);
  }
  throw createDeviceSubjectRequiredError('subject', i18n.global.t('Domain.homeAgent.tool.common.subjectIdRequired'));
};

// The two existing outputs share an authorized first page. Only the record set promises row delivery.
const readPropertyHistory = async (
  args: Record<string, unknown>,
  context: HomeAgentCapabilityContext,
  pageSize: number,
  environment?: AiClientToolCall['environment'],
) => {
  ensureDevicePermission(context);
  const deviceId = firstTextArg(args, 'deviceId');
  const propertyId = firstTextArg(args, 'propertyId', 'property');
  if (!deviceId) throw createDeviceSubjectRequiredError('deviceId', i18n.global.t('Domain.homeAgent.tool.common.deviceIdMissing'));
  if (!propertyId) throw new Error(i18n.global.t('Domain.homeAgent.tool.common.propertyIdMissing'));
  const query = propertyHistoryQuery(
    deviceId, propertyId, args, environment, i18n.global.t('DeviceDetail.agentTools.common.errors.timeRangeInvalid'),
  );
  const response = await query.fetchPage(0, Math.max(1, pageSize));
  ensureSuccessResult(response);
  return propertyHistoryPage(query, response, compactInlineValue, pageSize);
};

const normalizeToolError = (error: any) => ({
  message: error?.message || String(error),
  status: error?.status || error?.response?.status,
  code: error?.code || error?.response?.data?.code,
});

const propertyAccessModes = ['read', 'write', 'report'] as const;

// The legacy snapshot reader accepts missing access metadata. An explicit membership filter cannot.
const selectModelMembers = (metadata: MetadataItem, access: unknown, sections: MetadataSection[]) => {
  if (access == null || (typeof access === 'string' && !access.trim())) return { metadata, access: undefined };
  const mode = resolveDomainAgentEnum(access, propertyAccessModes, { name: 'access' });
  if (!sections.includes('properties')) {
    throw createDomainAgentInputError('ACCESS_REQUIRES_PROPERTIES', 'Domain.homeAgent.tool.common.accessRequiresProperties');
  }
  const properties = metadataFields(metadata.properties).filter(item => {
    const expands = item.expands;
    return expands && typeof expands === 'object' && 'type' in expands
      && normalizePropertyAccessTypes(expands.type).includes(mode);
  });
  return { metadata: { properties }, access: mode };
};

// 两个 ID 同时存在时仍由主体解析器按原优先级选择。第二分支只匹配单独的产品 ID。
const subjectAlternatives: ClientToolInputAlternative[] = [
  { required: ['deviceId'] },
  { required: ['productId'], forbidden: ['deviceId'] },
];

const subjectInputs = (): ClientToolInput[] => [
  {
    id: 'subjectType',
    name: 'subjectType',
    description: i18n.global.t('Domain.homeAgent.tool.common.subjectType'),
    required: false,
    valueType: 'string',
  },
  {
    id: 'deviceId',
    name: 'deviceId',
    description: i18n.global.t('Domain.homeAgent.tool.common.deviceId'),
    required: false,
    valueType: 'string',
  },
  {
    id: 'productId',
    name: 'productId',
    description: i18n.global.t('Domain.homeAgent.tool.common.productId'),
    required: false,
    valueType: 'string',
  },
  {
    id: 'access',
    name: 'access',
    description: i18n.global.t('Domain.homeAgent.tool.common.access'),
    required: false,
    valueType: domainAgentEnumValueType(propertyAccessModes),
  },
];

export const createDeviceDomainTools = (
  options: CreateDeviceDomainToolsOptions = {},
): AiClientToolDefinition<HomeAgentCapabilityContext>[] => {
  const includeDeviceTools = options.includeDeviceTools !== false;
  const includeProductTools = options.includeProductTools !== false;
  const hasDomainTools = includeDeviceTools || includeProductTools;
  const logTime = createDomainAgentTimeScopeContract({
    timeRange: i18n.global.t('Domain.homeAgent.tool.common.timeRange'),
    startTime: i18n.global.t('Domain.homeAgent.tool.common.startTime'),
    endTime: i18n.global.t('Domain.homeAgent.tool.common.endTime'),
  });

  return [
  createDeviceModelGetTool<HomeAgentCapabilityContext>({
    copy: {
      displayName: i18n.global.t('Domain.homeAgent.tool.modelGet.displayName'),
      progressText: i18n.global.t('Domain.homeAgent.tool.modelGet.progressText'),
      description: i18n.global.t('Domain.homeAgent.tool.modelGet.description'),
      help: i18n.global.t('Domain.homeAgent.tool.modelGet.help'),
    },
    inputAlternatives: subjectAlternatives,
    inputs: [
      ...subjectInputs(),
      {
        id: 'section',
        name: 'section',
        description: i18n.global.t('Domain.homeAgent.tool.common.section'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'format',
        name: 'format',
        description: i18n.global.t('Domain.homeAgent.tool.modelGet.format'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'limit',
        name: 'limit',
        description: i18n.global.t('Domain.homeAgent.tool.modelGet.limit'),
        required: false,
        valueType: domainAgentIntegerValueType(1, 120),
      },
    ],
    execute: async (args, context) => {
      const subject = await resolveModelSubject(args, context);
      const requested = normalizeMetadataSection(args.section);
      const { metadata, access } = selectModelMembers(subject.metadata, args.access, normalizeMetadataTypes([requested]));
      const section = access ? 'properties' : requested;
      const limit = clampNumber(args.limit, 1, 120, 40);
      const format = normalizeText(args.format).toLowerCase() === 'json' ? 'json' : 'markdown';
      const model = pickMetadataSections(metadata, section, limit);
      const counts = metadataCounts(metadata);
      return devicePropertyAnalysisResult({
        subject: {
          type: subject.type,
          id: subject.id,
          name: subject.name,
          productId: subject.productId,
          productName: subject.productName,
          state: {
            value: enumValue(subject.state),
            text: enumText(subject.state),
          },
        },
        section,
        counts,
        format,
        markdown: format === 'markdown' ? buildMetadataMarkdown({ ...subject, metadata }, section, limit) : undefined,
        metadata: format === 'json' ? model : undefined,
        model,
      }, {
        ...(section === 'all' ? {} : metadataPageEvidence(model[section], counts[section], limit)),
        summary: {
          reference: { type: subject.type, id: subject.id },
          subjectType: subject.type,
          subjectId: subject.id,
          section,
          counts,
          ...(access ? { access } : {}),
        },
      });
    },
  }),
  createDeviceMetadataSearchTool<HomeAgentCapabilityContext>({
    copy: {
      displayName: i18n.global.t('Domain.homeAgent.tool.metadataSearch.displayName'),
      progressText: i18n.global.t('Domain.homeAgent.tool.metadataSearch.progressText'),
      description: i18n.global.t('Domain.homeAgent.tool.metadataSearch.description'),
      help: i18n.global.t('Domain.homeAgent.tool.metadataSearch.help'),
    },
    inputAlternatives: subjectAlternatives,
    inputs: [
      ...subjectInputs(),
      {
        id: 'keyword',
        name: 'keyword',
        description: i18n.global.t('Domain.homeAgent.tool.metadataSearch.keyword'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'types',
        name: 'types',
        description: i18n.global.t('Domain.homeAgent.tool.metadataSearch.types'),
        required: false,
        valueType: { type: 'array', elementType: { type: 'string' } },
      },
      {
        id: 'limit',
        name: 'limit',
        description: i18n.global.t('Domain.homeAgent.tool.metadataSearch.limit'),
        required: false,
        valueType: domainAgentIntegerValueType(1, 100),
      },
    ],
    execute: async (args, context) => {
      const subject = await resolveModelSubject(args, context);
      const keyword = String(args.keyword ?? '').trim();
      const requested = normalizeMetadataTypes(parseListArg(args.types));
      const limit = clampNumber(args.limit, 1, 100, 20);
      const { metadata, access } = selectModelMembers(subject.metadata, args.access, requested);
      const types: MetadataSection[] = access ? ['properties'] : requested;
      const { matches, total } = searchMetadataPage(metadata, keyword, types, limit, metadataTypeName);
      return devicePropertyAnalysisResult({
        subject: {
          type: subject.type,
          id: subject.id,
          name: subject.name,
          productId: subject.productId,
          productName: subject.productName,
        },
        keyword,
        types,
        counts: metadataCounts(subject.metadata),
        matches,
      }, {
        ...metadataPageEvidence(matches, total, limit),
        status: matches.length ? 'ok' : 'empty',
        summary: {
          reference: { type: subject.type, id: subject.id },
          subjectType: subject.type,
          subjectId: subject.id,
          keyword,
          ...(access ? { access } : {}),
          returned: matches.length,
        },
      });
    },
  }),
  ...createPropertyReadTools<HomeAgentCapabilityContext>({
    t: key => i18n.global.t(key),
    legacyCopy: {
      displayName: i18n.global.t('Domain.homeAgent.tool.latestProperties.displayName'),
      progressText: i18n.global.t('Domain.homeAgent.tool.latestProperties.progressText'),
      description: i18n.global.t('Domain.homeAgent.tool.latestProperties.description'),
      help: i18n.global.t('Domain.homeAgent.tool.latestProperties.help'),
      propertyIds: i18n.global.t('Domain.homeAgent.tool.latestProperties.propertyIds'),
      limit: i18n.global.t('Domain.homeAgent.tool.latestProperties.limit'),
    },
    subjectInputs: [{
      id: 'deviceId', name: 'deviceId', valueType: 'string', required: true,
      description: i18n.global.t('Domain.homeAgent.tool.common.deviceIdRequired'),
    }],
    resolve: async (args, context) => {
      ensureDevicePermission(context);
      const deviceId = firstTextArg(args, 'deviceId');
      if (!deviceId) throw createDeviceSubjectRequiredError('deviceId', i18n.global.t('Domain.homeAgent.tool.common.deviceIdMissing'));
      const { metadata, name } = await fetchDeviceSubject(deviceId);
      return { deviceId, deviceName: displayName(name, deviceId), properties: asArray(metadata.properties) };
    },
    legacyIds: parseListArg,
    clampNumber,
    normalizeToolError,
    compactInlineValue,
  }),
  defineClientTool<Record<string, unknown>, HomeAgentCapabilityContext, Record<string, unknown>>({
    id: DEVICE_DOMAIN_TOOL_IDS.onlineOfflineSummary,
    description: {
      text: i18n.global.t('DeviceConnectionAgent.eventSummary'),
      capabilities: ['subject.connection.summary'],
    },
    presentation: {
      displayName: i18n.global.t('IotDeviceDetailAgent.tools.device_online_offline_summary.name'),
      progressText: i18n.global.t('IotDeviceDetailAgent.tools.device_online_offline_summary.progress'),
    },
    inputs: [
      { id: 'deviceId', valueType: 'string', required: true, description: i18n.global.t('Domain.homeAgent.tool.common.deviceIdRequired') },
      ...logTime.inputs,
    ],
    inputAlternatives: logTime.inputAlternatives,
    temporal: logTime.temporal,
    effect: { kind: 'READ' },
    owner: { module: 'device-manager-ui', group: 'device-domain' },
    output: connectionSummaryOutput,
    execute: async (args, context, call) => {
      ensureDevicePermission(context);
      const deviceId = typeof args.deviceId === 'string' ? args.deviceId.trim() : '';
      if (!deviceId) throw createDeviceSubjectRequiredError('deviceId', i18n.global.t('Domain.homeAgent.tool.common.deviceIdMissing'));
      const range = resolveDomainAgentTimeRange(args, { now: call?.environment?.turnStartedAt });
      const latest = async (type: 'online' | 'offline') => {
        const response = await iotDeviceDetailRealApi.queryLog(deviceId, logPageQuery({}, range, 0, 1, [type]));
        ensureSuccessResult(response);
        const { total, data } = readLogPage(response);
        if (!total) return { total };
        const row = data[0];
        const at = Number(row?.timestamp);
        if (data.length !== 1 || !row || (row.deviceId != null && row.deviceId !== deviceId)
          || (row.type?.value ?? row.type) !== type || !Number.isSafeInteger(at) || at < range.start || at > range.end) {
          throw new Error(i18n.global.t('IotDeviceDetailAgent.errors.incompleteLogRecords'));
        }
        return { total, at };
      };
      const queriedAt = formatDeviceInstant(Date.now(), call?.environment?.timeZone);
      const [device, online, offline] = await Promise.all([getRawDevice(deviceId), latest('online'), latest('offline')]);
      const deviceName = displayName(device.name, device.id);
      const state = enumValue(device.state);
      const storedState = ['online', 'offline', 'notActive'].includes(state) ? state : undefined;
      const lastStoredEvent = online.at === offline.at ? undefined : (online.at ?? -1) > (offline.at ?? -1) ? 'online' : 'offline';
      const sinceOfflineMs = offline.at === undefined ? undefined : range.end - offline.at;
      const summary = {
        deviceId: device.id, deviceName, queriedAt, storedState, onlineCount: online.total, offlineCount: offline.total,
        onlineAt: online.at, offlineAt: offline.at, lastStoredEvent, sinceOfflineMs,
      };
      const locale = call?.executionContext?.locale;
      const time = new Intl.DateTimeFormat(locale, {
        timeZone: call?.environment?.timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
        hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3,
      });
      const zoneId = time.resolvedOptions().timeZone;
      const t = (key: string, values: (string | number)[] = []) => i18n.global.t(key, values, { locale });
      const stamp = (at?: number) => at === undefined ? t('DeviceConnectionAgent.noStoredEvent') : time.format(at);
      const label = deviceName ?? (deviceId.length <= 64 && call?.executionContext?.userMessage?.match(/[a-zA-Z0-9_-]+/g)?.includes(deviceId)
        ? deviceId : undefined);
      const description = label && [
        t('DeviceConnectionAgent.eventFacts', [
          label, stamp(range.start), stamp(range.end), zoneId, online.total, stamp(online.at), offline.total, stamp(offline.at),
        ]),
        lastStoredEvent
          ? t('DeviceConnectionAgent.lastEvent', [t(`IotDeviceDetail.trace.messageType.${lastStoredEvent}`)])
          : online.at !== undefined && t('DeviceConnectionAgent.simultaneous'),
        sinceOfflineMs !== undefined && t('DeviceConnectionAgent.sinceOffline', [elapsedClock(sinceOfflineMs)]),
        storedState && t('DeviceConnectionAgent.stateFact', [t(`DeviceDataCapability.state.${storedState}`), queriedAt]),
      ].filter(Boolean).join(' ');
      return clientToolResult.success(summary, {
        summary: { ...summary, description }, requestedRange: { ...range, zoneId }, supportsAbsenceClaim: false,
        claims: label && description ? [{
          id: 'summary', role: 'summary', visibility: 'user', binding: connectionSummaryOutput.name, label, value: description,
        }] : undefined,
        warnings: [t('DeviceConnectionAgent.eventCoverage')],
      });
    },
  }),
  createDevicePropertyHistorySummaryTool<HomeAgentCapabilityContext, Record<string, unknown>>({
    resolveCountLabel: historySourceLabel,
    copy: {
      displayName: i18n.global.t('Domain.homeAgent.tool.historySummary.displayName'),
      progressText: i18n.global.t('Domain.homeAgent.tool.historySummary.progressText'),
      description: i18n.global.t('Domain.homeAgent.tool.historySummary.description'),
      help: i18n.global.t('Domain.homeAgent.tool.historySummary.help'),
    },
    inputs: [
      {
        id: 'deviceId',
        name: 'deviceId',
        description: i18n.global.t('Domain.homeAgent.tool.common.deviceIdRequired'),
        required: true,
        valueType: 'string',
      },
      {
        id: 'propertyId',
        name: 'propertyId',
        description: i18n.global.t('Domain.homeAgent.tool.common.propertyId'),
        required: true,
        valueType: 'string',
      },
      {
        id: 'startTime',
        name: 'startTime',
        description: i18n.global.t('Domain.homeAgent.tool.common.startTime'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'endTime',
        name: 'endTime',
        description: i18n.global.t('Domain.homeAgent.tool.common.endTime'),
        required: false,
        valueType: 'string',
      },
      timeRangeInput(),
      {
        id: 'sampleLimit',
        name: 'sampleLimit',
        description: i18n.global.t('Domain.homeAgent.tool.historySummary.sampleLimit'),
        required: false,
        valueType: domainAgentIntegerValueType(0, 10),
      },
    ],
    execute: async (args, context, call) => {
      const page = await readPropertyHistory(args, context, args.sampleLimit === 0 ? 0 : clampNumber(args.sampleLimit, 1, 10, 3), call.environment);
      return page.summary();
    },
  }),
  createDevicePropertyHistoryTool<HomeAgentCapabilityContext>({
    copy: {
      displayName: i18n.global.t('Domain.homeAgent.tool.history.displayName'),
      progressText: i18n.global.t('Domain.homeAgent.tool.history.progressText'),
      description: i18n.global.t('Domain.homeAgent.tool.history.description'),
      help: i18n.global.t('Domain.homeAgent.tool.history.help'),
    },
    inputs: [
      {
        id: 'deviceId',
        name: 'deviceId',
        description: i18n.global.t('Domain.homeAgent.tool.common.deviceIdRequired'),
        required: true,
        valueType: 'string',
      },
      {
        id: 'propertyId',
        name: 'propertyId',
        description: i18n.global.t('Domain.homeAgent.tool.common.propertyId'),
        required: true,
        valueType: 'string',
      },
      {
        id: 'startTime',
        name: 'startTime',
        description: i18n.global.t('Domain.homeAgent.tool.common.startTime'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'endTime',
        name: 'endTime',
        description: i18n.global.t('Domain.homeAgent.tool.common.endTime'),
        required: false,
        valueType: 'string',
      },
      timeRangeInput(),
      {
        id: 'limit',
        name: 'limit',
        description: i18n.global.t('Domain.homeAgent.tool.history.limit'),
        required: false,
        valueType: domainAgentIntegerValueType(1, 50),
      },
    ],
    execute: async (args, context, call) => {
      const page = await readPropertyHistory(args, context, clampNumber(args.limit, 1, 50, 20), call.environment);
      return page.detail(call.executionContext?.userMessage, historySourceLabel);
    },
  }),
  createDevicePropertyAggregateTool<HomeAgentCapabilityContext>({
    displayName: i18n.global.t('Domain.homeAgent.tool.aggregate.displayName'),
    progressText: i18n.global.t('Domain.homeAgent.tool.aggregate.progressText'),
    copy: {
      description: i18n.global.t('Domain.homeAgent.tool.aggregate.description'),
      help: i18n.global.t('Domain.homeAgent.tool.aggregate.help'),
      propertyId: i18n.global.t('Domain.homeAgent.tool.aggregate.propertyId'),
      propertyIds: i18n.global.t('Domain.homeAgent.tool.aggregate.propertyIds'),
      aggregation: i18n.global.t('Domain.homeAgent.tool.aggregate.agg'),
      interval: i18n.global.t('Domain.homeAgent.tool.aggregate.interval'),
      startTime: i18n.global.t('DeviceDetail.agentTools.propertyAggregate.inputs.startTime'),
      endTime: i18n.global.t('DeviceDetail.agentTools.propertyAggregate.inputs.endTime'),
      timeRange: i18n.global.t('DeviceDetail.agentTools.propertyAggregate.inputs.timeRange'),
      limit: i18n.global.t('Domain.homeAgent.tool.aggregate.limit'),
      deviceIdMissing: i18n.global.t('Domain.homeAgent.tool.common.deviceIdMissing'),
      propertyIdMissing: i18n.global.t('Domain.homeAgent.tool.common.propertyIdMissing'),
      nonNumericWarning: propertyId => i18n.global.t(
        'Domain.homeAgent.tool.aggregate.nonNumericWarning',
        [propertyId],
      ),
      longitudeLabel: propertyLabel => i18n.global.t(
        'Domain.homeAgent.tool.aggregate.longitudeLabel',
        [propertyLabel],
      ),
      latitudeLabel: propertyLabel => i18n.global.t(
        'Domain.homeAgent.tool.aggregate.latitudeLabel',
        [propertyLabel],
      ),
      pathResolutionAdjusted: (requested, resolved) => i18n.global.t(
        'Domain.homeAgent.tool.aggregate.pathResolutionAdjusted',
        [requested, resolved],
      ),
      truncated: i18n.global.t('Domain.homeAgent.tool.aggregate.truncated'),
    },
    decorateInputs: inputs => [
      {
        id: 'deviceId',
        name: 'deviceId',
        description: i18n.global.t('Domain.homeAgent.tool.common.deviceIdRequired'),
        required: true,
        valueType: 'string',
      },
      ...inputs,
    ],
    resolveSubject: async (args, context) => {
      ensureDevicePermission(context);
      const deviceId = firstTextArg(args, 'deviceId');
      if (!deviceId) return { deviceId: '', metadata: {} };
      const { name, metadata } = await fetchDeviceSubject(deviceId);
      return { deviceId, deviceName: displayName(name, deviceId), metadata };
    },
    resolveTimeRange: (args) => resolveDeviceToolTimeRange(args, {
      invalidInputMessage: i18n.global.t('DeviceDetail.agentTools.common.errors.timeRangeInvalid'),
    }),
    describeTimeRange: describeDeviceToolTimeRange,
    dataTypeText,
    compactValue: compactInlineValue,
  }),
  ].filter((tool) => (
    hasDomainTools
    && (!DEVICE_ONLY_TOOL_IDS.has(tool.id) || includeDeviceTools)
  ));
};

export const DEVICE_DOMAIN_MENU_CODES = {
  instance: DEVICE_INSTANCE_MENU_CODE,
  product: DEVICE_PRODUCT_MENU_CODE,
};

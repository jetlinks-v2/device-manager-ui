import i18n from '@jetlinks-web-core/locales';
import {
  registerHomeAgentCapabilityProvider,
  type HomeAgentCapabilityContext,
  type HomeAgentCapabilityProvider,
} from '@jetlinks-web-core/layout/components/AiChat/homeAgentCapabilities';
import type { AiClientToolDefinition } from '@jetlinks-web-core/layout/components/AiChat/clientTools';
import { clientToolOutput, defineClientTool } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi';
import { adaptDeviceSearchPage } from '../../../agentCapabilities/deviceSearchResult';
import { saveAiAgentHandoff } from '@jetlinks-web-core/layout/components/AiChat/agentHandoff';
import { getOrgList, queryDetails } from '../../../api/instance';
import { findDeviceAgentMenu, isDeviceAgentMenuRoute } from '../../../agentCapabilities/deviceMenus';
import { resolveDeviceAgentDetailNavigation } from '../../../agentCapabilities/deviceAgentNavigation';
import { toDevice } from '../../../api/device';
import { objectCatalogApi } from '@jetlinks-web-core/api/relation-objects';
import {
  attachCatalogReadingTerms,
  catalogReadingCandidateQuery,
  compactLatestValues,
  readCatalogReadingConditions,
  resolveCatalogReadings,
  type CatalogReadingMatched,
  type CatalogReadingProblem,
  type CatalogReadingTerm,
} from './catalogReadingSearch';

const DEVICE_INSTANCE_SEARCH_TOOL = 'device_instance_search';
const DEVICE_DETAIL_AGENT_CLIENT_ID = 'deviceDetailChat';
const DEVICE_AGENT_SUBJECT_TYPE = 'device';

const normalizeText = (value: unknown) => String(value || '').trim();
const normalizeComparableText = (value: unknown) => normalizeText(value).toLowerCase();

const firstTextArg = (args: Record<string, any>, ...keys: string[]) => {
  for (const key of keys) {
    const text = normalizeText(args[key]);
    if (text) {
      return text;
    }
  }
  return '';
};

const clampPageSize = (value: unknown) => {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue)) {
    return 10;
  }
  return Math.min(20, Math.max(1, Math.floor(numberValue)));
};

const isDiagnosisHandoffGoal = (value: unknown) => {
  const text = normalizeComparableText(value);
  return !!text && [
    '分析',
    '诊断',
    '排查',
    '健康',
    '稳定',
    '运行',
    '今日',
    '告警',
    '日志',
    '接入',
    '离线',
    '上线',
    '下线',
    '异常',
    '问题',
    'analyze',
    'diagnose',
    'troubleshoot',
    'health',
    'stable',
    'stability',
    'running',
    'operation',
    'alarm',
    'log',
    'offline',
    'online',
    'issue',
  ].some((keyword) => text.includes(keyword));
};

const isPositiveHandoffIntent = (value: unknown) => {
  if (value === true) return true;
  const text = normalizeComparableText(value);
  return [
    'true',
    'yes',
    'y',
    '1',
    'analysis',
    'analyze',
    'diagnosis',
    'diagnose',
    'troubleshoot',
    '分析',
    '诊断',
    '排查',
  ].includes(text);
};

const createDeviceAgentHandoff = (
  target: NonNullable<ReturnType<typeof resolveDeviceAgentDetailNavigation>>,
  deviceId: string,
  userGoal: unknown,
  fallbackPrompt: string,
  force = false,
  context?: Record<string, any>,
) => {
  const prompt = (normalizeText(userGoal) || normalizeText(fallbackPrompt)).slice(0, 1000);
  if (!deviceId || !prompt || (!force && !isDiagnosisHandoffGoal(prompt))) {
    return '';
  }
  return saveAiAgentHandoff({
    clientId: DEVICE_DETAIL_AGENT_CLIENT_ID,
    subjectType: DEVICE_AGENT_SUBJECT_TYPE,
    subjectId: deviceId,
    prompt,
    context,
    source: 'device-instance-home',
    routeName: target.routeName,
    menuCode: target.menu.code,
    path: target.path,
  });
};

const buildDeviceDetailLink = (target: NonNullable<ReturnType<typeof resolveDeviceAgentDetailNavigation>>) => {
  const params = new URLSearchParams({
    route: target.routeName,
    menu: target.menu.code,
    params: JSON.stringify(target.params),
    query: JSON.stringify(target.query),
  });
  return `#${params.toString()}`;
};

const toPageIndex = (value: unknown) => {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? Math.max(0, Math.floor(numberValue)) : 0;
};

const isDeviceInstanceRoute = (context: HomeAgentCapabilityContext) => (
  isDeviceAgentMenuRoute(context, 'instance')
);

const isDeviceInstanceAvailable = (context: HomeAgentCapabilityContext) => (
  !!findDeviceAgentMenu(context, 'instance')
);

const getPromptExamples = () => [
  i18n.global.t('Instance.homeAgent.prompt.searchDevice'),
  i18n.global.t('Instance.homeAgent.prompt.onlineDevices'),
  i18n.global.t('Instance.homeAgent.prompt.offlineDevices'),
];

const getSpecificDeviceWorkflowGuides = () => [
  {
    id: 'device-instance:specific-device-routing',
    name: i18n.global.t('Instance.homeAgent.workflow.specificDevice.name'),
    description: i18n.global.t('Instance.homeAgent.workflow.specificDevice.description'),
    when: i18n.global.t('Instance.homeAgent.workflow.specificDevice.when'),
    scenarios: [
      i18n.global.t('Instance.homeAgent.workflow.specificDevice.scenario.deviceContext'),
      i18n.global.t('Instance.homeAgent.workflow.specificDevice.scenario.noActiveSubject'),
    ],
    keywords: ['device', 'device instance', '设备', '设备实例'],
    priority: 100,
    steps: [
      {
        title: i18n.global.t('Instance.homeAgent.workflow.specificDevice.step.extract.title'),
        description: i18n.global.t('Instance.homeAgent.workflow.specificDevice.step.extract.description'),
        required: true,
      },
      {
        title: i18n.global.t('Instance.homeAgent.workflow.specificDevice.step.search.title'),
        description: i18n.global.t('Instance.homeAgent.workflow.specificDevice.step.search.description'),
        tools: [DEVICE_INSTANCE_SEARCH_TOOL],
        inputs: {
          keyword: 'device-id-or-name-clue',
          organizationName: 'optional-organization-clue',
          limit: 5,
        },
        required: true,
      },
      {
        title: i18n.global.t('Instance.homeAgent.workflow.specificDevice.step.resolve.title'),
        description: i18n.global.t('Instance.homeAgent.workflow.specificDevice.step.resolve.description'),
        required: true,
      },
      {
        title: i18n.global.t('Instance.homeAgent.workflow.specificDevice.step.handoff.title'),
        description: i18n.global.t('Instance.homeAgent.workflow.specificDevice.step.handoff.description'),
        required: true,
      },
    ],
    output: i18n.global.t('Instance.homeAgent.workflow.specificDevice.output'),
    notes: i18n.global.t('Instance.homeAgent.workflow.specificDevice.notes'),
  },
];

const resolvePagedResult = (response: any) => {
  const result = response?.result ?? response?.data ?? response ?? {};
  const data = result?.data ?? result?.records ?? result?.result ?? (Array.isArray(result) ? result : []);
  const list = Array.isArray(data) ? data : [];
  const total = Number(result?.total ?? result?.count ?? list.length);
  return {
    list,
    total: Number.isFinite(total) ? total : list.length,
  };
};

const enumValue = (value: any) => (
  value && typeof value === 'object' ? value.value : value
);

const enumText = (value: any) => (
  value && typeof value === 'object' ? value.text : value
);

const likeValue = (value: unknown) => {
  const text = normalizeText(value);
  if (!text) {
    return '';
  }
  return text.includes('%') ? text : `%${text}%`;
};

const setFilterValue = (filter: Record<string, any>, key: string, value: unknown) => {
  const text = normalizeText(value);
  if (text) {
    filter[key] = text;
  }
};

const setLikeFilterValue = (filter: Record<string, any>, key: string, value: unknown) => {
  const text = likeValue(value);
  if (text) {
    filter[`${key}$like$ignoreCase`] = text;
  }
};

const setIdOrNameLikeFilter = (filter: Record<string, any>, value: unknown) => {
  const text = likeValue(value);
  if (text) {
    filter['id$like$ignoreCase'] = text;
    filter['$or$name$like$ignoreCase'] = text;
  }
};

const productInfoFilterValue = (args: Record<string, any>) => {
  const filters = [
    ['classifiedId', firstTextArg(args, 'classifiedId', 'categoryId')],
    ['accessId', firstTextArg(args, 'accessId', 'gatewayId')],
    ['accessProvider', firstTextArg(args, 'accessProvider')],
  ]
    .map(([column, value]) => {
      const text = normalizeText(value);
      return text ? { column, termType: 'eq', value: text } : undefined;
    })
    .filter(Boolean);
  return filters.length ? filters : undefined;
};

const organizationAssetFilter = (organizationIds: string[]) => {
  const ids = organizationIds.map(normalizeText).filter(Boolean);
  return ids.length ? {
    'id$dim-assets': JSON.stringify({
      assetType: 'device',
      targets: ids.map((id) => ({ type: 'org', id })),
    }),
  } : {};
};

const buildSearchFilter = (args: Record<string, any>, relationFilter: Record<string, any> = {}) => {
  const keyword = firstTextArg(args, 'keyword', 'query');
  const idOrName = firstTextArg(args, 'idOrName', 'deviceIdOrName', 'device');
  const id = firstTextArg(args, 'id', 'deviceId');
  const name = firstTextArg(args, 'name', 'deviceName');

  const filter: Record<string, any> = {};
  const idOrNameValue = keyword || idOrName;
  if (idOrNameValue) {
    // QueryParamEntity.filter avoids hand-built terms in the client tool.
    setIdOrNameLikeFilter(filter, idOrNameValue);
  } else {
    setLikeFilterValue(filter, 'id', id);
  }

  setLikeFilterValue(filter, 'name', name);
  setLikeFilterValue(filter, 'productName', firstTextArg(args, 'productName'));
  setFilterValue(filter, 'productId', firstTextArg(args, 'productId'));
  setFilterValue(filter, 'state', firstTextArg(args, 'state'));
  setFilterValue(filter, 'deviceType', firstTextArg(args, 'deviceType'));
  setLikeFilterValue(filter, 'describe', firstTextArg(args, 'describe', 'description'));

  const productInfo = productInfoFilterValue(args);
  if (productInfo) {
    filter['productId$product-info'] = productInfo;
  }

  // Keep extra AND filters after the id/name OR pair; the backend parser preserves map order.
  Object.assign(filter, relationFilter);

  return filter;
};

const isOrganizationFilterAvailable = (context: HomeAgentCapabilityContext) => (
  !!context.findMenu('system/Department')
);

const compactOrganization = (item: Record<string, any>) => ({
  id: normalizeText(item.id),
  name: normalizeText(item.name),
  code: normalizeText(item.code),
});

const searchOrganizations = async (keyword: string) => {
  const response = await getOrgList({
    paging: false,
    filter: {
      'id$like$ignoreCase': likeValue(keyword),
      '$or$name$like$ignoreCase': likeValue(keyword),
    },
  });

  if (response?.success === false) {
    throw new Error(response?.message || 'organization search failed');
  }

  return resolvePagedResult(response)
    .list
    .map(compactOrganization)
    .filter((item) => item.id);
};

const resolveOrganizationFilter = async (args: Record<string, any>, context: HomeAgentCapabilityContext) => {
  const organizationId = firstTextArg(args, 'organizationId', 'orgId');
  const organizationName = firstTextArg(args, 'organizationName', 'orgName');
  const organizationKeyword = firstTextArg(args, 'organizationKeyword', 'orgKeyword');
  const keyword = organizationKeyword || organizationName || organizationId;

  if (!keyword) {
    return {
      filter: {},
      candidates: [],
      selected: [],
    };
  }

  if (!isOrganizationFilterAvailable(context)) {
    return {
      filter: {},
      candidates: [],
      selected: [],
      error: i18n.global.t('Instance.homeAgent.tool.search.organizationNoPermission'),
    };
  }

  if (organizationId && !organizationName && !organizationKeyword) {
    const selected = [{ id: organizationId, name: '', code: '' }];
    return {
      filter: organizationAssetFilter([organizationId]),
      candidates: selected,
      selected,
    };
  }

  const candidates = await searchOrganizations(keyword);
  if (!candidates.length) {
    return {
      filter: {},
      candidates: [],
      selected: [],
      notFound: true,
    };
  }

  const comparableId = normalizeComparableText(organizationId);
  const comparableName = normalizeComparableText(organizationName || organizationKeyword);
  const exactMatches = candidates.filter((item) => (
    (!!comparableId && normalizeComparableText(item.id) === comparableId)
    || (!!comparableName && normalizeComparableText(item.name) === comparableName)
    || (!!comparableName && normalizeComparableText(item.code) === comparableName)
  ));
  const selected = exactMatches.length
    ? exactMatches
    : (candidates.length === 1 ? candidates : []);

  if (!selected.length) {
    return {
      filter: {},
      candidates,
      selected: [],
      needsSelection: true,
    };
  }

  return {
    filter: organizationAssetFilter(selected.map((item) => item.id)),
    candidates,
    selected,
  };
};

const resolveDeviceHandoffPrompt = (title: string, userGoal?: unknown) => (
  normalizeText(userGoal)
  || i18n.global.t('Instance.homeAgent.tool.search.handoffPromptFallback', [title])
);

const pickSearchContext = (
  args: Record<string, any>,
  extra: Record<string, any> = {},
) => ({
  keyword: firstTextArg(args, 'keyword', 'query', 'idOrName', 'name', 'deviceName'),
  deviceId: firstTextArg(args, 'deviceId', 'id'),
  productId: firstTextArg(args, 'productId'),
  productName: firstTextArg(args, 'productName'),
  state: firstTextArg(args, 'state'),
  deviceType: firstTextArg(args, 'deviceType'),
  accessProvider: firstTextArg(args, 'accessProvider'),
  accessId: firstTextArg(args, 'accessId'),
  ...extra,
});

const buildDeviceHandoffContext = (
  item: Record<string, any>,
  userGoal: unknown,
  sourceContext: unknown,
  searchContext: Record<string, any> = {},
) => ({
  sourcePage: 'device-instance',
  userGoal: normalizeText(userGoal),
  sourceContext: normalizeText(sourceContext),
  targetDevice: {
    id: normalizeText(item.id),
    name: normalizeText(item.name),
    productId: normalizeText(item.productId),
    productName: normalizeText(item.productName),
    deviceType: {
      value: enumValue(item.deviceType),
      text: enumText(item.deviceType),
    },
    state: {
      value: enumValue(item.state),
      text: enumText(item.state),
    },
    accessProvider: normalizeText(item.accessProvider),
    accessId: normalizeText(item.accessId),
  },
  search: searchContext,
});

const resolveLatestUserGoal = (context: HomeAgentCapabilityContext) => (
  normalizeText(context.latestUserMessage?.content)
);

const compactDevice = (
  item: Record<string, any>,
  context: HomeAgentCapabilityContext,
  userGoal?: unknown,
  prepareHandoff = false,
  searchContext: Record<string, any> = {},
) => {
  const id = normalizeText(item.id);
  const title = normalizeText(item.name) || id;
  const target = resolveDeviceAgentDetailNavigation(context, toDevice(item));
  const handoffReady = target && createDeviceAgentHandoff(
    target,
    id,
    userGoal,
    resolveDeviceHandoffPrompt(title, userGoal),
    prepareHandoff,
    buildDeviceHandoffContext(item, userGoal, searchContext.sourceContext, searchContext),
  );
  const detailLink = target ? buildDeviceDetailLink(target) : undefined;
  const latestValues = compactLatestValues(item.latestValues);
  return {
    id,
    name: item.name,
    productId: item.productId,
    productName: item.productName,
    deviceType: {
      value: enumValue(item.deviceType),
      text: enumText(item.deviceType),
    },
    state: {
      value: enumValue(item.state),
      text: enumText(item.state),
    },
    accessProvider: item.accessProvider,
    createTime: item.createTime,
    ...(latestValues ? { latestValues } : {}),
    detailRoute: target ? { routeName: target.routeName, params: target.params, query: target.query } : undefined,
    detailLink,
    markdownLink: detailLink ? `[${i18n.global.t('Instance.homeAgent.detailLink', [title])}](${detailLink})` : undefined,
    handoff: {
      nextStep: i18n.global.t('Instance.homeAgent.tool.search.handoffNextStep'),
      singleDeviceDiagnosis: i18n.global.t('Instance.homeAgent.tool.search.handoffSingleDeviceDiagnosis'),
      contextPrepared: !!handoffReady,
    },
  };
};

const buildHomeReplyPolicy = () => [
  i18n.global.t('Instance.homeAgent.tool.search.homeScope'),
  i18n.global.t('Instance.homeAgent.tool.search.handoffSingleDeviceDiagnosis'),
  i18n.global.t('Instance.homeAgent.tool.search.handoffNoReport'),
];

const readingCompareType = {
  type: 'object',
  properties: [
    {
      id: 'op',
      name: 'op',
      valueType: {
        type: 'enum',
        elements: [
          { value: 'eq' },
          { value: 'not' },
          { value: 'gt' },
          { value: 'gte' },
          { value: 'lt' },
          { value: 'lte' },
          { value: 'btw' },
        ],
      },
    },
    {
      id: 'value',
      name: 'value',
      valueType: { type: 'string' },
    },
  ],
};

const readingSelectionResult = (problem: CatalogReadingProblem, pageSize: number) => ({
  ok: true as const,
  total: 0,
  pageIndex: 0,
  pageSize,
  items: [] as [],
  readingSelection: problem,
  needsReadingSelection: true,
  replyPolicy: buildHomeReplyPolicy(),
  summary: i18n.global.t(`Instance.homeAgent.tool.search.reading.${problem.status}`),
  instruction: i18n.global.t(`Instance.homeAgent.tool.search.reading.${problem.status}Instruction`),
});

const resolveReadingTerms = async (args: Record<string, any>) => {
  const conditions = readCatalogReadingConditions(args.conditions);
  if (!Array.isArray(conditions)) return conditions;
  if (!conditions.length) return undefined;
  const productId = firstTextArg(args, 'productId') || undefined;
  const productName = firstTextArg(args, 'productName') || undefined;
  const terms: CatalogReadingTerm[] = [];
  const matched: CatalogReadingMatched[] = [];
  for (const condition of conditions) {
    const planned = resolveCatalogReadings([{
      condition,
      entries: await objectCatalogApi.candidates(catalogReadingCandidateQuery(condition.name)),
    }], productId, productName);
    if (!planned.ok) return planned.problem;
    terms.push(...planned.terms);
    matched.push(...planned.matched);
  }
  return { terms, matched };
};

const searchDevices = async (args: Record<string, any>, context: HomeAgentCapabilityContext) => {
  const menu = findDeviceAgentMenu(context, 'instance');
  if (!menu) {
    return {
      ok: false,
      error: i18n.global.t('Instance.homeAgent.tool.search.noPermission'),
    };
  }

  const organizationFilter = await resolveOrganizationFilter(args, context);
  if (organizationFilter.error) {
    return {
      ok: false,
      error: organizationFilter.error,
    };
  }
  if (organizationFilter.notFound) {
    return {
      ok: true,
      total: 0,
      pageIndex: 0,
      pageSize: clampPageSize(args.limit ?? args.pageSize),
      items: [],
      organizationCandidates: [],
      replyPolicy: buildHomeReplyPolicy(),
      summary: i18n.global.t('Instance.homeAgent.tool.search.organizationNotFound'),
      instruction: i18n.global.t('Instance.homeAgent.tool.search.organizationInstruction'),
    };
  }
  if (organizationFilter.needsSelection) {
    return {
      ok: true,
      total: 0,
      pageIndex: 0,
      pageSize: clampPageSize(args.limit ?? args.pageSize),
      items: [],
      organizationCandidates: organizationFilter.candidates,
      needsOrganizationSelection: true,
      replyPolicy: buildHomeReplyPolicy(),
      summary: i18n.global.t('Instance.homeAgent.tool.search.organizationNeedSelection', [
        organizationFilter.candidates.length,
      ]),
      instruction: i18n.global.t('Instance.homeAgent.tool.search.organizationInstruction'),
    };
  }

  const pageSize = clampPageSize(args.limit ?? args.pageSize);
  const pageIndex = toPageIndex(args.pageIndex);
  const readings = await resolveReadingTerms(args);
  if (readings && !('terms' in readings)) {
    return readingSelectionResult(readings, pageSize);
  }
  const matchedReadings: CatalogReadingMatched[] | undefined = readings?.matched;
  const readingConstrained = !!matchedReadings?.length;
  const response = await queryDetails(attachCatalogReadingTerms({
    paging: true,
    pageIndex,
    pageSize,
    filter: buildSearchFilter(args, organizationFilter.filter),
  }, readings?.terms));

  if (response?.success === false) {
    throw new Error(response?.message || 'device instance search failed');
  }

  const { list, total } = resolvePagedResult(response);
  const latestUserGoal = resolveLatestUserGoal(context);
  const explicitUserGoal = firstTextArg(args, 'userGoal');
  const explicitSourceContext = firstTextArg(args, 'handoffContext');
  const handoffGoalText = [
    explicitUserGoal,
    latestUserGoal,
    args.intent,
    args.keyword,
    args.query,
    args.idOrName,
    args.name,
    args.deviceName,
    args.id,
    args.deviceId,
    explicitSourceContext,
  ].map(normalizeText).filter(Boolean).join(' ');
  const shouldPrepareHandoff = total === 1
    || isPositiveHandoffIntent(args.handoffIntent)
    || isDiagnosisHandoffGoal(handoffGoalText);
  const handoffPromptSource = isPositiveHandoffIntent(args.handoffIntent) || isDiagnosisHandoffGoal(handoffGoalText)
    ? (explicitUserGoal || latestUserGoal || handoffGoalText)
    : (explicitUserGoal || latestUserGoal);
  const handoffSearchContext = pickSearchContext(args, {
    sourceContext: explicitSourceContext || latestUserGoal,
    latestUserMessage: context.latestUserMessage ? {
      content: latestUserGoal,
      createdAt: context.latestUserMessage.createdAt,
    } : undefined,
    matchedTotal: total,
    returnedCount: list.length,
    selectedOrganizations: organizationFilter.selected,
  });
  return {
    ok: true,
    total,
    pageIndex,
    pageSize,
    menu: {
      code: menu.code,
      path: menu.path,
      markdownLink: `[${i18n.global.t('Instance.homeAgent.menu.deviceInstance')}](#menu=${encodeURIComponent(menu.code)})`,
    },
    organizationCandidates: organizationFilter.candidates,
    selectedOrganizations: organizationFilter.selected,
    items: list.map((item) => compactDevice(
      item,
      context,
      handoffPromptSource,
      shouldPrepareHandoff,
      handoffSearchContext,
    )),
    replyPolicy: buildHomeReplyPolicy(),
    handoff: {
      nextStep: i18n.global.t('Instance.homeAgent.tool.search.handoffNextStep'),
      singleDeviceDiagnosis: i18n.global.t('Instance.homeAgent.tool.search.handoffSingleDeviceDiagnosis'),
    },
    ...(readingConstrained ? { matchedReadings, readingConstrained } : {}),
    summary: i18n.global.t(
      readingConstrained && total === 0
        ? 'Instance.homeAgent.tool.search.readingConstrainedSummary'
        : 'Instance.homeAgent.tool.search.summary',
      [total, list.length],
    ),
    instruction: matchedReadings?.length
      ? `${i18n.global.t('Instance.homeAgent.tool.search.reading.matchedInstruction')} ${i18n.global.t('Instance.homeAgent.tool.search.linkInstruction')}`
      : i18n.global.t('Instance.homeAgent.tool.search.linkInstruction'),
  };
};

const createDeviceInstanceTools = (): AiClientToolDefinition<HomeAgentCapabilityContext>[] => ([
  defineClientTool<Record<string, any>, HomeAgentCapabilityContext, Awaited<ReturnType<typeof searchDevices>>>({
    id: DEVICE_INSTANCE_SEARCH_TOOL,
    presentation: {
      displayName: i18n.global.t('Instance.homeAgent.tool.search.displayName'),
      progressText: i18n.global.t('Instance.homeAgent.tool.search.progressText'),
    },
    description: {
      text: i18n.global.t('Instance.homeAgent.tool.search.description'),
      help: i18n.global.t('Instance.homeAgent.tool.search.help'),
      capabilities: ['asset.device.search'],
    },
    inputs: [
      {
        id: 'keyword',
        name: 'keyword',
        description: i18n.global.t('Instance.homeAgent.tool.search.keyword'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'idOrName',
        name: 'idOrName',
        description: i18n.global.t('Instance.homeAgent.tool.search.idOrName'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'id',
        name: 'id',
        description: i18n.global.t('Instance.homeAgent.tool.search.id'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'name',
        name: 'name',
        description: i18n.global.t('Instance.homeAgent.tool.search.name'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'productId',
        name: 'productId',
        description: i18n.global.t('Instance.homeAgent.tool.search.productId'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'productName',
        name: 'productName',
        description: i18n.global.t('Instance.homeAgent.tool.search.productName'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'state',
        name: 'state',
        description: i18n.global.t('Instance.homeAgent.tool.search.state'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'deviceType',
        name: 'deviceType',
        description: i18n.global.t('Instance.homeAgent.tool.search.deviceType'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'classifiedId',
        name: 'classifiedId',
        description: i18n.global.t('Instance.homeAgent.tool.search.classifiedId'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'accessId',
        name: 'accessId',
        description: i18n.global.t('Instance.homeAgent.tool.search.accessId'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'accessProvider',
        name: 'accessProvider',
        description: i18n.global.t('Instance.homeAgent.tool.search.accessProvider'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'describe',
        name: 'describe',
        description: i18n.global.t('Instance.homeAgent.tool.search.describe'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'userGoal',
        name: 'userGoal',
        description: i18n.global.t('Instance.homeAgent.tool.search.userGoal'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'handoffIntent',
        name: 'handoffIntent',
        description: i18n.global.t('Instance.homeAgent.tool.search.handoffIntent'),
        required: false,
        valueType: 'boolean',
      },
      {
        id: 'handoffContext',
        name: 'handoffContext',
        description: i18n.global.t('Instance.homeAgent.tool.search.handoffContext'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'organizationId',
        name: 'organizationId',
        description: i18n.global.t('Instance.homeAgent.tool.search.organizationId'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'organizationName',
        name: 'organizationName',
        description: i18n.global.t('Instance.homeAgent.tool.search.organizationName'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'organizationKeyword',
        name: 'organizationKeyword',
        description: i18n.global.t('Instance.homeAgent.tool.search.organizationKeyword'),
        required: false,
        valueType: 'string',
      },
      {
        id: 'conditions',
        name: 'conditions',
        description: i18n.global.t('Instance.homeAgent.tool.search.conditions'),
        required: false,
        valueType: {
          type: 'array',
          elementType: {
            type: 'object',
            properties: [
              { id: 'name', name: 'name', valueType: { type: 'string' } },
              { id: 'value', name: 'value', valueType: readingCompareType },
              { id: 'time', name: 'time', valueType: readingCompareType },
              { id: 'since', name: 'since', valueType: readingCompareType },
              { id: 'duration', name: 'duration', valueType: readingCompareType },
            ],
          },
        },
      },
      {
        id: 'limit',
        name: 'limit',
        description: i18n.global.t('Instance.homeAgent.tool.search.limit'),
        required: false,
        valueType: 'int',
      },
      {
        id: 'pageIndex',
        name: 'pageIndex',
        description: i18n.global.t('Instance.homeAgent.tool.search.pageIndex'),
        required: false,
        valueType: 'int',
      },
    ],
    output: [
      clientToolOutput.lookup({ name: 'device-id', shape: 'device.ids', select: result => result.items?.map(item => item.id) || [] }),
      clientToolOutput.recordSet({ name: 'device-records', shape: 'tabular.records', select: result => result.items || [] }),
    ],
    effect: { kind: 'READ' },
    owner: { module: 'device-manager-ui', group: 'device-search' },
    execute: async (args, context) => adaptDeviceSearchPage(await searchDevices(args, context)),
  }),
]);

const createDeviceInstanceCapabilities = (context: HomeAgentCapabilityContext) => {
  const currentRoute = isDeviceInstanceRoute(context);
  const menu = findDeviceAgentMenu(context, 'instance');
  if (!menu) return [];
  return [
    {
      id: 'device-instance:search',
      name: i18n.global.t('Instance.homeAgent.capability.search.name'),
      description: i18n.global.t('Instance.homeAgent.capability.search.description'),
      kind: 'tool' as const,
      category: 'device-instance',
      menuCode: menu.code,
      routeName: menu.routeName || menu.code,
      path: menu.path,
      order: 10,
      keywords: ['device', 'instance', 'search', '设备', '实例', '搜索'],
      metadata: {
        currentRoute,
        promptExamples: getPromptExamples(),
      },
    },
  ];
};

export const deviceInstanceHomeAgentProvider: HomeAgentCapabilityProvider = {
  id: 'device-instance',
  order: 90,
  getCapabilities: (context) => (isDeviceInstanceAvailable(context)
    ? createDeviceInstanceCapabilities(context)
    : []),
  getClientTools: (context) => (isDeviceInstanceAvailable(context) ? createDeviceInstanceTools() : []),
  getPromptExamples: (context) => (isDeviceInstanceRoute(context)
    ? getPromptExamples()
    : []),
  getWorkflowGuides: (context) => (isDeviceInstanceAvailable(context)
    ? getSpecificDeviceWorkflowGuides()
    : []),
  getSystemPromptLines: (context) => {
    if (isDeviceInstanceRoute(context)) {
      return i18n.global.t('Instance.homeAgent.prompt.system');
    }
    return isDeviceInstanceAvailable(context)
      ? i18n.global.t('Instance.homeAgent.prompt.globalSystem')
      : [];
  },
};

export const registerDeviceInstanceHomeAgentProvider = () => (
  registerHomeAgentCapabilityProvider(deviceInstanceHomeAgentProvider)
);

export default deviceInstanceHomeAgentProvider;

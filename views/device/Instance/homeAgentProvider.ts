import type { ObjectReference } from '@jetlinks-web-core/object-capability/types';
import i18n from '@jetlinks-web-core/locales';
import { registerHomeAgentCapabilityProvider } from '@jetlinks-web-core/layout/components/AiChat/homeAgentRegistry';
import type {
  HomeAgentCapabilityContext,
  HomeAgentCapabilityProvider,
} from '@jetlinks-web-core/layout/components/AiChat/homeAgentContracts';
import type { AiClientToolCall, AiClientToolDefinition } from '@jetlinks-web-core/layout/components/AiChat/clientTools';
import { selectDomainAgentScopeCandidate } from '@jetlinks-web-core/layout/components/AiChat/clientToolScope';
import { DomainAgentInputError } from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools';
import { clientToolOutput, defineClientTool } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi';
import { adaptDeviceSearchPage, deviceRecordSet, resolveSearchPage, withDeviceDisplayValues } from '../../../agentCapabilities/deviceSearchResult';
import { createDeviceScopeInput, deviceQueryLabel, deviceScopeLabel, formatDeviceInstant, resolveDeviceScope } from '../../../agentCapabilities/deviceStateFields';
import { getIotDeviceScopeTerms } from '../../../deviceListProvider';
import { saveAiAgentHandoff } from '@jetlinks-web-core/layout/components/AiChat/agentHandoff';
import { getOrgList, queryDeviceDirectory } from '../../../api/instance';
import { findDeviceAgentMenu, isDeviceAgentMenuRoute } from '../../../agentCapabilities/deviceMenus';
import { reportDeviceCheck, receiptText } from '../../../agentCapabilities/deviceGuidance/receipt';
import { resolveDeviceAgentDetailNavigation } from '../../../agentCapabilities/deviceAgentNavigation';
import { toDevice } from '../../../api/device';

const DEVICE_INSTANCE_SEARCH_CAPABILITY = 'asset.device.search';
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
  title: string,
  context?: Record<string, any>,
) => {
  const prompt = (normalizeText(userGoal)
    || i18n.global.t('Instance.homeAgent.tool.search.handoffPromptFallback', [title])).slice(0, 1000);
  if (!deviceId || !prompt) {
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
  i18n.global.t('DeviceFunctionGuidance.receipt.checkDevice'),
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
        capability: DEVICE_INSTANCE_SEARCH_CAPABILITY,
        required: true,
      },
      {
        title: i18n.global.t('Instance.homeAgent.workflow.specificDevice.step.resolve.title'),
        description: i18n.global.t('Instance.homeAgent.workflow.specificDevice.step.resolve.description'),
        required: true,
      },
    ],
    output: i18n.global.t('Instance.homeAgent.workflow.specificDevice.output'),
  },
];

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
    // Apply state, product and organization filters to both keyword matches.
    filter.$nest = { 'id$like$ignoreCase': text, '$or$name$like$ignoreCase': text };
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

const queryOrganizations = async (filter: Record<string, unknown>) => {
  const response = await getOrgList({ paging: false, filter });
  if (response?.success === false) {
    throw new Error(response?.message || 'organization search failed');
  }
  return resolveSearchPage(response);
};

type OrganizationChoice = ReturnType<typeof compactOrganization>;

const chooseOrganization = async (
  call: AiClientToolCall,
  matches: OrganizationChoice[],
  rows: Record<string, any>[],
  context: HomeAgentCapabilityContext,
) => {
  const locale = call.executionContext?.locale;
  const message = (key: string) => i18n.global.t(`Instance.homeAgent.tool.search.${key}`, {}, { locale });
  const byChild = new Map(rows.map(row => [normalizeText(row.id), normalizeText(row.parentId)]));
  const labels = matches.map(item => [item.name, item.code].filter(Boolean).join(' · '));
  const parents = new Map<string, string>();
  if (new Set(labels).size < matches.length) {
    const ids = [...new Set(matches.map(item => byChild.get(item.id)).filter(Boolean))];
    if (ids.length) {
      const { list } = await queryOrganizations({ 'id$in': ids });
      for (const row of list) parents.set(normalizeText(row.id), normalizeText(row.name));
    }
  }
  const choices = matches.map((value, index) => ({
    id: value.id,
    title: [parents.get(byChild.get(value.id) || ''), labels[index]].filter(Boolean).join(' / '),
    value,
  }));
  const distinguishable = new Set(choices.map(item => item.title)).size === choices.length;
  const selection = await selectDomainAgentScopeCandidate(call, choices, distinguishable, choices.length, {
    question: message('organizationSelect'),
    cancel: i18n.global.t('I18n.cancel', {}, { locale }),
    required: message('organizationSelect'),
    cancelled: message('organizationCancelled'),
    incomplete: message('organizationRefine'),
    invalid: message('organizationRefine'),
  });
  // The directory grant or membership can change while the user is choosing.
  const selected = selection.value;
  if (!isOrganizationFilterAvailable(context)) {
    throw new DomainAgentInputError('scope.selection.invalid', message('organizationNoPermission'), 'terminal');
  }
  const { list } = await queryOrganizations({ 'id$in': [selected.id] });
  call.signal?.throwIfAborted();
  if (list.length !== 1 || normalizeText(list[0].id) !== selected.id
    || normalizeText(list[0].parentId) !== byChild.get(selected.id)) {
    throw new DomainAgentInputError('scope.selection.invalid', message('organizationRefine'), 'terminal');
  }
  return compactOrganization(list[0]);
};

const resolveOrganizationFilter = async (
  args: Record<string, any>, context: HomeAgentCapabilityContext, call?: AiClientToolCall,
) => {
  const locale = call?.executionContext?.locale;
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
      error: i18n.global.t('Instance.homeAgent.tool.search.organizationNoPermission', {}, { locale }),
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

  const { list, total } = await queryOrganizations({
    'id$like$ignoreCase': likeValue(keyword),
    '$or$name$like$ignoreCase': likeValue(keyword),
  });
  const candidates = list.map(compactOrganization).filter(item => item.id);
  if (candidates.length !== list.length || (total !== undefined && list.length !== total)) {
    throw new DomainAgentInputError('scope.selection.incomplete',
      i18n.global.t('Instance.homeAgent.tool.search.organizationRefine', {}, { locale }), 'terminal');
  }
  if (!candidates.length) {
    return {
      filter: {},
      candidates: [],
      selected: [],
      notFound: true,
    };
  }

  const comparableName = normalizeComparableText(organizationName || organizationKeyword);
  const exactMatches = candidates.filter(item => organizationId
    ? item.id === organizationId
    : normalizeComparableText(item.name) === comparableName
      || normalizeComparableText(item.code) === comparableName);
  // A name or code may be shared by different organizations. Never combine their asset scopes.
  const matches = organizationId || exactMatches.length ? exactMatches : candidates;
  const interactive = matches.length > 1 && call?.requestInput;
  if (!interactive && matches.length !== 1) {
    return { filter: {}, candidates, selected: [], needsSelection: true };
  }

  const selected = interactive ? await chooseOrganization(call, matches, list, context) : matches[0];
  return {
    filter: organizationAssetFilter([selected.id]),
    // Unselected options belong to the local interaction, not to the completed search.
    candidates: interactive ? [selected] : candidates,
    selected: [selected],
  };
};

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
  searchContext?: Record<string, any>,
  locale?: string,
) => {
  const id = normalizeText(item.id);
  const title = normalizeText(item.name) || id;
  const target = resolveDeviceAgentDetailNavigation(context, toDevice(item));
  const handoffReady = searchContext && target && createDeviceAgentHandoff(
    target,
    id,
    userGoal,
    title,
    buildDeviceHandoffContext(item, userGoal, searchContext.sourceContext, searchContext),
  );
  const detailLink = target ? buildDeviceDetailLink(target) : undefined;
  return withDeviceDisplayValues({
    id,
    ...(id ? { reference: { type: 'device', id } satisfies ObjectReference } : {}),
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
    detailRoute: target ? { routeName: target.routeName, params: target.params, query: target.query } : undefined,
    detailLink,
    markdownLink: detailLink ? `[${i18n.global.t('Instance.homeAgent.detailLink', [title])}](${detailLink})` : undefined,
    ...(searchContext ? { handoff: { contextPrepared: !!handoffReady } } : {}),
  }, locale);
};

const searchDevices = async (args: Record<string, any>, context: HomeAgentCapabilityContext, call?: AiClientToolCall) => {
  const locale = call?.executionContext?.locale;
  const menu = findDeviceAgentMenu(context, 'instance');
  if (!menu) {
    return {
      ok: false,
      error: i18n.global.t('Instance.homeAgent.tool.search.noPermission', {}, { locale }),
    };
  }

  const deviceScope = resolveDeviceScope(args.deviceScope);
  const organizationFilter = await resolveOrganizationFilter(args, context, call);
  if (organizationFilter.error) {
    return {
      ok: false,
      error: organizationFilter.error,
    };
  }
  if (organizationFilter.notFound || organizationFilter.needsSelection) {
    return {
      ok: true,
      deviceScope,
      pageIndex: 0,
      pageSize: clampPageSize(args.limit ?? args.pageSize),
      items: [],
      organizationCandidates: organizationFilter.candidates,
      needsOrganizationSelection: true,
      summary: organizationFilter.notFound
        ? i18n.global.t('Instance.homeAgent.tool.search.organizationNotFound', {}, { locale })
        : i18n.global.t('Instance.homeAgent.tool.search.organizationNeedSelection', [
          organizationFilter.candidates.length,
        ], { locale }),
      instruction: i18n.global.t('Instance.homeAgent.tool.search.organizationInstruction', {}, { locale }),
    };
  }

  const pageSize = clampPageSize(args.limit ?? args.pageSize);
  const pageIndex = toPageIndex(args.pageIndex);
  const filter = buildSearchFilter(args, organizationFilter.filter);
  if (deviceScope === 'iot') {
    // QueryParamEntity.filter replaces terms. Keep the scope ANDed with any explicit product filter.
    filter.$nestScope = Object.fromEntries(getIotDeviceScopeTerms().map(({ column, value }) => [column, value]));
  }
  const queriedAt = formatDeviceInstant(Date.now(), call?.environment?.timeZone);
  const response = await queryDeviceDirectory({
    paging: true,
    pageIndex,
    pageSize,
    filter,
  }, call?.signal);

  if (response?.success === false) {
    throw new Error(response?.message || 'device instance search failed');
  }

  const { list, total } = resolveSearchPage(response);
  const latestUserGoal = resolveLatestUserGoal(context);
  if (total === 1 && list.length === 1 && list[0].id && isDeviceInstanceAvailable(context)) {
    reportDeviceCheck(call, queriedAt, () => receiptText('registered'));
  }
  const explicitUserGoal = firstTextArg(args, 'userGoal');
  const explicitSourceContext = firstTextArg(args, 'handoffContext');
  const shouldPrepareHandoff = total === 1 && list.length === 1 && isPositiveHandoffIntent(args.handoffIntent);
  const handoffSearchContext = shouldPrepareHandoff ? pickSearchContext(args, {
    deviceScope,
    sourceContext: explicitSourceContext || latestUserGoal,
    latestUserMessage: context.latestUserMessage ? {
      content: latestUserGoal,
      createdAt: context.latestUserMessage.createdAt,
    } : undefined,
    matchedTotal: total,
    returnedCount: list.length,
    selectedOrganizations: organizationFilter.selected,
  }) : undefined;
  return {
    ok: true,
    deviceScope,
    queriedAt,
    stateFilter: filter.state,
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
      explicitUserGoal || latestUserGoal,
      handoffSearchContext,
      locale,
    )),
    summary: total === undefined ? undefined : i18n.global.t('Instance.homeAgent.tool.search.summary', [
      total,
      list.length,
    ]),
  };
};

const createDeviceInstanceTools = (context: HomeAgentCapabilityContext): AiClientToolDefinition<HomeAgentCapabilityContext>[] => {
  const tool = defineClientTool<Record<string, any>, HomeAgentCapabilityContext, Awaited<ReturnType<typeof searchDevices>>>({
    id: DEVICE_INSTANCE_SEARCH_TOOL,
    presentation: {
      displayName: i18n.global.t('Instance.homeAgent.tool.search.displayName'),
      progressText: i18n.global.t('Instance.homeAgent.tool.search.progressText'),
    },
    description: {
      text: i18n.global.t('Instance.homeAgent.tool.search.description'),
      help: i18n.global.t('Instance.homeAgent.tool.search.help'),
      capabilities: [DEVICE_INSTANCE_SEARCH_CAPABILITY],
    },
    inputs: [
      createDeviceScopeInput(false),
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
      ...(isOrganizationFilterAvailable(context)
        ? ['organizationId', 'organizationName', 'organizationKeyword'].map(id => ({
            id,
            name: id,
            description: i18n.global.t(`Instance.homeAgent.tool.search.${id}`),
            required: false,
            valueType: 'string' as const,
          }))
        : []),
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
      {
        ...deviceRecordSet<Awaited<ReturnType<typeof searchDevices>>>(result => result.items || []),
        resolveLabel: (result, _value, _fields, locale) => {
          const title = i18n.global.t('UnifiedDeviceList.title', {}, { locale });
          const state = result.stateFilter;
          const status = ['online', 'offline', 'notActive'].includes(state)
            ? i18n.global.t(`DeviceDataCapability.state.${state}`, {}, { locale }) : undefined;
          return [title, result.deviceScope && deviceScopeLabel(result.deviceScope, locale), status,
            result.queriedAt && deviceQueryLabel(result.queriedAt, locale)].filter(Boolean).join(' · ');
        },
      },
    ],
    effect: { kind: 'READ' },
    owner: { module: 'device-manager-ui', group: 'device-search' },
    execute: async (args, context, call) => adaptDeviceSearchPage(await searchDevices(args, context, call)),
  });
  // Retain explicit legacy arguments for replay. New handoffs already have the request and search context.
  tool.expands = { ...tool.expands, 'x-model-compatibility': { legacyArguments: ['userGoal', 'handoffContext'] } };
  return [tool];
};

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
        objectType: DEVICE_AGENT_SUBJECT_TYPE,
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
  getClientTools: (context) => (isDeviceInstanceAvailable(context) ? createDeviceInstanceTools(context) : []),
  getPromptExamples: (context) => (isDeviceInstanceAvailable(context) && isDeviceInstanceRoute(context)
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

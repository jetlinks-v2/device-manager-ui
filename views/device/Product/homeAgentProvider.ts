import i18n from '@jetlinks-web-core/locales';
import type { ObjectReference } from '@jetlinks-web-core/object-capability/types';
import {
  registerHomeAgentCapabilityProvider,
  type HomeAgentCapabilityContext,
  type HomeAgentCapabilityProvider,
  type HomeAgentWorkflowGuide,
} from '@jetlinks-web-core/layout/components/AiChat/homeAgentCapabilities';
import type { AiClientToolCall, AiClientToolDefinition } from '@jetlinks-web-core/layout/components/AiChat/clientTools';
import { selectDomainAgentScopeCandidate } from '@jetlinks-web-core/layout/components/AiChat/clientToolScope';
import { DomainAgentInputError } from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools';
import { getProjectIdFromLocation } from '@jetlinks-web-core/utils/project-path';
import { clientToolOutput, defineClientTool } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi';
import { adaptDeviceSearchPage, resolveSearchPage } from '../../../agentCapabilities/deviceSearchResult';
import { compactHomeAgentCapability } from '@jetlinks-web-core/layout/components/AiChat/homeAgentCatalog';
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment';
import { queryGatewayList, queryProductList } from '../../../api/product';
import { metadataFields, metadataItemId, parseJsonObject, propertyUnits } from '../agentTools/deviceMetadata';
import {
  createDeviceGuidanceCapabilities,
  DEVICE_GUIDANCE_MENU_CODES,
  DEVICE_ONBOARDING_CAPABILITY_ID,
} from '../../../agentCapabilities/deviceGuidance/homeAgentProvider';
import { findDeviceAgentMenu, isDeviceAgentMenuRoute } from '../../../agentCapabilities/deviceMenus';
import { reportDeviceCheck, receiptText } from '../../../agentCapabilities/deviceGuidance/receipt';

const DEVICE_PRODUCT_MENU_CODE = 'device/Product';
const DEVICE_PRODUCT_DETAIL_ROUTE = 'device/Product/Detail';
const DEVICE_PRODUCT_SEARCH_CAPABILITY = 'asset.product.search';
const DEVICE_PRODUCT_SEARCH_TOOL = 'device_product_search';
const PRODUCT_SEARCH_INPUT_IDS = [
  'keyword', 'idOrName', 'id', 'name', 'state', 'deviceType',
  'classifiedId', 'accessId', 'accessProvider', 'model', 'transportProtocol', 'describe', 'limit', 'pageIndex',
];

const normalizeText = (value: unknown) => String(value || '').trim();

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

const toPageIndex = (value: unknown) => {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? Math.max(0, Math.floor(numberValue)) : 0;
};

const enumValue = (value: any) => (value && typeof value === 'object' ? value.value : value);

const enumText = (value: any) => (value && typeof value === 'object' ? value.text : value);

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
    filter[`${key}$like`] = text;
  }
};

const setIdOrNameLikeFilter = (filter: Record<string, any>, value: unknown) => {
  const text = likeValue(value);
  if (text) {
    filter.$nest = { 'id$like': text, '$or$name$like': text };
  }
};

const isDeviceProductRoute = (context: HomeAgentCapabilityContext) => (
  isDeviceAgentMenuRoute(context, 'product')
);

const isDeviceProductAvailable = (context: HomeAgentCapabilityContext) => (
  !!findDeviceAgentMenu(context, 'product')
);

const buildProductSearchFilter = (args: Record<string, any>) => {
  const keyword = firstTextArg(args, 'keyword', 'query');
  const idOrName = firstTextArg(args, 'idOrName', 'productIdOrName', 'product');
  const id = firstTextArg(args, 'id', 'productId');
  const name = firstTextArg(args, 'name', 'productName');
  const onlyUncertainId = id && !name && !keyword && !idOrName && args.strictId !== true;
  const filter: Record<string, any> = {};

  const idOrNameValue = keyword || idOrName || (onlyUncertainId ? id : '');
  if (idOrNameValue) {
    setIdOrNameLikeFilter(filter, idOrNameValue);
  } else {
    setLikeFilterValue(filter, 'id', id);
  }

  setLikeFilterValue(filter, 'name', name);
  setFilterValue(filter, 'state', firstTextArg(args, 'state'));
  setFilterValue(filter, 'deviceType', firstTextArg(args, 'deviceType'));
  setFilterValue(filter, 'classifiedId', firstTextArg(args, 'classifiedId', 'categoryId'));
  setFilterValue(filter, 'accessId', firstTextArg(args, 'accessId', 'gatewayId'));
  setFilterValue(filter, 'accessProvider', firstTextArg(args, 'accessProvider'));
  setLikeFilterValue(filter, 'model', args.model);
  setFilterValue(filter, 'transportProtocol', args.transportProtocol);
  setLikeFilterValue(filter, 'describe', firstTextArg(args, 'describe', 'description'));

  return filter;
};

const compactProduct = (item: Record<string, any>) => {
  const id = normalizeText(item.id);
  const title = normalizeText(item.name) || id;
  const detailLink = `#route=${encodeURIComponent(DEVICE_PRODUCT_DETAIL_ROUTE)}&menu=${encodeURIComponent(DEVICE_PRODUCT_MENU_CODE)}&id=${encodeURIComponent(id)}`;
  return {
    id,
    ...(id ? { reference: { type: 'product', id } satisfies ObjectReference } : {}),
    name: item.name,
    model: item.model,
    transportProtocol: item.transportProtocol,
    messageProtocol: item.messageProtocol,
    deviceType: {
      value: enumValue(item.deviceType),
      text: enumText(item.deviceType),
    },
    state: {
      value: enumValue(item.state),
      text: enumText(item.state),
    },
    classifiedId: item.classifiedId,
    accessId: item.accessId,
    accessName: item.accessName,
    accessProvider: item.accessProvider,
    createTime: item.createTime,
    detailRoute: {
      routeName: DEVICE_PRODUCT_DETAIL_ROUTE,
      params: { id },
    },
    detailLink,
    markdownLink: `[${i18n.global.t('Product.homeAgent.detailLink', [title])}](${detailLink})`,
  };
};

// 仅旧宿主回退到菜单快照。实时复核没有命中表示原入口已失效。
const canReadMenu = (context: HomeAgentCapabilityContext, code: string) => (
  context.findCurrentMenu ? !!context.findCurrentMenu(code) : !!context.findMenu(code)
);

// 仅核对所选产品已绑定的网关。无受权回执时不推断未配置，也不向模型传递连接参数。
const readProductGateway = async (accessId: string, context: HomeAgentCapabilityContext, signal?: AbortSignal) => {
  const canRead = () => DEVICE_GUIDANCE_MENU_CODES.gateway.some(code => canReadMenu(context, code));
  if (!accessId || !canRead()) return;
  const response = await queryGatewayList({
    paging: false,
    terms: [{ column: 'id', termType: 'eq', value: accessId }],
    includes: ['id', 'name', 'state', 'transport', 'protocol'],
  }).catch(() => undefined);
  signal?.throwIfAborted();
  const rows = response?.result;
  if (!canRead() || response?.success === false || (response?.status != null && Number(response.status) !== 200) ||
    !Array.isArray(rows) || rows.length !== 1 || rows[0]?.id !== accessId) return;
  const { id, name, state, transport, protocol } = rows[0];
  return { id, name, state: enumValue(state), transport, protocol, queriedAt: Date.now() };
};

const searchProducts = async (args: Record<string, any>, context: HomeAgentCapabilityContext, call?: AiClientToolCall) => {
  const menu = findDeviceAgentMenu(context, 'product');
  const project = getProjectIdFromLocation();
  const message = (key: string) => i18n.global.t(`Product.homeAgent.tool.search.${key}`, {}, { locale: call?.executionContext?.locale });
  if (!menu || !canReadMenu(context, menu.code)) {
    return {
      ok: false,
      error: i18n.global.t('Product.homeAgent.tool.search.noPermission'),
    };
  }

  const pageSize = clampPageSize(args.limit ?? args.pageSize);
  const pageIndex = toPageIndex(args.pageIndex);
  const filter = buildProductSearchFilter(args);
  const checkScope = () => {
    call?.signal?.throwIfAborted();
    if (project !== getProjectIdFromLocation() || !canReadMenu(context, menu.code)) {
      throw new DomainAgentInputError('scope.selection.invalid', message('noPermission'), 'terminal');
    }
  };
  const query = async (criteria: Record<string, unknown>) => {
    const response = await queryProductList({ paging: true, pageIndex, pageSize, filter: criteria });
    checkScope();
    return resolveSearchPage(response);
  };
  let { list, total } = await query(filter);
  let queriedAt = Date.now();
  let access;
  if (args.checkAccess === true && (list.length || total !== 0)) {
    const choices = list.map(item => {
      const id = normalizeText(item.id);
      const name = normalizeText(item.name);
      return {
        id, value: id,
        title: name && name !== id ? name : i18n.global.t('Product.homeAgent.menu.deviceProduct'),
        description: [item.model, item.transportProtocol, item.accessName]
          .filter(text => typeof text === 'string' && text && text !== id && text !== item.accessId).join(' · '),
      };
    });
    // An opaque ID can bind an option, but cannot help a user distinguish otherwise identical choices.
    if (new Set(choices.map(item => JSON.stringify([item.title, item.description]))).size !== choices.length) {
      throw new DomainAgentInputError('scope.selection.incomplete', message('refine'), 'terminal');
    }
    const selected = await selectDomainAgentScopeCandidate(call, choices, pageIndex === 0 && total === list.length, total ?? 0, {
      question: message('choose'), required: message('choose'), cancel: message('cancel'),
      cancelled: message('cancelled'), incomplete: message('refine'), invalid: message('refine'),
    });
    checkScope();
    if (selected.source === 'user') {
      ({ list, total } = await query({ ...filter, id: selected.value }));
      queriedAt = Date.now();
      if (total !== 1 || list.length !== 1 || list[0].id !== selected.value) {
        throw new DomainAgentInputError('scope.selection.invalid', message('refine'), 'terminal');
      }
    }
    const product = list[0];
    const properties = parseJsonObject(product.metadata).properties;
    const fields = metadataFields(properties);
    const gateway = await readProductGateway(normalizeText(product.accessId), context, call?.signal);
    access = {
      productId: product.id,
      selection: selected.source,
      gateway,
      gatewayVerified: gateway?.state != null,
      ...(Array.isArray(properties) ? {
        properties: fields.slice(0, 20).map(field => ({ id: metadataItemId(field), name: field.name, ...propertyUnits(field) })),
        truncated: fields.length > 20 || fields.length !== properties.length,
      } : {}),
    };
    checkScope();
    reportDeviceCheck(call, gateway?.queriedAt ?? queriedAt, () => {
      const gatewayStatus = gateway?.state === 'enabled' ? 'gatewayEnabled'
        : gateway?.state === 'disabled' ? 'gatewayDisabled' : 'gatewayUnknown';
      const protocol = product.messageProtocol && product.transportProtocol ? 'protocol' : 'protocolUnknown';
      return [
        receiptText(protocol), receiptText(gatewayStatus),
        Array.isArray(properties) && fields.length === properties.length
          ? receiptText('properties', fields.length) : receiptText('propertiesUnknown'),
        receiptText('afterSetup'),
      ].join(' · ');
    });
  } else if (args.checkAccess === true && total === 0) {
    reportDeviceCheck(call, queriedAt, () => receiptText('noProduct'));
  }
  return {
    ok: true,
    queriedAt,
    access,
    total,
    pageIndex,
    pageSize,
    menu: {
      code: menu.code,
      path: menu.path,
      markdownLink: `[${i18n.global.t('Product.homeAgent.menu.deviceProduct')}](#menu=${encodeURIComponent(menu.code)})`,
    },
    items: list.map(compactProduct),
    summary: total === undefined ? undefined : i18n.global.t('Product.homeAgent.tool.search.summary', [
      total,
      list.length,
    ]),
    instruction: message(args.checkAccess === true ? 'accessEvidence' : 'instruction'),
  };
};

const getProductPromptExamples = () => [
  i18n.global.t('DeviceFunctionGuidance.receipt.checkProduct'),
  i18n.global.t('Product.homeAgent.prompt.searchProduct'),
  i18n.global.t('Product.homeAgent.prompt.findEnabledProduct'),
  i18n.global.t('Product.homeAgent.prompt.ruleProduct'),
];

/** 从已授权功能声明生成入口，沿用统一设备页的受控打开行为，不让模型按标题猜菜单。 */
const getDeviceCreationEntry = (context: HomeAgentCapabilityContext) => {
  const capability = createDeviceGuidanceCapabilities(context)
    .find(item => item.id === DEVICE_ONBOARDING_CAPABILITY_ID);
  return capability ? compactHomeAgentCapability(capability) : undefined;
};

/** 私有化产品按当前表单与详情流程引导，设备创建步骤只对可访问设备列表的账号提供。 */
const getPrivateProductCreationGuides = (context: HomeAgentCapabilityContext): HomeAgentWorkflowGuide[] => {
  // SaaS 产品可能来自设备库模板，不能复用私有化手工创建步骤。
  if (!isPrivateDeployment()) {
    return [];
  }

  const deviceEntry = getDeviceCreationEntry(context);

  return [{
    id: 'device-product:create-private-product',
    name: i18n.global.t('Product.homeAgent.workflow.createPrivateProduct.name'),
    description: i18n.global.t('Product.homeAgent.workflow.createPrivateProduct.description'),
    when: i18n.global.t('Product.homeAgent.workflow.createPrivateProduct.when'),
    keywords: ['创建产品', '新增产品', '物模型', '新增属性', '首台设备', 'create product', 'thing model', 'MQTT'],
    priority: 100,
    steps: [
      {
        title: i18n.global.t('Product.homeAgent.workflow.createPrivateProduct.step.basic.title'),
        description: i18n.global.t('Product.homeAgent.workflow.createPrivateProduct.step.basic.description', [
          i18n.global.t('Save.index.912481-11'),
        ]),
      },
      {
        title: i18n.global.t('Product.homeAgent.workflow.createPrivateProduct.step.access.title'),
        description: i18n.global.t('Product.homeAgent.workflow.createPrivateProduct.step.access.description'),
      },
      {
        title: i18n.global.t('Product.homeAgent.workflow.createPrivateProduct.step.metadata.title'),
        description: i18n.global.t('Product.homeAgent.workflow.createPrivateProduct.step.metadata.description'),
      },
      ...(deviceEntry ? [{
        title: i18n.global.t('Product.homeAgent.workflow.createPrivateProduct.step.device.title'),
        description: i18n.global.t('Product.homeAgent.workflow.createPrivateProduct.step.device.description', [
          deviceEntry.markdownLink,
        ]),
      }] : []),
    ],
    output: i18n.global.t('Product.homeAgent.workflow.createPrivateProduct.output'),
    notes: [
      i18n.global.t('Product.homeAgent.workflow.createPrivateProduct.notes'),
      ...(!deviceEntry ? [i18n.global.t('Product.homeAgent.workflow.createPrivateProduct.noDeviceMenu')] : []),
    ],
  }];
};

/** 将页面事实随每次请求发送，避免仅有入口说明时模型自行补全不存在的字段或按钮。 */
const getProductSystemPromptLines = (context: HomeAgentCapabilityContext) => {
  if (!isDeviceProductAvailable(context)) {
    return [];
  }

  const lines = [i18n.global.t('Product.homeAgent.prompt.globalSystem')];
  if (isPrivateDeployment()) {
    lines.push(i18n.global.t('Product.homeAgent.prompt.privateCreation', [
      i18n.global.t('Save.index.912481-11'),
      i18n.global.t('Save.index.912481-13'),
      i18n.global.t('Save.index.912481-15'),
    ]));
    const deviceEntry = getDeviceCreationEntry(context);
    lines.push(deviceEntry
      ? i18n.global.t('Product.homeAgent.prompt.privateDeviceEntry', [deviceEntry.markdownLink])
      : i18n.global.t('Product.homeAgent.workflow.createPrivateProduct.noDeviceMenu'));
  }
  return lines;
};

const getProductWorkflowGuides = (): HomeAgentWorkflowGuide[] => [
  {
    id: 'device-product:resolve-product-id',
    name: i18n.global.t('Product.homeAgent.workflow.resolveProduct.name'),
    description: i18n.global.t('Product.homeAgent.workflow.resolveProduct.description'),
    when: i18n.global.t('Product.homeAgent.workflow.resolveProduct.when'),
    scenarios: [
      i18n.global.t('Product.homeAgent.workflow.resolveProduct.scenario.ruleFilter'),
      i18n.global.t('Product.homeAgent.workflow.resolveProduct.scenario.productContext'),
    ],
    keywords: ['product', 'product id', 'rule', 'subscription', '产品', '产品ID', '规则', '订阅'],
    priority: 95,
    steps: [
      {
        title: i18n.global.t('Product.homeAgent.workflow.resolveProduct.step.extract.title'),
        description: i18n.global.t('Product.homeAgent.workflow.resolveProduct.step.extract.description'),
        required: true,
      },
      {
        title: i18n.global.t('Product.homeAgent.workflow.resolveProduct.step.search.title'),
        description: i18n.global.t('Product.homeAgent.workflow.resolveProduct.step.search.description'),
        capability: DEVICE_PRODUCT_SEARCH_CAPABILITY,
        required: true,
      },
      {
        title: i18n.global.t('Product.homeAgent.workflow.resolveProduct.step.apply.title'),
        description: i18n.global.t('Product.homeAgent.workflow.resolveProduct.step.apply.description'),
        required: true,
      },
    ],
    output: i18n.global.t('Product.homeAgent.workflow.resolveProduct.output'),
    notes: i18n.global.t('Product.homeAgent.workflow.resolveProduct.notes'),
  },
];

const createProductTools = (): AiClientToolDefinition<HomeAgentCapabilityContext>[] => ([
  defineClientTool<Record<string, any>, HomeAgentCapabilityContext, Awaited<ReturnType<typeof searchProducts>>>({
    id: DEVICE_PRODUCT_SEARCH_TOOL,
    presentation: {
      displayName: i18n.global.t('Product.homeAgent.tool.search.displayName'),
      progressText: i18n.global.t('Product.homeAgent.tool.search.progressText'),
    },
    description: {
      text: i18n.global.t('Product.homeAgent.tool.search.description'),
      help: i18n.global.t('Product.homeAgent.tool.search.help'),
      capabilities: [DEVICE_PRODUCT_SEARCH_CAPABILITY],
    },
    inputs: [...PRODUCT_SEARCH_INPUT_IDS.map((id) => ({
      id,
      name: id,
      description: i18n.global.t(`Product.homeAgent.tool.search.${id}`),
      required: false,
      valueType: ['limit', 'pageIndex'].includes(id) ? 'int' : 'string',
    })), {
      id: 'checkAccess', name: 'checkAccess', valueType: 'boolean', required: false,
      description: i18n.global.t('Product.homeAgent.tool.search.checkAccess'),
    }],
    output: [
      clientToolOutput.lookup({ name: 'product-id', shape: 'product.ids', select: result => result.items?.map(item => item.id) || [] }),
      clientToolOutput.recordSet({ name: 'product-records', shape: 'tabular.records', select: result => result.items || [] }),
    ],
    effect: { kind: 'READ' },
    owner: { module: 'device-manager-ui', group: 'device-search' },
    execute: async (args, context, call) => adaptDeviceSearchPage(await searchProducts(args, context, call)),
  }),
]);

const createProductCapabilities = (context: HomeAgentCapabilityContext) => {
  const currentRoute = isDeviceProductRoute(context);
  const menu = findDeviceAgentMenu(context, 'product');
  if (!menu) return [];
  return [
    {
      id: 'device-product:search',
      name: i18n.global.t('Product.homeAgent.capability.search.name'),
      description: i18n.global.t('Product.homeAgent.capability.search.description'),
      kind: 'tool' as const,
      category: 'device-product',
      menuCode: menu.code,
      routeName: menu.routeName || menu.code,
      path: menu.path,
      order: 10,
      keywords: ['product', 'device product', 'search', '产品', '设备产品', '搜索'],
      metadata: {
        objectType: 'product',
        currentRoute,
        promptExamples: currentRoute ? getProductPromptExamples() : undefined,
      },
    },
  ];
};

export const deviceProductHomeAgentProvider: HomeAgentCapabilityProvider = {
  id: 'device-product',
  order: 80,
  getCapabilities: (context) => (isDeviceProductAvailable(context) ? createProductCapabilities(context) : []),
  getClientTools: (context) => (isDeviceProductAvailable(context) ? createProductTools() : []),
  getPromptExamples: (context) => (isDeviceProductAvailable(context) && isDeviceProductRoute(context) ? getProductPromptExamples() : []),
  getWorkflowGuides: (context) => (isDeviceProductAvailable(context)
    ? [...getPrivateProductCreationGuides(context), ...getProductWorkflowGuides()]
    : []),
  getSystemPromptLines: getProductSystemPromptLines,
};

export const registerDeviceProductHomeAgentProvider = () => (
  registerHomeAgentCapabilityProvider(deviceProductHomeAgentProvider)
);

export default deviceProductHomeAgentProvider;

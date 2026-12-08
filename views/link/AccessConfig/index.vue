<template>

    <DefineEmptyCreate>
      <j-permission-button
        type="primary"
        hasPermission="link/AccessConfig:add"
        @click="handleAdd"
      >
        <template #icon
        ><AIcon type="PlusOutlined"
        /></template>
        {{ $t('AccessConfig.index.764793-0') }}
      </j-permission-button>
    </DefineEmptyCreate>
    <j-page-container v-bind="$attrs">
        <div>
            <FullPage>
                <j-pro-table
                    ref="tableRef"
                    modeValue="CARD"
                    :columns="columns"
                    :request="list"
                    :defaultParams="{
                        sorts: [{ name: 'createTime', order: 'desc' }],
                    }"
                    gridColumn="3"
                    :gridColumns="[2, 3]"
                    :params="params"
                    class="pro-table__no-padding"
                >
                  <template #emptyText>
                    <CloudEmpty :search="params?.terms" :search-name="$t('Status.index.565893-14')">
                      <EmptyCreateButton />
                    </CloudEmpty>
                  </template>
                    <template #headerLeftRender>
                        <div class="access-component-list-toolbar">
                            <h2 class="access-component-list-title">
                                {{ $t('AccessComponent.listTitle.gateway') }}
                            </h2>
                        </div>
                    </template>
                    <template #headerRightRender>
	                      <a-flex :gap="16">
			                      <ConditionFilter
					                      class="access-component-list-search"
					                      :columns="columns"
					                      target="search-link-access-config"
					                      @search="handleSearch"
			                      />
			                      <EmptyCreateButton />
	                      </a-flex>

                    </template>
                    <template #card="slotProps">
                        <CardBox
                            action-layout="split"
                            primary-action-key="update"
                            :showStatus="true"
                            :value="slotProps"
                            :actions="getActions(slotProps)"
                            v-bind="slotProps"
                            :status="slotProps.state.value"
                            :statusText="slotProps.state.text"
                            :statusNames="{
                                enabled: 'processing',
                                disabled: 'error',
                            }"
                            @click="handleEye(slotProps)"
                        >
                            <template #img>
                                <slot name="img">
                                    <img
                                        :src="device.deviceAccess"
                                    />
                                </slot>
                            </template>
                            <template #content>
                                <div class="card-item-content">
                                    <j-ellipsis style="width: calc(100% - 100px)">
                                        <span class="card-title">
                                            {{ getI18nText(slotProps, 'name') }}
                                        </span>
                                    </j-ellipsis>
                                    <template v-if="slotProps.provider !== 'composite-device-gateway'">
                                        <a-row class="card-item-content-box">
                                            <a-col
                                                :span="12"
                                                v-if="slotProps.channelInfo"
                                                class="card-item-content-text"
                                            >
                                                <j-ellipsis
                                                    style="
                                                        width: calc(100% - 100px);
                                                    "
                                                >
                                                    <div
                                                        class="card-item-content-text-title"
                                                    >
                                                        {{
                                                            slotProps.channelInfo
                                                                .name
                                                        }}
                                                    </div>
                                                </j-ellipsis>
                                                <j-ellipsis
                                                    style="
                                                        width: calc(100% - 10px);
                                                        display: flex;
                                                        margin-top: 4px;
                                                    "
                                                    v-if="
                                                        slotProps.channelInfo
                                                            .addresses
                                                    "
                                                >
                                                    <a-badge
                                                        :status="
                                                            getStatus(slotProps)
                                                        "
                                                    />
                                                    <a-tooltip placement="top" :title="addressesTip(slotProps.channelInfo.addresses)">
                                                        <div
                                                            v-for="i in (slotProps.channelInfo.addresses || []).slice(0, 1)"
                                                            :key="i.address"
                                                            class="item"
                                                        >
                                                        <span>{{ i.address }}</span>
                                                        <span v-if="(slotProps.channelInfo.addresses || []).length > 1">
                                                            {{
                                                            $t("components.FifthKind.409083-0", [slotProps.channelInfo.addresses.length])
                                                            }}
                                                        </span>
                                                        </div>
                                                    </a-tooltip>
                                                </j-ellipsis>
                                            </a-col>
                                            <a-col
                                                :span="12"
                                                v-if="slotProps.protocolDetail"
                                                class="card-item-content-text"
                                            >
                                                <div
                                                    class="card-item-content-text-title"
                                                >
                                                    {{ $t('AccessConfig.index.764793-1') }}
                                                </div>
                                                <j-ellipsis
                                                    style="width: calc(100% - 10px)"
                                                    :lineClamp="2"
                                                >
                                                    <div>
                                                        {{
                                                            getI18nText(
                                                                slotProps.protocolDetail,
                                                                'name',
                                                            )
                                                        }}
                                                    </div>
                                                </j-ellipsis>
                                            </a-col>
                                        </a-row>
                                        <a-row class="card-item-content-description">
                                            <a-col :span="24">
                                                <j-ellipsis :lineClamp="2" style="width: calc(100% - 10px)">
                                                    {{ getDescription(slotProps) }}
                                                </j-ellipsis>
                                            </a-col>
                                        </a-row>
                                    </template>
                                    <template v-else>
                                        <a-row class="card-item-content-box">
                                            <a-col :span="24" class="card-item-content-text">
                                                <span>{{ $t('AccessConfig.index.viewSubGateway') }}</span>
                                            </a-col>
                                        </a-row>
                                    </template>
                                    <!-- <a-row>
                                        <a-col
                                            :span="24"
                                            class="card-item-content-description"
                                        >
                                            <a-tooltip>
                                                <template #title>
                                                    {{
                                                        getDescription(
                                                            slotProps,
                                                        )
                                                    }}
                                                </template>
                                                {{ getDescription(slotProps) }}
                                            </a-tooltip>

                                        </a-col>
                                    </a-row> -->
                                </div>
                            </template>

                            <template #actions="item">
                                <j-permission-button
                                    :type="item.buttonType"
                                    :danger="item.key === 'delete'"
                                    :disabled="item.disabled"
                                    :popConfirm="item.popConfirm"
                                    :tooltip="{
                                        ...item.tooltip,
                                    }"
                                    @click="item.onClick"
                                    :hasPermission="
                                        'link/AccessConfig:' + item.key
                                    "
                                >
                                    <AIcon :type="item.icon" />
                                    <span>{{ item?.text }}</span>
                                </j-permission-button>
                            </template>
                        </CardBox>
                    </template>
                    <template #action="slotProps">
                        <a-space :size="16">
                            <j-permission-button
                                v-for="item in getActions(slotProps)"
                                :key="item.key"
                                type="link"
                                style="padding: 0"
                                :disabled="item.disabled"
                                :danger="item.key === 'delete'"
                                :popConfirm="item.popConfirm"
                                :tooltip="item.tooltip"
                                :hasPermission="'link/AccessConfig:' + item.key"
                                @click="item.onClick"
                            >
                                <template #icon>
                                    <AIcon :type="item.icon" />
                                </template>
                            </j-permission-button>
                        </a-space>
                    </template>
                    <template #provider="slotProps">
                        <j-ellipsis>
                            {{ getProviderText(slotProps.provider, 'name') || $t('AccessConfig.list.unknownProvider') }}
                        </j-ellipsis>
                    </template>
                    <template #protocol="slotProps">
                        <j-ellipsis>
                            {{ getProtocolName(slotProps) }}
                        </j-ellipsis>
                    </template>
                    <template #channelInfo="slotProps">
                        <j-ellipsis>{{ getConnectionInfo(slotProps) }}</j-ellipsis>
                    </template>
                    <template #description="slotProps">
                        <j-ellipsis>{{ getDescription(slotProps) || $t('AccessConfig.list.noDescription') }}</j-ellipsis>
                    </template>
                    <template #state="slotProps">
                        <a-badge
                            :text="slotProps.state.text"
                            :status="statusMap.get(slotProps.state.value)"
                        />
                    </template>
                </j-pro-table>
            </FullPage>
        </div>
        <Outline v-if="visibleOutline" :data="current" @closeDrawer="visibleOutline = false"></Outline>
    </j-page-container>
</template>
<script lang="ts" setup>
import { createReusableTemplate } from '@vueuse/core'

import {
    list,
    getProviders,
    remove,
    undeploy,
    deploy,
} from '../../../api/link/accessConfig';
import { onlyMessage } from '@jetlinks-web-core/utils/comm';
import { useMenuStore } from '@jetlinks-web-core/store';
import { accessConfigTypeFilter } from '@jetlinks-web-core/utils';
import { cloneDeep } from 'lodash-es';
import Outline from './Outline/index.vue'
import { device } from '../../../assets'
import { useI18n } from 'vue-i18n';
import { getI18nText } from '../../../utils/i18n';
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter';
import { NetworkTypeMapping } from './data';
import type { GatewayRecord, NamedResource } from './Outline/types';

defineOptions({ name: 'AccessConfigPage' })

const { t: $t } = useI18n();
const menuStory = useMenuStore();
const tableRef = ref<Record<string, any>>({});
const params = ref<Record<string, any>>({});
const visibleOutline = ref(false);
const current = ref()
// 仅供新增/编辑弹窗返回时刷新，列表的查询条件和页码仍由原表格持有。
defineExpose({ reload: () => tableRef.value?.reload() });
const providersList = ref<NamedResource[]>([]);

const statusMap = new Map();
statusMap.set('enabled', 'success');
statusMap.set('disabled', 'error');

const columns = [
    {
        title: $t('AccessConfig.index.764793-2'),
        dataIndex: 'name',
        key: 'name',
        search: {
            type: 'string',
        },
        // scopedSlots: true,
    },
    {
        title: $t('AccessConfig.index.764793-3'),
        dataIndex: 'provider',
        key: 'provider',
        scopedSlots: true,
        search: {
            type: 'select',
            options: async () => {
                const res: any = await getProviders();
                const providersOptions = accessConfigTypeFilter(
                    res.result || [],
                );
                return providersOptions.filter((i: any) => {
                    return i.id !== 'modbus-tcp' && i.id !== 'opc-ua';
                });
            },
        },
    },
    {
        title: $t('AccessConfig.index.764793-1'),
        dataIndex: 'protocol',
        key: 'protocol',
        scopedSlots: true,
    },
    {
        title: $t('AccessConfig.list.connectionInfo'),
        dataIndex: 'channelInfo',
        key: 'channelInfo',
        scopedSlots: true,
    },
    {
        title: $t('AccessConfig.index.764793-4'),
        dataIndex: 'state',
        key: 'state',
        width: 100,
        search: {
            type: 'select',
            options: [
                {
                    label: $t('AccessConfig.index.764793-5'),
                    value: 'disabled',
                },
                {
                    label: $t('AccessConfig.index.764793-6'),
                    value: 'enabled',
                },
            ],
        },
        scopedSlots: true,
    },
    {
        title: $t('AccessConfig.index.764793-7'),
        dataIndex: 'description',
        key: 'description',
        search: {
            type: 'string',
        },
        scopedSlots: true,
    },
    {
        title: $t('AccessConfig.index.764793-8'),
        key: 'action',
        fixed: 'right',
        width: 150,
        scopedSlots: true,
    },
];

const getActions = (data: Partial<Record<string, any>>): any[] => {
    if (!data) return [];
    const state = data.state.value;
    const stateText = state === 'enabled' ? $t('AccessConfig.index.764793-5') : $t('AccessConfig.index.764793-9');
    return [
        {
            key: 'update',
            text: $t('AccessConfig.index.764793-10'),
            tooltip: {
                title: $t('AccessConfig.index.764793-10'),
            },
            icon: 'EditOutlined',
            onClick: async () => {
                handleEdit(data.id);
            },
        },
        {
            key: 'action',
            text: stateText,
            tooltip: {
                title: stateText,
            },
            icon: state === 'enabled' ? 'StopOutlined' : 'CheckCircleOutlined',
            popConfirm: {
                title: $t('AccessConfig.index.764793-11', [stateText]),
                onConfirm: () => {
                    let response =
                        state === 'enabled'
                            ? undeploy(data.id)
                            : deploy(data.id);
                    response.then((res) => {
                        if (res.success) {
                            onlyMessage($t('AccessConfig.index.764793-12'), 'success');
                            tableRef.value?.reload();
                        }
                    });
                    return response;
                },
            },
        },
        {
            key: 'delete',
            text: $t('AccessConfig.index.764793-13'),
            disabled: state === 'enabled',
            tooltip: {
                title: state === 'enabled' ? $t('AccessConfig.index.764793-14') : $t('AccessConfig.index.764793-13'),
            },
            popConfirm: {
                title: $t('AccessConfig.index.764793-15'),
                onConfirm: () => {
                    const response: any = remove(data.id);
                    response.then((res: any) => {
                        if (res.status === 200) {
                            onlyMessage($t('AccessConfig.index.764793-12'), 'success');
                            tableRef.value.reload();
                        } else {
                            onlyMessage(res?.message, 'error');
                        }
                    });
                    return response
                },
            },
            icon: 'DeleteOutlined',
        },
    ];
};

const getProvidersList = async () => {
    const res = await getProviders();
    providersList.value = res.result || [];
};
getProvidersList();

const handleAdd = () => {
    menuStory.jumpPage(
        `link/AccessConfig/Detail`,
      {
        params: { id: ':id' },
        query: { view: false }
      },
    );
};
const handleEdit = (id: string) => {
    menuStory.jumpPage(`link/AccessConfig/Detail`, {
      params: { id },
      query: { view: false }
    });
};
const handleEye = (data: any) => {
    visibleOutline.value = true;
    current.value = data;
    // menuStory.jumpPage(`link/AccessConfig/Detail`, { id }, { view: true });
};

// 可选接入能力未加载时，已有网关仍可使用本地化的接入方式文案。
const getProviderText = (id: string | undefined, field: 'name' | 'description') => {
    if (!id) return '';
    const provider = providersList.value.find((item) => item.id === id);
    const text = getI18nText(provider, field).trim();
    if (text) return text;
    const key = `AccessConfig.provider.${id}.${field}`;
    const fallback = $t(key, {}, { missingWarn: false, fallbackWarn: false });
    return fallback === key ? '' : fallback;
};

// 内置协议与接入方式共用标识时，可用对应的接入方式名称补足缺失的协议详情。
const getProtocolName = (record: GatewayRecord) => {
    const name = getI18nText(record.protocolDetail, 'name').trim();
    const builtinName = record.protocol === record.provider ? getProviderText(record.provider, 'name') : '';
    return name || builtinName || record.protocol;
};

// 列表和卡片均优先展示网关自身的说明，未填写时沿用该接入方式的默认说明。
const getDescription = (record: GatewayRecord) =>
    getI18nText(record, 'description').trim() || getProviderText(record.provider, 'description');

// 连接信息缺失时区分无需网络组件和需要网络组件的接入方式。
const getConnectionInfo = (record: GatewayRecord) => {
    const channel = record.channelInfo;
    const addresses = channel?.addresses?.map((item) => item.address?.trim()).filter(Boolean).join(', ');
    const connection = [getI18nText(channel, 'name').trim(), addresses].filter(Boolean).join(' · ');
    if (connection) return connection;

    const needsNetwork = record.channel === 'network' || NetworkTypeMapping.has(record.provider);
    return $t(needsNetwork ? 'AccessConfig.list.noConnectionInfo' : 'AccessConfig.list.connectionNotRequired');
};

const getStatus = (slotProps: Record<string, any>) =>
    slotProps.channelInfo.addresses[0]?.health === -1 ? 'error' : 'processing';

/**
 * 搜索
 * @param params
 */
const handleSearch = (e: any) => {
    const newTerms = cloneDeep(e);
    if (newTerms.terms?.length) {
        newTerms.terms.forEach((a: any) => {
            a.terms = a.terms.map((b: any) => {
                if (b.column === 'provider') {
                    if (b.value === 'collector-gateway') {
                        b.termType = b.termType === 'eq' ? 'in' : 'nin';
                        b.value = ['opc-ua', 'modbus-tcp', 'collector-gateway'];
                    } else if (
                        Array.isArray(b.value) &&
                        b.value.includes('collector-gateway')
                    ) {
                        b.value = ['opc-ua', 'modbus-tcp', ...b.value];
                    }
                }
                return b;
            });
        });
    }
    params.value = newTerms;
};
const addressesTip = (data) => {
  let tip = "";
  data.forEach((item) => {
    tip = tip + " " + item.address;
  });
  return tip;
};

const [DefineEmptyCreate, EmptyCreateButton] = createReusableTemplate()
</script>
<style lang="less" scoped>
.table {
    max-height: 700px;
    overflow-y: auto;
    overflow-x: hidden;
}

.card-item-content {
    height: 120px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;

    .card-title {
        font-size: 18px;
        font-weight: 800;
        line-height: 22px;
    }

    .card-item-content-box {
        .card-item-content-text-title {
            font-style: normal;
            font-weight: 400;
            font-size: 12px;
            color: rgba(0, 0, 0, 0.75);
            opacity: 0.75;
        }
    }
    .card-item-content-description {
        // font-style: normal;
        font-size: 12px;
        // line-height: 20px;
        color: #666666;
        // overflow: hidden; //超出的文本隐藏
        // text-overflow: ellipsis; //溢出用省略号显示
        // white-space: nowrap; //溢出不换行
    }
}

.access-component-list-toolbar {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-items: center;
    gap: 16px;
}

.access-component-list-title {
    margin: 0;
    color: rgba(0, 0, 0, 0.85);
    font-size: var(--fs-18);
    font-weight: 600;
    line-height: 32px;
    white-space: nowrap;
}

.access-component-list-search {
    flex: 1 1 360px;
    min-width: 25rem;
    max-width: 40rem;
}
</style>

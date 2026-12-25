import { computed, onMounted, onScopeDispose, ref } from 'vue';
import { createReusableTemplate } from '@vueuse/core';
import { cloneDeep } from 'lodash-es';
import dayjs from 'dayjs';
import { useI18n } from 'vue-i18n';
import { onlyMessage } from '@jetlinks-web-core/utils';
import { useAuthStore } from '@jetlinks-web-core/store';
import type { ConditionFilterLegacySearchPayload, ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter';
import { query, queryProduct, remove } from '../../../api/firmware';
import {
    hasConditionLeafTerms,
    isFirmwareApiSuccess,
    type FirmwareApiEnvelope,
} from './firmwareShared';
import type { FirmwareProductOption, FormDataType } from './type';

export interface FirmwareRow {
    id: string;
    name?: string;
    version?: string;
    versionOrder?: number;
    productId?: string;
    productName?: string;
    signMethod?: string;
    sign?: string;
    url?: string;
    size?: number;
    createTime?: number | string;
    description?: string;
    properties?: FormDataType['properties'];
    i18nMessages?: FormDataType['i18nMessages'];
}

interface ProductFeatureItem {
    id?: string;
}

interface ProductRecord {
    id: string;
    name: string;
    features?: ProductFeatureItem[];
}

/** 管理固件升级列表查询、四态、行操作与弹窗会话，保持单一请求源与权限复核。 */
export function useFirmwareList() {
    const { t: $t } = useI18n();
    const authStore = useAuthStore();
    const [DefineEmptyCreate, EmptyCreateButton] = createReusableTemplate();

    const tableRef = ref<{ reload?: () => void }>();
    const params = ref<{ terms?: ConditionFilterTerm[] }>({});
    const productOptions = ref<FirmwareProductOption[]>([]);
    const visible = ref(false);
    const applicationVisible = ref(false);
    const current = ref<Partial<FormDataType> & { productName?: string }>({});
    const showTask = ref(false);
    const firmwareId = ref('');
    const productId = ref<string | undefined>();

    const loadedSuccessfully = ref(false);
    const loadError = ref(false);
    const deletingId = ref<string>();
    let disposed = false;

    const defaultParams = {
        sorts: [{ name: 'createTime', order: 'desc' }],
    };

    const columns = computed(() => [
        {
            title: $t('Firmware.index.858355-1'),
            key: 'name',
            dataIndex: 'name',
            scopedSlots: true,
            fixed: 'left' as const,
            width: 220,
            ellipsis: true,
            search: {
                type: 'string',
            },
        },
        {
            title: $t('Firmware.index.858355-2'),
            dataIndex: 'version',
            key: 'version',
            width: 140,
            ellipsis: true,
            search: {
                type: 'string',
            },
        },
        {
            title: $t('Firmware.index.858355-3'),
            dataIndex: 'productId',
            key: 'productId',
            ellipsis: true,
            width: 200,
            scopedSlots: true,
            search: {
                type: 'select',
                options: productOptions,
            },
        },
        {
            title: $t('Firmware.index.858355-4'),
            dataIndex: 'signMethod',
            key: 'signMethod',
            scopedSlots: true,
            ellipsis: true,
            search: {
                type: 'select',
                options: [
                    { label: 'MD5', value: 'md5' },
                    { label: 'SHA256', value: 'sha256' },
                ],
            },
            width: 130,
        },
        {
            title: $t('Firmware.index.858355-5'),
            key: 'createTime',
            dataIndex: 'createTime',
            search: {
                type: 'date',
            },
            width: 190,
            scopedSlots: true,
        },
        {
            title: $t('Firmware.index.858355-6'),
            dataIndex: 'description',
            scopedSlots: true,
            key: 'description',
            minWidth: 180,
            ellipsis: true,
            search: {
                type: 'string',
            },
        },
        {
            title: $t('Firmware.index.858355-7'),
            key: 'action',
            fixed: 'right' as const,
            width: 100,
            scopedSlots: true,
        },
    ]);

    const submittedTerms = computed(() => params.value?.terms);

    const loadPage = async (queryParams: Record<string, unknown>, context?: { signal?: AbortSignal }) => {
        if (!disposed && !context?.signal?.aborted) {
            loadError.value = false;
        }
        const response = (await query(queryParams, { signal: context?.signal })) as FirmwareApiEnvelope;
        if (!isFirmwareApiSuccess(response)) {
            throw new Error(response?.message || 'firmware-list-load-failed');
        }
        if (!disposed && !context?.signal?.aborted) {
            loadedSuccessfully.value = true;
            loadError.value = false;
        }
        return response;
    };

    const handleRequestError = () => {
        if (!disposed) {
            loadError.value = true;
        }
    };

    const handleRefresh = () => {
        loadError.value = false;
        tableRef.value?.reload?.();
    };

    const handleSearch = (payload: ConditionFilterLegacySearchPayload) => {
        loadError.value = false;
        params.value = {
            terms: hasConditionLeafTerms(payload?.terms) ? payload?.terms : undefined,
        };
    };

    const openCreate = () => {
        applicationVisible.value = true;
    };

    const handleOpenTasks = (row: FirmwareRow) => {
        showTask.value = true;
        firmwareId.value = row.id;
        productId.value = row.productId;
    };

    // 将解析前已填写和上传的数据传入手工表单，避免重复录入和上传。
    const handleManualAdd = (data: Partial<FormDataType>) => {
        applicationVisible.value = false;
        current.value = data;
        visible.value = true;
    };

    const handleEdit = (row: FirmwareRow) => {
        current.value = cloneDeep(row) as Partial<FormDataType> & { productName?: string };
        visible.value = true;
    };

    const saveChange = (saved: boolean) => {
        visible.value = false;
        current.value = {};
        if (saved) {
            tableRef.value?.reload?.();
        }
    };

    const applicationChange = (saved: boolean) => {
        applicationVisible.value = false;
        if (saved) {
            tableRef.value?.reload?.();
        }
    };

    const handleDelete = async (id: string) => {
        if (!id || deletingId.value) return;
        if (!authStore.hasPermission('device/Firmware:delete')) {
            onlyMessage($t('Firmware.common.noPermission'), 'error');
            return;
        }
        deletingId.value = id;
        try {
            const response = (await remove(id)) as FirmwareApiEnvelope;
            if (disposed) return;
            if (isFirmwareApiSuccess(response)) {
                onlyMessage($t('Firmware.index.858355-12'), 'success');
                tableRef.value?.reload?.();
            } else {
                onlyMessage(response?.message || $t('Save.index.912481-23'), 'error');
            }
        } catch (error) {
            if (!disposed) {
                const message = error instanceof Error ? error.message : '';
                onlyMessage(message || $t('Save.index.912481-23'), 'error');
            }
        } finally {
            if (!disposed) {
                deletingId.value = undefined;
            }
        }
    };

    const loadProducts = async () => {
        const parseProducts = (resp?: FirmwareApiEnvelope<ProductRecord[]>) => {
            if (!isFirmwareApiSuccess(resp) || !Array.isArray(resp?.result)) return undefined;
            return resp.result
                .filter((item) => Array.isArray(item?.features) && item.features.some((feature) => feature?.id === 'supportFirmware'))
                .map((item) => ({ label: item.name, value: item.id }));
        };
        try {
            const allResp = (await queryProduct({
                paging: false,
                sorts: [{ name: 'createTime', order: 'desc' }],
                terms: [{ column: 'state', termType: 'in', value: [0, 1] }],
            })) as FirmwareApiEnvelope<ProductRecord[]>;
            const parsed = parseProducts(allResp);
            if (!disposed && parsed) {
                productOptions.value = parsed;
                return;
            }
        } catch {
            // 兼容后端不支持 state in [0, 1] 时回退启用态产品查询。
        }
        try {
            const enabledResp = (await queryProduct({
                paging: false,
                sorts: [{ name: 'createTime', order: 'desc' }],
                terms: [{ column: 'state', value: 1 }],
            })) as FirmwareApiEnvelope<ProductRecord[]>;
            const parsed = parseProducts(enabledResp);
            if (!disposed && parsed) {
                productOptions.value = parsed;
            }
        } catch {
            if (!disposed) {
                productOptions.value = [];
            }
        }
    };

    const formatTime = (value?: number | string) => {
        if (!value) return '--';
        const parsed = dayjs(value);
        return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm:ss') : '--';
    };

    onMounted(() => {
        void loadProducts();
    });

    onScopeDispose(() => {
        disposed = true;
    });

    return {
        $t,
        DefineEmptyCreate,
        EmptyCreateButton,
        tableRef,
        params,
        defaultParams,
        submittedTerms,
        productOptions,
        visible,
        applicationVisible,
        current,
        showTask,
        firmwareId,
        productId,
        columns,
        loadedSuccessfully,
        loadError,
        deletingId,
        loadPage,
        handleRequestError,
        handleRefresh,
        handleSearch,
        openCreate,
        handleOpenTasks,
        handleManualAdd,
        handleEdit,
        saveChange,
        applicationChange,
        handleDelete,
        formatTime,
    };
}

import { computed, onScopeDispose, reactive, ref, toRaw, watch, type PropType } from 'vue';
import { Form, type FormInstance } from 'ant-design-vue';
import { cloneDeep } from 'lodash-es';
import type { I18nMessages } from '@jetlinks-web-core/components';
import { onlyMessage } from '@jetlinks-web-core/utils';
import { useAuthStore } from '@jetlinks-web-core/store';
import { useI18n } from 'vue-i18n';
import { useValidateInfosBlur } from '@device-manager-ui/hooks/useValidateInfosBlur';
import { save, update, validateVersion } from '../../../../api/firmware';
import { getI18nText } from '../../../../utils/i18n';
import { isFirmwareApiSuccess } from '../firmwareShared';
import type { FirmwareProductOption, FormDataType, Properties } from '../type';

export type FirmwareSaveInitialData = Partial<FormDataType> & { productName?: string };

export const FirmwareSaveProps = {
    data: {
        type: Object as PropType<FirmwareSaveInitialData>,
        default: () => ({}),
    },
    productOptions: {
        type: Array as PropType<FirmwareProductOption[]>,
        default: () => [],
    },
} as const;

interface FirmwareSaveFormState {
    id?: string;
    name: string;
    productId?: string;
    version: string;
    versionOrder?: number | string;
    signMethod?: string;
    sign: string;
    url: string;
    properties: Properties[];
    description: string;
    i18nMessages: I18nMessages;
    size?: number | string;
    [key: string]: unknown;
}

/** 固件手工保存表单：校验前上锁、复核写入权限、校验业务回执并隔离会话代次。 */
export function useFirmwareSave(
    props: Readonly<{ data: FirmwareSaveInitialData; productOptions: FirmwareProductOption[] }>,
    emit: (event: 'change', saved: boolean) => void,
) {
    const { t: $t } = useI18n();
    const authStore = useAuthStore();
    const formRef = ref<FormInstance>();
    const dynamicValidateForm = reactive<{ properties: Properties[] }>({
        properties: [],
    });

    const loading = ref(false);
    const uploading = ref(false);
    const extraValue = ref<{ length?: number; md5?: string; sha256?: string }>({});

    let propertyKeySeed = 0;
    let sessionGeneration = 0;
    let disposed = false;

    const id = computed(() => props.data?.id);
    const originalVersionOrder = computed(() => props.data?.versionOrder);

    const formData = ref<FirmwareSaveFormState>({
        name: '',
        productId: undefined,
        version: '',
        versionOrder: undefined,
        signMethod: undefined,
        sign: '',
        url: '',
        properties: [],
        description: '',
        i18nMessages: {},
        size: undefined,
    });

    const resolvedProductOptions = computed<FirmwareProductOption[]>(() => {
        const currentProductId = props.data?.productId;
        if (currentProductId && !props.productOptions.some((item) => item.value === currentProductId)) {
            return [
                ...props.productOptions,
                {
                    label: props.data?.productName || currentProductId,
                    value: currentProductId,
                },
            ];
        }
        return props.productOptions;
    });

    const nextPropertyKey = () => ++propertyKeySeed;

    const removeList = (item: Properties) => {
        if (loading.value) return;
        const index = dynamicValidateForm.properties.indexOf(item);
        if (index !== -1) {
            dynamicValidateForm.properties.splice(index, 1);
        }
    };

    const addList = () => {
        if (loading.value) return;
        dynamicValidateForm.properties.push({
            id: '',
            value: '',
            keyid: nextPropertyKey(),
        });
    };

    const validatorVersionOrder = async (_: Record<string, unknown>, value: unknown) => {
        if (value === undefined || value === null || value === '') {
            return Promise.resolve();
        }
        if (
            id.value &&
            formData.value.productId === props.data?.productId &&
            String(originalVersionOrder.value ?? '') === String(value)
        ) {
            return Promise.resolve();
        }
        const { productId } = formData.value;
        if (productId) {
            const res = (await validateVersion(productId, value as number | string)) as {
                status?: number;
                success?: boolean;
                result?: boolean;
            };
            if (isFirmwareApiSuccess(res)) {
                return res.result
                    ? Promise.reject($t('Save.index.978508-27'))
                    : Promise.resolve();
            }
        }
        return Promise.resolve();
    };

    const validatorProductExist = async (_: Record<string, unknown>, value: string) => {
        if (!value) {
            return Promise.resolve();
        }
        const matched = resolvedProductOptions.value.some((item) => item.value === value);
        return matched
            ? Promise.resolve()
            : Promise.reject($t('Save.index.978508-28'));
    };

    const validatorVersionValue = async (_rule: unknown, value: unknown) => {
        if (value === undefined || value === null || value === '') {
            return Promise.resolve();
        }
        const posReg = /^[1-9]\d*$/;
        return posReg.test(String(value))
            ? Promise.resolve()
            : Promise.reject($t('Save.index.978508-29'));
    };

    const rules = computed(() => ({
        name: [
            { required: true, message: $t('Application.index.385271-4') },
            { max: 64, message: $t('Save.index.978508-30') },
        ],
        productId: [
            { required: true, message: $t('Save.index.978508-7') },
            { validator: validatorProductExist, trigger: 'blur' },
        ],
        version: [
            { required: true, message: $t('Save.index.978508-9') },
            { max: 64, message: $t('Save.index.978508-30'), trigger: 'change' },
        ],
        versionOrder: [
            { required: true, message: $t('Save.index.978508-11') },
            { validator: validatorVersionOrder, trigger: 'blur' },
            { validator: validatorVersionValue, trigger: 'change' },
        ],
        size: [
            { required: true, message: $t('Save.index.978508-34') },
        ],
        signMethod: [{ required: true, message: $t('Save.index.978508-13') }],
        sign: [{ required: true, message: $t('Save.index.978508-16') }],
        url: [{ required: true, message: $t('Save.index.978508-31') }],
        description: [{ max: 200, message: $t('Save.index.978508-32') }],
    }));

    const { validate, validateInfos, rulesRef } = Form.useForm(formData, rules);
    useValidateInfosBlur({ validateInfos, validate, rulesRef });

    const filterOption = (input: string, option?: { label?: string }) =>
        String(option?.label || '').toLowerCase().includes(input.toLowerCase());

    const handleOk = async () => {
        if (loading.value || uploading.value) return;
        const requiredPermission = id.value ? 'device/Firmware:update' : 'device/Firmware:add';
        if (!authStore.hasPermission(requiredPermission)) {
            onlyMessage($t('Firmware.common.noPermission'), 'error');
            return;
        }
        const currentSession = sessionGeneration;
        loading.value = true;
        try {
            let nestedProperties: Properties[] = [];
            if (formRef.value) {
                const nestedResult = (await formRef.value.validate()) as { properties?: Properties[] } | undefined;
                if (disposed || currentSession !== sessionGeneration) return;
                nestedProperties = Array.isArray(nestedResult?.properties) ? nestedResult.properties : [];
            }
            const validated = (await validate()) as Record<string, unknown>;
            if (disposed || currentSession !== sessionGeneration) return;
            if (!authStore.hasPermission(requiredPermission)) {
                onlyMessage($t('Firmware.common.noPermission'), 'error');
                return;
            }
            const product = resolvedProductOptions.value.find(
                (item) => item.value === validated.productId,
            );
            const productName = product?.label || props.data?.productName || '';
            const snapshot = cloneDeep(toRaw(formData.value));
            const payload = {
                ...snapshot,
                properties: nestedProperties,
                productName,
            };
            const response = (id.value
                ? await update({ ...props.data, ...payload })
                : await save(payload)) as { status?: number; success?: boolean; message?: string };
            if (disposed || currentSession !== sessionGeneration) return;
            if (isFirmwareApiSuccess(response)) {
                onlyMessage($t('Save.index.978508-33'), 'success');
                emit('change', true);
            } else {
                onlyMessage(response?.message || $t('Save.index.912481-23'), 'error');
            }
        } catch (error) {
            if (!disposed && currentSession === sessionGeneration) {
                // Ant Form 校验失败对象含 errorFields，由表单行内提示，不重复弹出全局错误。
                const isFormError = Boolean(error && typeof error === 'object' && 'errorFields' in error);
                if (!isFormError) {
                    const message = error instanceof Error ? error.message : '';
                    onlyMessage(message || $t('Save.index.912481-23'), 'error');
                }
            }
        } finally {
            if (!disposed && currentSession === sessionGeneration) {
                loading.value = false;
            }
        }
    };

    const handleCancel = () => {
        if (loading.value) return;
        sessionGeneration += 1;
        emit('change', false);
    };

    const changeSignMethod = () => {
        if (loading.value) return;
        extraValue.value = {};
        formData.value.sign = '';
        formData.value.url = '';
        formData.value.size = undefined;
    };

    watch(
        () => props.data,
        (value) => {
            sessionGeneration += 1;
            loading.value = false;
            extraValue.value = {};
            const rawProperties = Array.isArray(value?.properties) ? value.properties : [];
            const properties: Properties[] = rawProperties.map((item) => ({
                id: item?.id ?? '',
                value: item?.value ?? '',
                keyid: nextPropertyKey(),
            }));
            // 展示值按当前请求语言初始化，翻译独立复制以保留其他语言并隔离取消操作。
            formData.value = {
                name: getI18nText(value, 'name'),
                productId: value?.productId,
                version: (value?.version as string | undefined) || '',
                versionOrder: value?.versionOrder,
                signMethod: value?.signMethod ? String(value.signMethod).toLowerCase() : undefined,
                sign: value?.sign || '',
                url: value?.url || '',
                size: value?.size,
                description: getI18nText(value, 'description'),
                i18nMessages: cloneDeep(value?.i18nMessages || {}),
                properties,
                ...(value?.id ? { id: value.id } : {}),
            };
            dynamicValidateForm.properties = properties;
        },
        { immediate: true },
    );

    watch(
        () => extraValue.value,
        (next) => {
            if (next && typeof next.length === 'number') {
                formData.value.size = next.length;
                void validate('sign').catch(() => undefined);
            } else if (next === undefined) {
                formData.value.size = undefined;
            }
        },
        { deep: true },
    );

    onScopeDispose(() => {
        disposed = true;
        sessionGeneration += 1;
    });

    return {
        $t,
        formRef,
        dynamicValidateForm,
        loading,
        uploading,
        formData,
        extraValue,
        resolvedProductOptions,
        validateInfos,
        removeList,
        addList,
        filterOption,
        handleOk,
        handleCancel,
        changeSignMethod,
    };
}

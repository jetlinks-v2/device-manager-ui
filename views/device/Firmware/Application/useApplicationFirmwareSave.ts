import { computed, onScopeDispose, reactive, ref } from 'vue';
import { Form } from 'ant-design-vue';
import type { SelectProps } from 'ant-design-vue';
import type { I18nMessages } from '@jetlinks-web-core/components';
import { onlyMessage } from '@jetlinks-web-core/utils';
import { useAuthStore } from '@jetlinks-web-core/store';
import { useI18n } from 'vue-i18n';
import { parseApplicationFirmware, saveApplicationFirmware } from '../../../../api/firmware';
import { isFirmwareApiSuccess } from '../firmwareShared';
import type { ApplicationFirmwareFile, ApplicationFirmwareParseResult, FormDataType } from '../type';

/** 应用固件解析与保存：校验前上锁、权限复核、校验业务回执并隔离解析会话。 */
export function useApplicationFirmwareSave(
    emit: {
        (event: 'change', saved: boolean): void;
        (event: 'fallback', data: Partial<FormDataType>): void;
    },
) {
    const { t: $t } = useI18n();
    const authStore = useAuthStore();

    const formData = reactive({
        name: '',
        productId: undefined as string | undefined,
        description: '',
        i18nMessages: {} as I18nMessages,
    });
    const file = ref<ApplicationFirmwareFile>();
    const preview = ref<ApplicationFirmwareParseResult>();
    const uploading = ref(false);
    const parsing = ref(false);
    const submitting = ref(false);
    let parseRequestId = 0;
    let disposed = false;

    const rules = computed(() => ({
        name: [
            { required: true, message: $t('Application.index.385271-4') },
            { max: 64, message: $t('Application.index.385271-19') },
        ],
        productId: [
            { required: true, message: $t('Application.index.385271-6') },
        ],
        description: [
            { max: 200, message: $t('Application.index.385271-20') },
        ],
    }));

    const { validate, validateInfos } = Form.useForm(formData, rules);

    const okDisabled = computed(
        () => uploading.value || parsing.value || !file.value || !preview.value,
    );

    const filterOption: SelectProps['filterOption'] = (input, option) =>
        String(option?.label || '').toLowerCase().includes(input.toLowerCase());

    const resetPreview = () => {
        parseRequestId += 1;
        preview.value = undefined;
        parsing.value = false;
    };

    const fallbackToManual = (requestId: number) => {
        if (!disposed && requestId === parseRequestId) {
            preview.value = undefined;
            emit('fallback', {
                ...formData,
                ...file.value,
                signMethod: file.value?.signMethod?.toLowerCase(),
            });
        }
    };

    const parseFirmware = async () => {
        if (!formData.productId || !file.value) return;
        const currentRequestId = ++parseRequestId;
        parsing.value = true;
        try {
            const response = (await parseApplicationFirmware({
                productId: formData.productId,
                url: file.value.url,
            })) as { status?: number; success?: boolean; result?: ApplicationFirmwareParseResult };
            if (!disposed && currentRequestId === parseRequestId) {
                const parsed = isFirmwareApiSuccess(response) ? response.result : undefined;
                if (parsed?.metadata.application) {
                    preview.value = parsed;
                } else {
                    fallbackToManual(currentRequestId);
                }
            }
        } catch {
            fallbackToManual(currentRequestId);
        } finally {
            if (!disposed && currentRequestId === parseRequestId) {
                parsing.value = false;
            }
        }
    };

    const handleProductChange = () => {
        if (submitting.value) return;
        resetPreview();
        void parseFirmware();
    };

    const handleFileChange = (value?: ApplicationFirmwareFile) => {
        if (submitting.value) return;
        file.value = value;
        resetPreview();
        void parseFirmware();
    };

    const handleOk = async () => {
        if (submitting.value || !file.value || !preview.value) return;
        if (!authStore.hasPermission('device/Firmware:add')) {
            onlyMessage($t('Firmware.common.noPermission'), 'error');
            return;
        }
        const currentRequestId = parseRequestId;
        submitting.value = true;
        try {
            const values = await validate().catch(() => undefined);
            if (disposed || currentRequestId !== parseRequestId || !values?.productId) return;
            if (!authStore.hasPermission('device/Firmware:add')) {
                onlyMessage($t('Firmware.common.noPermission'), 'error');
                return;
            }
            const response = (await saveApplicationFirmware({
                productId: values.productId,
                name: values.name,
                description: values.description || undefined,
                i18nMessages: formData.i18nMessages,
                url: file.value.url,
                sign: file.value.sign,
                signMethod: file.value.signMethod,
                size: file.value.size,
            })) as { status?: number; success?: boolean; message?: string };
            if (disposed || currentRequestId !== parseRequestId) return;
            if (isFirmwareApiSuccess(response)) {
                onlyMessage($t('Application.index.385271-21', { name: values.name }), 'success');
                emit('change', true);
            } else {
                onlyMessage(response?.message || $t('Save.index.912481-23'), 'error');
            }
        } catch (error) {
            if (!disposed && currentRequestId === parseRequestId) {
                const message = error instanceof Error ? error.message : '';
                onlyMessage(message || $t('Save.index.912481-23'), 'error');
            }
        } finally {
            if (!disposed) submitting.value = false;
        }
    };

    const handleCancel = () => {
        if (submitting.value) return;
        parseRequestId += 1;
        emit('change', false);
    };

    onScopeDispose(() => {
        disposed = true;
        parseRequestId += 1;
    });

    return {
        $t,
        formData,
        preview,
        uploading,
        parsing,
        submitting,
        validateInfos,
        okDisabled,
        filterOption,
        handleProductChange,
        handleFileChange,
        handleOk,
        handleCancel,
    };
}

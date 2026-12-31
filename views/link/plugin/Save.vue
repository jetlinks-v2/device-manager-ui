<template>
    <a-modal
        :maskClosable="false"
        :closable="!busy"
        :keyboard="!busy"
        :open="true"
        :confirmLoading="loading || uploading"
        :okText="modalOkText"
        :okButtonProps="{ disabled: !canSubmit }"
        :cancelButtonProps="{ disabled: busy }"
        width="min(650px, calc(100vw - 48px))"
        @ok="handleSave"
        @cancel="handleCancel"
    >
        <template #title>
            <div class="plugin-save__title">
                <span class="plugin-save__title-icon" aria-hidden="true">
                    <AIcon :type="pluginId ? 'EditOutlined' : 'PlusOutlined'" />
                </span>
                <span>{{ pluginId ? $t('plugin.Save.128565-0') : $t('plugin.Save.128565-1') }}</span>
            </div>
        </template>

        <div class="plugin-save__body">
            <a-alert
                v-if="detailError"
                class="plugin-save__alert"
                type="error"
                show-icon
                :message="detailError"
            >
                <template #action>
                    <a-button size="small" :loading="detailLoading" @click="loadDetail">
                        {{ $t('pluginRuntime.retry') }}
                    </a-button>
                </template>
            </a-alert>

            <a-spin :spinning="detailLoading">
                <a-form
                    ref="formRef"
                    layout="vertical"
                    :model="modelRef"
                    :disabled="formDisabled"
                >
                    <a-form-item v-if="showIdField" name="id" :rules="IdRules">
                        <template #label>
                            <span>
                                {{ $t('plugin.Save.128565-2') }}
                                <a-tooltip :title="$t('plugin.Save.128565-3')">
                                    <AIcon
                                        type="QuestionCircleOutlined"
                                        class="plugin-save__label-tip"
                                    />
                                </a-tooltip>
                            </span>
                        </template>
                        <a-input
                            :placeholder="$t('plugin.Save.128565-4')"
                            v-model:value="modelRef.id"
                            :disabled="!!pluginId || formDisabled"
                        />
                    </a-form-item>

                    <a-form-item :label="$t('plugin.Save.128565-5')" name="name" :rules="nameRules">
                        <I18nTextField
                            :placeholder="$t('plugin.Save.128565-6')"
                            v-model:value="modelRef.name"
                            v-model:i18nMessages="modelRef.i18nMessages"
                            field="name"
                            :label="$t('plugin.Save.128565-5')"
                            :i18n-max-length="64"
                            :disabled="formDisabled"
                        />
                    </a-form-item>

                    <a-form-item
                        v-if="pluginId || displayProviders.length > 1"
                        :label="$t('plugin.Save.providerLabel', '来源')"
                        name="provider"
                        :rules="providerRules"
                    >
                        <span v-if="pluginId" class="plugin-provider-value">
                            <AIcon
                                :type="pluginProviderFontIcon(currentProviderId())"
                                class="plugin-provider-inline-icon"
                            />
                            <span>{{ providerLabel(currentProviderId()) }}</span>
                        </span>
                        <p v-else-if="providerHint(currentProviderId())" class="plugin-provider-hint">
                            {{ providerHint(currentProviderId()) }}
                        </p>
                        <a-radio-group
                            v-if="!pluginId"
                            :value="currentProviderId()"
                            :disabled="busy || formDisabled"
                            @change="onProviderItemClick($event.target.value)"
                        >
                            <a-radio-button
                                v-for="provider in displayProviders"
                                :key="provider"
                                :value="provider"
                            >
                                <span class="plugin-provider-value">
                                    <AIcon
                                        :type="pluginProviderFontIcon(provider)"
                                        class="plugin-provider-inline-icon"
                                    />
                                    <span>{{ providerLabel(provider) }}</span>
                                </span>
                            </a-radio-button>
                        </a-radio-group>
                    </a-form-item>

                    <a-form-item
                        v-if="!isMarketplaceProvider"
                        :label="$t('plugin.Save.128565-7')"
                        name="version"
                        :rules="versionRule"
                    >
                        <UploadFile
                            v-model:modelValue="modelRef.version"
                            v-model:uploading="uploading"
                            :disabled="loading || formDisabled"
                            :fileName="modelRef.filename"
                            @change="uploadChange"
                        />
                    </a-form-item>

                    <a-form-item v-else class="marketplace-install-item">
                        <div
                            v-if="pluginId && hasMarketplacePackage"
                            class="marketplace-package-panel"
                        >
                            <div class="marketplace-package-panel__meta">
                                <div class="marketplace-package-panel__label">
                                    {{ $t('plugin.Save.marketplaceCurrentPackage', '当前插件包') }}
                                </div>
                                <div class="marketplace-package-panel__value">
                                    <span class="marketplace-package-panel__name">
                                        {{ marketplacePackageName }}
                                    </span>
                                    <span
                                        v-if="marketplacePackageVersion"
                                        class="marketplace-package-panel__version"
                                    >
                                        {{ marketplacePackageVersion }}
                                    </span>
                                </div>
                            </div>
                            <a-button
                                class="marketplace-open-btn"
                                :disabled="formDisabled || !canSave"
                                @click="openMarketplaceInstall"
                            >
                                {{ marketplaceOpenButtonText }}
                            </a-button>
                        </div>
                        <a-button
                            v-else-if="pluginId"
                            class="marketplace-open-btn"
                            :disabled="formDisabled || !canSave"
                            @click="openMarketplaceInstall"
                        >
                            {{ marketplaceOpenButtonText }}
                        </a-button>
                        <div v-else class="marketplace-package-panel marketplace-package-panel--hint">
                            <span class="marketplace-package-panel__hint">
                                {{ $t('plugin.Save.marketplaceCreateHint') }}
                            </span>
                        </div>
                    </a-form-item>

                    <div v-if="!isMarketplaceProvider && modelRef.version" class="file-detail">
                        <div class="file-detail__row">
                            <span class="file-detail__label">{{ $t('plugin.Save.128565-8') }}</span>
                            <span class="file-detail-item">{{ getPluginTypeLabel(modelRef.type) }}</span>
                        </div>
                        <div class="file-detail__row">
                            <span class="file-detail__label">{{ $t('plugin.Save.128565-9') }}</span>
                            <span class="file-detail-item file-detail-item--mono">{{ modelRef.version }}</span>
                        </div>
                    </div>

                    <a-form-item
                        :label="$t('plugin.Save.128565-10')"
                        name="description"
                        :rules="Max_Length_200"
                    >
                        <I18nTextField
                            v-model:value="modelRef.description"
                            v-model:i18nMessages="modelRef.i18nMessages"
                            field="description"
                            :label="$t('plugin.Save.128565-10')"
                            :placeholder="$t('plugin.Save.128565-11')"
                            showCount
                            :maxlength="200"
                            textarea
                            :disabled="formDisabled"
                        />
                    </a-form-item>
                </a-form>
            </a-spin>
        </div>
    </a-modal>
    <MarketplacePluginInstallModal
        v-model:visible="marketplaceInstallVisible"
        :install-payload="installPayload"
        :plugin-edit-mode="!!pluginId"
        :default-keyword="marketplacePackageId"
        @success="onMarketplaceInstallSuccess"
    />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type { Rule } from 'ant-design-vue/es/form'
import { I18nTextField, type I18nMessages } from '@jetlinks-web-core/components'
import { useAuthStore } from '@jetlinks-web-core/store'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { useTabSaveSuccessBack } from '@jetlinks-web-core/hooks'
import { useI18n } from 'vue-i18n'
import {
    ID_Rule,
    Max_Length_64,
    Max_Length_200,
    RequiredStringFn,
} from '../components/Form/rules'
import UploadFile from './UploadFile.vue'
import MarketplacePluginInstallModal from './components/MarketplacePluginInstallModal.vue'
import type { FileUploadResult } from '../plugin/typings'
import { add, detail, update, vailIdFn } from '../../../api/link/plugin'
import { usePluginPermission } from '../../../hooks/usePermission'
import { getPluginTypeLabel } from './util'
import { usePluginProviderTypes } from './usePluginProviderTypes'
import { pluginProviderFontIcon } from './pluginProviderAssets'

defineOptions({ name: 'PluginSave' })

const { t: $t } = useI18n()
const props = defineProps({
    data: {
        type: Object,
        default: () => ({}),
    },
})

const emit = defineEmits(['cancel', 'ok'])
const formRef = ref()
const loading = ref(false)
const uploading = ref(false)
const detailLoading = ref(false)
const detailError = ref('')
const detailReady = ref(true)
const marketplaceInstallVisible = ref(false)
const authStore = useAuthStore()
const permissionKey = usePluginPermission()

let disposed = false
let detailSession = 0

onBeforeUnmount(() => {
    disposed = true
    detailSession += 1
})

const { onBack } = useTabSaveSuccessBack()
const { supportedProviders, providerLabel, providerHint, coerceProvider } =
    usePluginProviderTypes()

const pluginId = computed(() => props.data?.id as string | undefined)
const busy = computed(() => loading.value || uploading.value)
const canSave = computed(() =>
    authStore.hasPermission(pluginId.value ? `${permissionKey}:update` : `${permissionKey}:add`),
)
const formDisabled = computed(() => detailLoading.value || !detailReady.value)
const canSubmit = computed(() => !busy.value && !formDisabled.value && canSave.value)

const modelRef = reactive<any>({
    id: props.data.id,
    name: props.data.name,
    description: props.data.description,
    i18nMessages: { ...(props.data.i18nMessages || {}) } as I18nMessages,
    type: props.data.type,
    provider: props.data.provider || 'jar',
    version: props.data.version,
    filename: props.data.filename,
    configuration: { ...(props.data.configuration || {}) },
})

function applyDetailRecord(record: Record<string, any>) {
    modelRef.id = record.id ?? modelRef.id
    modelRef.name = record.name ?? ''
    modelRef.description = record.description ?? ''
    modelRef.i18nMessages = { ...(record.i18nMessages || {}) } as I18nMessages
    modelRef.type = resolvePluginTypeId(record.type) ?? record.type
    modelRef.provider = record.provider || modelRef.provider || 'jar'
    modelRef.version = record.version
    modelRef.filename = record.filename
    modelRef.configuration = { ...(record.configuration || {}) }
}

async function loadDetail() {
    const id = pluginId.value
    if (!id) {
        detailReady.value = true
        detailError.value = ''
        return
    }
    const current = ++detailSession
    detailLoading.value = true
    detailError.value = ''
    detailReady.value = false
    try {
        const resp: any = await detail(id)
        if (disposed || current !== detailSession) return
        if (resp?.success && resp?.result) {
            applyDetailRecord(resp.result)
            detailReady.value = true
            return
        }
        detailError.value = resp?.message || $t('plugin.Save.detailLoadFailed')
    } catch (error: any) {
        if (disposed || current !== detailSession) return
        detailError.value = getResponseMessage(error, $t('plugin.Save.detailLoadFailed'))
    } finally {
        if (!disposed && current === detailSession) {
            detailLoading.value = false
        }
    }
}

onMounted(() => {
    if (pluginId.value) {
        void loadDetail()
    }
})

const vailId = async (_: any, value: string) => {
    if (!pluginId.value && value) {
        const resp = await vailIdFn(value)
        if (resp.success && resp.result && !resp.result.passed) {
            return Promise.reject($t('plugin.Save.128565-12'))
        }
    }
    return Promise.resolve()
}

const nameRules = [RequiredStringFn($t('plugin.Save.128565-5')), ...Max_Length_64]

const providerRules: Rule[] = [
    {
        required: true,
        message: $t('plugin.Save.providerRequired', '请选择来源'),
        trigger: 'change',
    },
]

const IdRules: Rule[] = [
    ...ID_Rule,
    {
        validator: vailId,
        trigger: 'blur',
    },
]

const versionRule: Rule[] = [
    {
        required: true,
        message: $t('plugin.Save.128565-13'),
        trigger: 'blur',
    },
]

function currentProviderId(): string | undefined {
    const provider = modelRef.provider
    return provider == null || provider === '' ? undefined : String(provider)
}

function resolvePluginTypeId(type: unknown): string | undefined {
    if (!type) {
        return undefined
    }
    if (typeof type === 'string') {
        return type
    }
    if (typeof type === 'object') {
        const value = (type as any).value ?? (type as any).id ?? (type as any).type
        return value == null || value === '' ? undefined : String(value)
    }
    return undefined
}

function getResponseMessage(error: any, fallback: string) {
    const response = error?.response?.data || error?.data || error
    return (
        response?.message ||
        response?.result?.message ||
        error?.message ||
        fallback
    )
}

function isFormValidationError(error: any) {
    return Array.isArray(error?.errorFields) || Array.isArray(error?.errors)
}

const isMarketplaceProvider = computed(
    () => currentProviderId()?.toLowerCase() === 'marketplace',
)

const showIdField = computed(() => !!pluginId.value || !isMarketplaceProvider.value)

const marketplacePackageId = computed(() => {
    if (!pluginId.value) return ''
    const pkgId = modelRef.configuration?.pkgId
    return typeof pkgId === 'string' ? pkgId.trim() : ''
})

const marketplacePackageName = computed(() => {
    if (!pluginId.value) return ''
    const pkgName = modelRef.configuration?.pkgName
    return typeof pkgName === 'string' ? pkgName.trim() : ''
})

const marketplacePackageVersion = computed(() => {
    if (!pluginId.value) return ''
    const pkgVersion = modelRef.configuration?.pkgVersion
    return typeof pkgVersion === 'string' ? pkgVersion.trim() : ''
})

const hasMarketplacePackage = computed(
    () => !!(marketplacePackageName.value || marketplacePackageVersion.value),
)

const marketplaceOpenButtonText = computed(() =>
    pluginId.value
        ? $t('plugin.Save.marketplaceUpgradeOpenBtn', '从能力市场升级')
        : $t('plugin.Save.marketplaceInstallOpenBtn', '从能力市场安装插件包'),
)

const modalOkText = computed(() =>
    !pluginId.value && isMarketplaceProvider.value
        ? marketplaceOpenButtonText.value
        : undefined,
)

const installPayload = computed(() => ({
    name: modelRef.name,
    description: modelRef.description,
    i18nMessages: modelRef.i18nMessages,
    ...(pluginId.value ? { id: pluginId.value } : {}),
    ...(modelRef.type ? { type: modelRef.type } : {}),
    provider: 'marketplace',
}))

/** 新建：仅展示当前 UI 支持且后端开放的 provider */
const displayProviders = computed(() => {
    let values = [...supportedProviders.value]
    const cur = currentProviderId()
    if (cur && !values.includes(cur as any)) {
        values = [...values, cur as any]
    }
    return values
})

function resetSourceState() {
    if (pluginId.value) return
    modelRef.version = undefined
    modelRef.filename = undefined
    modelRef.type = undefined
    const next = { ...(modelRef.configuration || {}) }
    delete next.location
    delete next.pkgId
    delete next.pkgName
    delete next.pkgVersion
    modelRef.configuration = next
}

function onProviderItemClick(provider: string) {
    if (pluginId.value || loading.value || uploading.value) return
    if (currentProviderId() === provider) return
    modelRef.provider = provider
    resetSourceState()
    formRef.value?.validateFields(['provider']).catch(() => {})
}

watch(
    supportedProviders,
    () => {
        if (pluginId.value || !supportedProviders.value.length) return
        const next = coerceProvider(currentProviderId())
        if (next !== currentProviderId()) {
            modelRef.provider = next
            resetSourceState()
        }
    },
    { immediate: true },
)

const uploadChange = (data: FileUploadResult) => {
    modelRef.type =
        resolvePluginTypeId(data?.type) ||
        resolvePluginTypeId((data as any)?.others?.type) ||
        modelRef.type
    modelRef.filename = data.filename
    modelRef.version = data.version
    modelRef.configuration = {
        ...(modelRef.configuration || {}),
        location: data.accessUrl,
    }
}

const openMarketplaceInstall = async () => {
    if (!canSubmit.value) return
    try {
        await formRef.value?.validateFields(['name'])
        if (!disposed) {
            marketplaceInstallVisible.value = true
        }
    } catch {
        /* 校验未通过 */
    }
}

const onMarketplaceInstallSuccess = () => {
    marketplaceInstallVisible.value = false
    if (!disposed) {
        emit('ok')
    }
}

const handleSave = async () => {
    if (!canSubmit.value) return

    if (isMarketplaceProvider.value && !pluginId.value) {
        await openMarketplaceInstall()
        return
    }

    // 校验前即上提交锁，防止异步 ID 校验期间连点穿透并发提交
    loading.value = true
    try {
        const data = await formRef.value?.validate()
        if (!data || disposed || !canSave.value) {
            return
        }
        const payload = {
            id: modelRef.id ? modelRef.id : null,
            name: data.name,
            description: data.description,
            i18nMessages: { ...(modelRef.i18nMessages || {}) },
            type: modelRef.type,
            provider: currentProviderId(),
            version: modelRef.version,
            filename: modelRef.filename,
            configuration: { ...(modelRef.configuration || {}) },
        }
        const resp = pluginId.value
            ? await update(payload)
            : await add(payload)
        if (disposed) {
            return
        }
        if (resp?.success) {
            onlyMessage($t('pluginRuntime.saved'))
            onBack(resp)
            emit('ok', payload)
            return
        }
        onlyMessage(
            resp?.message || $t('plugin.Save.128565-15'),
            'error',
        )
    } catch (error: any) {
        if (disposed || isFormValidationError(error)) {
            return
        }
        const message = getResponseMessage(
            error,
            $t('plugin.Save.128565-15'),
        )
        if (message) {
            onlyMessage(message, 'error')
        }
    } finally {
        if (!disposed) {
            loading.value = false
        }
    }
}

const handleCancel = () => {
    if (busy.value) return
    emit('cancel')
}
</script>

<style scoped lang="less">
.plugin-save__title {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
}

.plugin-save__title-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 2rem;
    height: 2rem;
    border-radius: var(--r-4);
    background: var(--primary-color-soft);
    color: var(--primary-color);
    font-size: var(--fs-15);
}

.plugin-save__body {
    max-height: calc(100vh - 13.5rem);
    overflow-y: auto;
    overscroll-behavior: contain;
    padding-right: var(--space-1);
}

.plugin-save__alert {
    margin-bottom: var(--space-4);
}

.plugin-save__label-tip {
    margin-left: var(--space-1);
    color: var(--text-color-muted);
}

.plugin-provider-hint {
    color: var(--text-color-muted);
    font-size: var(--fs-12);
    line-height: 1.5;
    margin: 0 0 var(--space-2);
}

.plugin-provider-value {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
}

.plugin-provider-inline-icon {
    font-size: var(--fs-16);
}

.marketplace-install-item :deep(.ant-form-item-control-input-content) {
    display: flex;
    align-items: flex-start;
    flex-direction: column;
    gap: var(--space-3);
}

.marketplace-package-panel {
    width: 100%;
    padding: var(--space-3) var(--space-4);
    border-radius: var(--r-5);
    border: 1px solid var(--line);
    background: var(--bg-subtle);
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--space-3);
}

.marketplace-package-panel--hint {
    justify-content: flex-start;
}

.marketplace-package-panel__meta {
    min-width: 0;
}

.marketplace-package-panel__label {
    margin-bottom: var(--space-1);
    color: var(--text-color-muted);
    font-size: var(--fs-12);
    line-height: 1.4;
}

.marketplace-package-panel__value {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
}

.marketplace-package-panel__name {
    color: var(--text-color);
    font-size: var(--fs-14);
    font-weight: 600;
    line-height: 1.4;
}

.marketplace-package-panel__version {
    display: inline-flex;
    align-items: center;
    padding: 0 var(--space-2);
    height: 1.375rem;
    border-radius: var(--r-pill);
    background: var(--info-bg);
    color: var(--color-link-hover);
    font-family: var(--font-mono);
    font-size: var(--fs-12);
    font-variant-numeric: tabular-nums;
}

.marketplace-package-panel__hint {
    color: var(--text-color-secondary);
    font-size: var(--fs-13);
    line-height: 1.5;
}

.marketplace-open-btn {
    margin-top: 0;
    display: inline-flex;
    align-items: center;
}

.file-detail {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin-bottom: var(--space-4);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--r-5);
    border: 1px solid var(--line);
    background: var(--bg-subtle);
}

.file-detail__row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--fs-13);
}

.file-detail__label {
    color: var(--text-color-muted);
}

.file-detail-item {
    color: var(--text-color);
}

.file-detail-item--mono {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}
</style>

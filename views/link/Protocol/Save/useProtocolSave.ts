import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import type { FormInstance, Rule } from 'ant-design-vue/es/form'
import { useI18n } from 'vue-i18n'
import { cloneDeep } from 'lodash-es'
import { useAuthStore } from '@jetlinks-web-core/store'
import { useTabSaveSuccessBack } from '@jetlinks-web-core/hooks'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { detail, save, update } from '../../../../api/link/protocol'
import { FormDataType } from '../type.d'
import { useProtocolTypeProviders } from '../useProtocolTypeProviders'
import { PROTOCOL_TYPE_ORDER } from '../protocolTypes'
import {
  isProtocolResponseSuccess,
  mergeProtocolConfiguration,
  normalizeProtocolType,
} from '../protocolPresentation'

interface UseProtocolSaveOptions {
  data: Readonly<Ref<Record<string, any> | undefined>>
  onDone: (saved: boolean) => void
}

function isAbortError(error: unknown, signal?: AbortSignal): boolean {
  const candidate = error as { name?: string; code?: string } | null
  return Boolean(
    signal?.aborted ||
    candidate?.name === 'AbortError' ||
    candidate?.name === 'CanceledError' ||
    candidate?.code === 'ERR_CANCELED',
  )
}

function createEmptyFormData(): FormDataType {
  return {
    type: 'jar',
    name: '',
    configuration: {
      location: '',
    },
    description: '',
    i18nMessages: {},
  }
}

function normalizeTypeForForm(rawType: unknown): FormDataType['type'] {
  if (Array.isArray(rawType)) {
    return rawType
      .map((item: any) => (typeof item === 'string' ? item : item?.value))
      .filter((item) => item != null)
  }
  return normalizeProtocolType(rawType) || 'jar'
}

export function useProtocolSave(options: UseProtocolSaveOptions) {
  const { t: $t } = useI18n()
  const authStore = useAuthStore()
  const { onBack } = useTabSaveSuccessBack()
  const { supportedTypes, typeLabel, coerceType, typeHint } = useProtocolTypeProviders()

  const formRef = ref<FormInstance>()
  const loading = ref(false)
  const fileLoading = ref(false)
  const detailLoading = ref(false)
  const detailError = ref(false)
  const detailReady = ref(true)
  const marketplaceInstallVisible = ref(false)
  const editingRecord = ref<Record<string, any>>({})
  const formData = ref<FormDataType>(createEmptyFormData())

  let sessionId = 0
  let detailSeq = 0
  let detailController: AbortController | undefined
  let disposed = false

  const protocolId = computed(() => {
    const id = editingRecord.value?.id
    return typeof id === 'string' && id.trim() ? id.trim() : undefined
  })

  const writePermission = computed(() => `link/Protocol:${protocolId.value ? 'update' : 'add'}`)
  const canWrite = computed(() => authStore.hasPermission(writePermission.value))
  const draftLocked = computed(() => detailLoading.value || detailError.value || !detailReady.value)

  const currentTypeId = computed(() => normalizeProtocolType(formData.value.type))
  const isMarketplaceType = computed(() => currentTypeId.value === 'marketplace')

  const marketplacePackageId = computed(() => {
    if (!protocolId.value) return ''
    const pkgId = formData.value.configuration?.pkgId
    return typeof pkgId === 'string' ? pkgId.trim() : ''
  })

  const marketplacePackageName = computed(() => {
    if (!protocolId.value) return ''
    const pkgName = formData.value.configuration?.pkgName
    return typeof pkgName === 'string' ? pkgName.trim() : ''
  })

  const marketplacePackageVersion = computed(() => {
    if (!protocolId.value) return ''
    const pkgVersion = formData.value.configuration?.pkgVersion
    return typeof pkgVersion === 'string' ? pkgVersion.trim() : ''
  })

  const hasMarketplacePackage = computed(
    () => Boolean(marketplacePackageName.value || marketplacePackageVersion.value),
  )

  const installPayload = computed(() => ({
    name: formData.value.name,
    description: formData.value.description,
    i18nMessages: formData.value.i18nMessages,
    ...(protocolId.value ? { id: protocolId.value } : {}),
  }))

  const locationRules = computed<Rule[]>(() => {
    if (isMarketplaceType.value) return []
    return [
      {
        required: true,
        message: $t('Save.index.903552-8'),
        trigger: 'blur' as const,
      },
    ]
  })

  /** 编辑态：固定三种 + 可能的历史未知类型 */
  const typeRowTypes = computed(() => {
    const cur = currentTypeId.value
    const base = [...PROTOCOL_TYPE_ORDER] as string[]
    if (cur && !base.includes(cur)) {
      base.push(cur)
    }
    return base
  })

  /** 新建：仅展示后端支持的类型 */
  const typePickTypes = computed(() => {
    let values = [...supportedTypes.value] as string[]
    const cur = currentTypeId.value
    if (cur && !values.includes(cur)) {
      values = [...values, cur]
    }
    return values
  })

  const displayTypes = computed(() =>
    protocolId.value ? typeRowTypes.value : typePickTypes.value,
  )

  function applyRecordToForm(raw?: Record<string, any>) {
    const nextRecord = cloneDeep(raw || {})
    editingRecord.value = nextRecord
    formData.value = {
      ...createEmptyFormData(),
      ...nextRecord,
      type: normalizeTypeForForm(nextRecord?.type),
      configuration: {
        location: '',
        ...(nextRecord?.configuration && typeof nextRecord.configuration === 'object'
          ? nextRecord.configuration
          : {}),
      },
      i18nMessages:
        nextRecord?.i18nMessages && typeof nextRecord.i18nMessages === 'object'
          ? nextRecord.i18nMessages
          : {},
    }
  }

  async function loadLatestDetail(id: string, expectedSession: number) {
    const seq = ++detailSeq
    detailController?.abort()
    detailController = new AbortController()
    const { signal } = detailController

    detailLoading.value = true
    detailError.value = false
    detailReady.value = false

    try {
      const res: any = await detail(id, { signal })
      if (disposed || seq !== detailSeq || expectedSession !== sessionId || signal.aborted) return
      if (isProtocolResponseSuccess(res) && res.result) {
        applyRecordToForm(res.result)
        detailReady.value = true
      } else {
        detailError.value = true
      }
    } catch (error) {
      if (disposed || seq !== detailSeq || expectedSession !== sessionId || isAbortError(error, signal)) {
        return
      }
      detailError.value = true
    } finally {
      if (!disposed && seq === detailSeq && expectedSession === sessionId && !signal.aborted) {
        detailLoading.value = false
      }
    }
  }

  function retryLoadDetail() {
    if (!protocolId.value) return
    void loadLatestDetail(protocolId.value, sessionId)
  }

  function initSession(raw?: Record<string, any>) {
    sessionId += 1
    const activeSession = sessionId
    detailController?.abort()
    loading.value = false
    fileLoading.value = false
    applyRecordToForm(raw)

    const id = protocolId.value
    if (id) {
      void loadLatestDetail(id, activeSession)
    } else {
      detailLoading.value = false
      detailError.value = false
      detailReady.value = true
      if (supportedTypes.value.length) {
        const next = coerceType(currentTypeId.value)
        if (next !== currentTypeId.value) {
          formData.value.type = next
          formData.value.configuration.location = ''
        }
      }
    }
  }

  function onTypeItemClick(typeId: string) {
    if (protocolId.value || loading.value) return
    if (currentTypeId.value === typeId) return
    // 切换类型卸载上传组件时立即释放提交锁，避免确认键永久禁用
    fileLoading.value = false
    formData.value.type = typeId
    formData.value.configuration = {
      ...formData.value.configuration,
      location: '',
    }
    formRef.value?.validateFields(['type']).catch(() => {})
  }

  const handleFileUploadChange = () => {
    formRef.value?.validateFields([['configuration', 'location']]).catch(() => {})
  }

  const openMarketplaceInstall = async () => {
    if (!canWrite.value || draftLocked.value || loading.value) return
    try {
      await formRef.value?.validateFields(['name'])
      marketplaceInstallVisible.value = true
    } catch {
      /* 表单校验未通过时保留当前错误提示 */
    }
  }

  const onMarketplaceInstallSuccess = () => {
    marketplaceInstallVisible.value = false
    options.onDone(true)
  }

  const onSubmit = async () => {
    if (loading.value || fileLoading.value || draftLocked.value) return
    // 校验前即上提交锁，防止连续点击并发穿透异步校验
    loading.value = true
    const submitSession = sessionId
    try {
      const validated: any = await formRef.value?.validate()
      if (disposed || submitSession !== sessionId) return
      if (!canWrite.value) {
        onlyMessage($t('Protocol.save.noPermission'), 'error')
        return
      }

      const type = currentTypeId.value || 'jar'
      const mergedConfig = mergeProtocolConfiguration(
        formData.value.configuration,
        validated?.configuration,
      )
      const payload = {
        name: validated?.name ?? formData.value.name,
        description: validated?.description ?? formData.value.description,
        i18nMessages: formData.value.i18nMessages,
        type,
        configuration: mergedConfig,
      }

      const response: any = !protocolId.value
        ? await save(payload)
        : await update(protocolId.value, {
            id: protocolId.value,
            ...payload,
          })

      if (disposed || submitSession !== sessionId) return

      if (isProtocolResponseSuccess(response)) {
        options.onDone(true)
        if (response.result?.id) {
          onBack(response)
        }
      } else {
        onlyMessage(response?.message || $t('Protocol.save.submitFailed'), 'error')
      }
    } catch (error: any) {
      if (disposed || submitSession !== sessionId) return
      if (!error?.errorFields) {
        onlyMessage(error?.message || $t('Protocol.save.submitFailed'), 'error')
      }
    } finally {
      if (!disposed && submitSession === sessionId) {
        loading.value = false
      }
    }
  }

  const handleOk = () => {
    if (isMarketplaceType.value && !protocolId.value) {
      void openMarketplaceInstall()
      return
    }
    void onSubmit()
  }

  const handleCancel = () => {
    sessionId += 1
    detailController?.abort()
    options.onDone(false)
  }

  watch(
    supportedTypes,
    () => {
      if (protocolId.value || !supportedTypes.value.length) return
      const next = coerceType(currentTypeId.value)
      if (next !== currentTypeId.value) {
        fileLoading.value = false
        formData.value.type = next
        formData.value.configuration = {
          ...formData.value.configuration,
          location: '',
        }
      }
    },
    { immediate: true },
  )

  watch(
    () => options.data.value,
    (value) => {
      initSession(value)
    },
    { immediate: true, deep: true },
  )

  onBeforeUnmount(() => {
    disposed = true
    sessionId += 1
    detailController?.abort()
  })

  return {
    formRef,
    loading,
    fileLoading,
    detailLoading,
    detailError,
    draftLocked,
    protocolId,
    writePermission,
    formData,
    currentTypeId,
    isMarketplaceType,
    displayTypes,
    locationRules,
    marketplaceInstallVisible,
    marketplacePackageId,
    marketplacePackageName,
    marketplacePackageVersion,
    hasMarketplacePackage,
    installPayload,
    typeLabel,
    typeHint,
    retryLoadDetail,
    onTypeItemClick,
    handleFileUploadChange,
    openMarketplaceInstall,
    onMarketplaceInstallSuccess,
    handleOk,
    handleCancel,
  }
}

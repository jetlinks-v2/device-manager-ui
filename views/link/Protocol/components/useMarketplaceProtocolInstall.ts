import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@jetlinks-web-core/store'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { listInstalledMarketplaceResources } from '../../../../api/link/protocol'
import {
  streamCapabilityInstall,
  streamCapabilityUpgrade,
  type CapabilityInstallRequestPayload,
  type ProgressStatePayload,
} from '../../../../utils/streamCapabilityInstall'

export type MarketplaceInstallSuccessPayload = {
  dataId?: string
  installedResource?: Record<string, unknown>
  upgraded: boolean
}

interface UseMarketplaceProtocolInstallOptions {
  visible: Readonly<Ref<boolean>>
  protocolType: Readonly<Ref<string>>
  installPayload: Readonly<Ref<Record<string, unknown>>>
  protocolEditMode: Readonly<Ref<boolean>>
  onVisibleChange: (v: boolean) => void
  onSuccess: (payload?: MarketplaceInstallSuccessPayload) => void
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

function unwrapInstalledList(res: any): any[] {
  if (Array.isArray(res)) return res
  if (res?.success === false) return []
  const r = res?.result ?? res?.data
  return Array.isArray(r) ? r : []
}

function extractInstalledResource(state?: ProgressStatePayload): Record<string, unknown> | undefined {
  if (!state) return undefined
  for (const candidate of [state.data, state.extra]) {
    if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
      return candidate as Record<string, unknown>
    }
  }
  return undefined
}

function extractInstalledDataId(state?: ProgressStatePayload): string | undefined {
  const installedResource = extractInstalledResource(state)
  const raw =
    installedResource?.dataId ??
    installedResource?.id ??
    ((installedResource?.data as Record<string, unknown> | undefined)?.dataId as string | undefined) ??
    ((installedResource?.result as Record<string, unknown> | undefined)?.dataId as string | undefined)
  return raw != null && raw !== '' ? String(raw) : undefined
}

function buildSuccessPayload(
  state: ProgressStatePayload | undefined,
  upgraded: boolean,
): MarketplaceInstallSuccessPayload {
  return {
    dataId: extractInstalledDataId(state),
    installedResource: extractInstalledResource(state),
    upgraded,
  }
}

export function useMarketplaceProtocolInstall(options: UseMarketplaceProtocolInstallOptions) {
  const { t } = useI18n()
  const authStore = useAuthStore()

  const step = ref<'pick' | 'progress'>('pick')
  const selectedId = ref<string | undefined>(undefined)
  const selectedVersion = ref<string | undefined>(undefined)
  const installing = ref(false)
  const checkingInstalled = ref(false)
  const installSucceededOnce = ref(false)
  const lastSuccessPayload = ref<MarketplaceInstallSuccessPayload>()
  const logLines = ref<string[]>([])
  const progressPercent = ref(0)
  const progressStatus = ref<'active' | 'success' | 'exception' | 'normal'>('active')
  const installedResources = ref<any[]>([])
  const installChoiceVisible = ref(false)

  let installedCheckSeq = 0
  let installedCheckController: AbortController | undefined
  let installController: AbortController | undefined
  let disposed = false

  const writePermission = computed(
    () => `link/Protocol:${options.protocolEditMode.value ? 'update' : 'add'}`,
  )
  const canWrite = computed(() => authStore.hasPermission(writePermission.value))

  const title = computed(() => t('Save.index.marketplaceInstallTitle'))
  const tip = computed(() => t('Save.index.marketplaceInstallTip'))
  const typeLabel = computed(() => t('Save.index.marketplaceInstallTypeLabel'))
  const cancelText = computed(() => t('Save.index.903552-11'))
  const installText = computed(() =>
    options.protocolEditMode.value
      ? t('Save.index.marketplaceInstallConfirm')
      : t('Save.index.marketplaceInstallBtn'),
  )
  const confirmText = computed(() => t('Save.index.marketplaceInstallConfirm'))
  const retryPickText = computed(() => t('Save.index.marketplaceInstallRetryPick'))
  const choiceTitle = computed(() => t('Save.index.marketplaceInstallChoiceTitle'))
  const choiceMessage = computed(() => t('Save.index.marketplaceInstallChoiceMsg'))
  const choiceCancel = computed(() => t('Save.index.marketplaceInstallChoiceCancel'))
  const choiceInstall = computed(() => t('Save.index.marketplaceInstallChoiceInstall'))
  const choiceUpgrade = computed(() => t('Save.index.marketplaceInstallChoiceUpgrade'))

  const pickerLabels = computed(() => ({
    all: t('Save.index.marketplacePickerAll'),
    tags: t('Save.index.marketplacePickerTags'),
    searchPlaceholder: t('Save.index.marketplacePickerSearch'),
    empty: t('Save.index.marketplacePickerEmpty'),
    noResourceTypes: t('Save.index.marketplacePickerNoTypes'),
    version: t('Save.index.marketplaceInstallVersion'),
    versionPlaceholder: t('Save.index.marketplaceInstallVersionPh'),
    viewReleaseNotes: t('Save.index.marketplaceViewReleaseNotes'),
    releaseNotesTitle: t('Save.index.marketplaceReleaseNotesTitle'),
    viewDocument: t('Save.index.marketplaceViewDocument'),
    resourceDocumentTitle: t('Save.index.marketplaceResourceDocumentTitle'),
    versionSummary: t('Save.index.marketplaceVersionSummary'),
  }))

  const canInstall = computed(
    () =>
      Boolean(
        selectedId.value &&
          selectedVersion.value &&
          !installing.value &&
          !checkingInstalled.value &&
          canWrite.value,
      ),
  )

  const canCloseByCancel = computed(
    () => !installing.value && !(installSucceededOnce.value && progressStatus.value === 'success'),
  )

  const hasInstalledResources = computed(() => installedResources.value.length > 0)

  function abortActiveInstall() {
    installController?.abort()
    installController = undefined
  }

  function abortInstalledCheck() {
    installedCheckSeq += 1
    installedCheckController?.abort()
    installedCheckController = undefined
    checkingInstalled.value = false
  }

  watch(
    () => options.visible.value,
    (v) => {
      if (v) {
        abortActiveInstall()
        abortInstalledCheck()
        step.value = 'pick'
        selectedId.value = undefined
        selectedVersion.value = undefined
        installedResources.value = []
        installChoiceVisible.value = false
        installSucceededOnce.value = false
        lastSuccessPayload.value = undefined
        logLines.value = []
        progressPercent.value = 0
        progressStatus.value = 'active'
      } else {
        abortActiveInstall()
        abortInstalledCheck()
      }
    },
  )

  watch(selectedId, async (capId) => {
    abortInstalledCheck()
    installedResources.value = []
    if (!capId) return

    const seq = ++installedCheckSeq
    const controller = new AbortController()
    installedCheckController = controller
    checkingInstalled.value = true

    try {
      const res: any = await listInstalledMarketplaceResources(
        options.protocolType.value,
        capId,
        [],
        { signal: controller.signal },
      )
      if (disposed || seq !== installedCheckSeq || controller.signal.aborted) return
      installedResources.value = unwrapInstalledList(res)
    } catch (error) {
      if (disposed || seq !== installedCheckSeq || isAbortError(error, controller.signal)) return
      installedResources.value = []
    } finally {
      if (!disposed && seq === installedCheckSeq) {
        checkingInstalled.value = false
      }
    }
  })

  function onClickInstallOrPrompt() {
    if (!canInstall.value) return
    if (options.protocolEditMode.value) {
      void runInstallStream(hasInstalledResources.value)
      return
    }
    if (hasInstalledResources.value) {
      installChoiceVisible.value = true
      return
    }
    void runInstallStream(false)
  }

  async function runInstallStream(useUpgrade: boolean) {
    if (installing.value || !selectedId.value || !selectedVersion.value || !canWrite.value) return
    installChoiceVisible.value = false
    abortActiveInstall()
    const controller = new AbortController()
    installController = controller

    installing.value = true
    step.value = 'progress'
    logLines.value = []
    progressPercent.value = 0
    progressStatus.value = 'active'
    lastSuccessPayload.value = undefined

    let finished = false
    const stream = useUpgrade ? streamCapabilityUpgrade : streamCapabilityInstall
    try {
      const request: CapabilityInstallRequestPayload = {
        configuration: { ...(options.installPayload.value || {}) },
      }
      await stream(
        selectedId.value,
        selectedVersion.value,
        request,
        (state: ProgressStatePayload) => {
          if (disposed || controller.signal.aborted) return
          const st = String(state.type || '').toLowerCase() as ProgressStatePayload['type']
          if (state.message) logLines.value.push(state.message)
          if (st === 'progress') {
            progressPercent.value = Math.min(95, progressPercent.value + 5)
          }
          if (st === 'success' && !finished) {
            finished = true
            progressPercent.value = 100
            progressStatus.value = 'success'
            installSucceededOnce.value = true
            lastSuccessPayload.value = buildSuccessPayload(state, useUpgrade)
            onlyMessage(t('Save.index.marketplaceInstallOk'), 'success')
          }
          if (st === 'error') {
            progressStatus.value = 'exception'
            onlyMessage(state.message || t('Protocol.marketplace.installFailed'), 'error')
          }
        },
        controller.signal,
      )
      if (!disposed && !controller.signal.aborted && !finished && progressStatus.value === 'active') {
        progressPercent.value = 100
        progressStatus.value = 'success'
        installSucceededOnce.value = true
        lastSuccessPayload.value = buildSuccessPayload(undefined, useUpgrade)
        onlyMessage(t('Save.index.marketplaceInstallOk'), 'success')
      }
    } catch (e: any) {
      if (disposed || isAbortError(e, controller.signal)) return
      progressStatus.value = 'exception'
      logLines.value.push(String(e?.message || e))
      onlyMessage(e?.message || t('Protocol.marketplace.installFailed'), 'error')
    } finally {
      if (installController === controller) {
        installController = undefined
      }
      if (!disposed) {
        installing.value = false
      }
    }
  }

  function backToPick() {
    step.value = 'pick'
    progressPercent.value = 0
    progressStatus.value = 'active'
  }

  function handleSuccessConfirm() {
    const payload = lastSuccessPayload.value
    installSucceededOnce.value = false
    lastSuccessPayload.value = undefined
    options.onVisibleChange(false)
    options.onSuccess(payload)
  }

  function handleClose() {
    abortActiveInstall()
    abortInstalledCheck()
    installChoiceVisible.value = false
    installSucceededOnce.value = false
    lastSuccessPayload.value = undefined
    options.onVisibleChange(false)
  }

  onBeforeUnmount(() => {
    disposed = true
    abortActiveInstall()
    abortInstalledCheck()
  })

  return {
    step,
    selectedId,
    selectedVersion,
    installing,
    checkingInstalled,
    installSucceededOnce,
    logLines,
    progressPercent,
    progressStatus,
    installChoiceVisible,
    writePermission,
    title,
    tip,
    typeLabel,
    cancelText,
    installText,
    confirmText,
    retryPickText,
    choiceTitle,
    choiceMessage,
    choiceCancel,
    choiceInstall,
    choiceUpgrade,
    pickerLabels,
    canInstall,
    canCloseByCancel,
    onClickInstallOrPrompt,
    runInstallStream,
    backToPick,
    handleSuccessConfirm,
    handleClose,
  }
}

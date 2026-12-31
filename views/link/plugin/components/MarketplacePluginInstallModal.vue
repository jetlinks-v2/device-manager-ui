<template>
  <a-modal
    :open="visible"
    :title="title"
    width="min(960px, calc(100vw - 48px))"
    :mask-closable="false"
    :closable="canCloseByCancel"
    :keyboard="canCloseByCancel"
    :footer="null"
    destroy-on-close
    @cancel="handleClose"
  >
    <div class="mp-install">
      <div v-if="step === 'pick'" class="mp-install__pick">
        <a-alert type="info" show-icon class="mp-install__tip">
          <template #message>{{ tip }}</template>
        </a-alert>
        <div class="mp-install__picker-wrap">
          <MarketplaceResourcePicker
            v-model="selectedId"
            v-model:version="selectedVersion"
            :default-keyword="defaultKeyword"
            panel-height="100%"
            enable-version-select
            :type-options="[{ label: typeLabel, value: capabilityType }]"
            :show-type-tabs="false"
            :default-type="capabilityType"
            selection-mode="single"
            :labels="pickerLabels"
          />
        </div>
        <div class="mp-install__actions">
          <a-button @click="handleClose">{{ cancelText }}</a-button>
          <a-button
            type="primary"
            :disabled="!canInstall"
            :loading="installing || checkingInstalled"
            @click="onClickInstallOrPrompt"
          >
            {{ installText }}
          </a-button>
        </div>
      </div>
      <div v-else class="mp-install__progress">
        <a-progress :percent="progressPercent" :status="progressStatus" />
        <div class="mp-install__log-wrap">
          <div class="mp-install__log">
            <div v-for="(line, i) in logLines" :key="i" class="mp-install__log-line">{{ line }}</div>
          </div>
        </div>
        <div class="mp-install__actions">
          <template v-if="installSucceededOnce && progressStatus === 'success' && !installing">
            <a-button type="primary" @click="handleSuccessConfirm">{{ confirmText }}</a-button>
          </template>
          <template v-else-if="progressStatus === 'exception'">
            <a-button @click="handleClose">{{ cancelText }}</a-button>
            <a-button type="primary" @click="backToPick">{{ retryPickText }}</a-button>
          </template>
          <template v-else>
            <a-button :disabled="installing" @click="handleClose">{{ cancelText }}</a-button>
          </template>
        </div>
      </div>
    </div>
  </a-modal>

  <a-modal
    v-model:open="installChoiceVisible"
    :title="choiceTitle"
    :mask-closable="false"
    :footer="null"
    width="min(480px, calc(100vw - 48px))"
    @cancel="installChoiceVisible = false"
  >
    <p class="mp-install__choice-msg">{{ choiceMessage }}</p>
    <div class="mp-install__choice-actions">
      <a-button @click="installChoiceVisible = false">{{ choiceCancel }}</a-button>
      <a-button :loading="installing" @click="runInstallStream(false)">{{ choiceInstall }}</a-button>
      <a-button type="primary" :loading="installing" @click="runInstallStream(true)">{{ choiceUpgrade }}</a-button>
    </div>
  </a-modal>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { MarketplaceResourcePicker } from '@jetlinks-web-core/components/MarketplaceResourcePicker'
import { listInstalledMarketplaceResources } from '../../../../api/link/plugin'
import {
  streamCapabilityInstall,
  streamCapabilityUpgrade,
  type CapabilityInstallRequestPayload,
  type ProgressStatePayload,
} from '../../../../utils/streamCapabilityInstall'

type MarketplaceInstallSuccessPayload = {
  dataId?: string
  installedResource?: Record<string, unknown>
  upgraded: boolean
}

const props = withDefaults(
  defineProps<{
    visible: boolean
    /** 能力市场资源类型，插件固定为 plugin */
    capabilityType?: string
    /** 透传安装/升级请求 body（如 name、description；编辑插件时含 id） */
    installPayload?: Record<string, unknown>
    /** 打开时预填到能力搜索框中的关键字（编辑插件时可传 pkgId） */
    defaultKeyword?: string
    /**
     * 从插件编辑页打开：主按钮文案为「确认」而非「安装」，且不出现「升级」字样；
     * 已安装资源时直接走升级流，不再弹出安装/升级二选一。
     */
    pluginEditMode?: boolean
  }>(),
  {
    capabilityType: 'plugin',
    installPayload: () => ({}),
    defaultKeyword: '',
    pluginEditMode: false,
  },
)

const emit = defineEmits<{
  (e: 'update:visible', v: boolean): void
  (e: 'success', payload?: MarketplaceInstallSuccessPayload): void
}>()

const { t } = useI18n()

const title = computed(() => t('plugin.Save.marketplaceInstallTitle'))
const tip = computed(() => t('plugin.Save.marketplaceInstallTip'))
const typeLabel = computed(() => t('plugin.Save.marketplaceInstallTypeLabel'))
const cancelText = computed(() => t('plugin.Save.marketplaceInstallChoiceCancel'))
const installText = computed(() =>
  props.pluginEditMode
    ? t('plugin.Save.marketplaceInstallConfirm')
    : t('plugin.Save.marketplaceInstallBtn'),
)
const confirmText = computed(() => t('plugin.Save.marketplaceInstallConfirm'))
const retryPickText = computed(() => t('plugin.Save.marketplaceInstallRetryPick'))
const choiceTitle = computed(() => t('plugin.Save.marketplaceInstallChoiceTitle'))
const choiceMessage = computed(() => t('plugin.Save.marketplaceInstallChoiceMsg'))
const choiceCancel = computed(() => t('plugin.Save.marketplaceInstallChoiceCancel'))
const choiceInstall = computed(() => t('plugin.Save.marketplaceInstallChoiceInstall'))
const choiceUpgrade = computed(() => t('plugin.Save.marketplaceInstallChoiceUpgrade'))

const pickerLabels = computed(() => ({
  all: t('plugin.Save.marketplacePickerAll'),
  tags: t('plugin.Save.marketplacePickerTags'),
  searchPlaceholder: t('plugin.Save.marketplacePickerSearch'),
  empty: t('plugin.Save.marketplacePickerEmpty'),
  noResourceTypes: t('plugin.Save.marketplacePickerNoTypes'),
  version: t('plugin.Save.marketplaceInstallVersion'),
  versionPlaceholder: t('plugin.Save.marketplaceInstallVersionPh'),
  viewReleaseNotes: t('plugin.Save.marketplaceViewReleaseNotes'),
  releaseNotesTitle: t('plugin.Save.marketplaceReleaseNotesTitle'),
  viewDocument: t('plugin.Save.marketplaceViewDocument'),
  resourceDocumentTitle: t('plugin.Save.marketplaceResourceDocumentTitle'),
  versionSummary: t('plugin.Save.marketplaceVersionSummary'),
}))

const step = ref<'pick' | 'progress'>('pick')
const selectedId = ref<string | undefined>(undefined)
const selectedVersion = ref<string | undefined>(undefined)
const installing = ref(false)
const checkingInstalled = ref(false)
/** 本次弹窗内是否已完成安装/升级，确认后再将结果回传给调用方 */
const installSucceededOnce = ref(false)
const lastSuccessPayload = ref<MarketplaceInstallSuccessPayload>()
const logLines = ref<string[]>([])
const progressPercent = ref(0)
const progressStatus = ref<'active' | 'success' | 'exception' | 'normal'>('active')

/** MarketplaceClientController#listInstalled 返回的已安装资源 */
const installedResources = ref<any[]>([])
const installChoiceVisible = ref(false)

let disposed = false
let installedCheckSeq = 0
let installAbort: AbortController | undefined

function abortActiveInstall() {
  installAbort?.abort()
  installAbort = undefined
}

onBeforeUnmount(() => {
  disposed = true
  installedCheckSeq += 1
  abortActiveInstall()
})

const canInstall = computed(
  () => Boolean(selectedId.value && selectedVersion.value && !installing.value && !checkingInstalled.value),
)
const canCloseByCancel = computed(
  () => !installing.value && !(installSucceededOnce.value && progressStatus.value === 'success'),
)

const hasInstalledResources = computed(() => installedResources.value.length > 0)

function unwrapInstalledList(res: any): any[] {
  if (Array.isArray(res)) return res
  if (res?.success === false) return []
  const r = res?.result ?? res?.data
  return Array.isArray(r) ? r : []
}

function extractInstalledResource(state?: ProgressStatePayload): Record<string, unknown> | undefined {
  if (!state) return undefined
  const candidates = [state.data, state.extra]
  for (const candidate of candidates) {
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

watch(
  () => props.visible,
  (v) => {
    if (v) {
      abortActiveInstall()
      installedCheckSeq += 1
      step.value = 'pick'
      selectedId.value = undefined
      selectedVersion.value = undefined
      installedResources.value = []
      checkingInstalled.value = false
      installChoiceVisible.value = false
      installSucceededOnce.value = false
      lastSuccessPayload.value = undefined
      logLines.value = []
      progressPercent.value = 0
      progressStatus.value = 'active'
    } else {
      installedCheckSeq += 1
      abortActiveInstall()
    }
  },
)

watch(selectedId, async (capId) => {
  const seq = ++installedCheckSeq
  installedResources.value = []
  if (!capId) {
    checkingInstalled.value = false
    return
  }
  checkingInstalled.value = true
  try {
    const res: any = await listInstalledMarketplaceResources(props.capabilityType, capId, [])
    if (disposed || seq !== installedCheckSeq) return
    installedResources.value = unwrapInstalledList(res)
  } catch {
    if (disposed || seq !== installedCheckSeq) return
    installedResources.value = []
  } finally {
    if (!disposed && seq === installedCheckSeq) {
      checkingInstalled.value = false
    }
  }
})

function onClickInstallOrPrompt() {
  if (!canInstall.value) return
  if (props.pluginEditMode) {
    runInstallStream(hasInstalledResources.value)
    return
  }
  if (hasInstalledResources.value) {
    installChoiceVisible.value = true
    return
  }
  runInstallStream(false)
}

function runInstallStream(useUpgrade: boolean) {
  installChoiceVisible.value = false
  void startInstall(useUpgrade)
}

async function startInstall(useUpgrade: boolean) {
  if (!selectedId.value || !selectedVersion.value || installing.value) return
  abortActiveInstall()
  const controller = new AbortController()
  installAbort = controller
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
      configuration: { ...(props.installPayload || {}) },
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
          onlyMessage(t('plugin.Save.marketplaceInstallOk'), 'success')
        }
        if (st === 'error') {
          progressStatus.value = 'exception'
          onlyMessage(state.message || t('plugin.Save.marketplaceInstallFailed'), 'error')
        }
      },
      controller.signal,
    )
    if (disposed || controller.signal.aborted) return
    if (!finished && progressStatus.value === 'active') {
      progressPercent.value = 100
      progressStatus.value = 'success'
      installSucceededOnce.value = true
      lastSuccessPayload.value = buildSuccessPayload(undefined, useUpgrade)
      onlyMessage(t('plugin.Save.marketplaceInstallOk'), 'success')
    }
  } catch (e: any) {
    if (disposed || controller.signal.aborted) return
    progressStatus.value = 'exception'
    const message = e?.message || t('plugin.Save.marketplaceInstallFailed')
    logLines.value.push(String(message))
    onlyMessage(message, 'error')
  } finally {
    if (installAbort === controller) {
      installAbort = undefined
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
  emit('update:visible', false)
  emit('success', payload)
}

function handleClose() {
  if (!canCloseByCancel.value) return
  abortActiveInstall()
  installSucceededOnce.value = false
  lastSuccessPayload.value = undefined
  emit('update:visible', false)
}
</script>

<style scoped lang="less">
.mp-install__pick {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.mp-install__tip {
  margin-bottom: 0;
}

.mp-install__picker-wrap {
  height: 32.5rem;
  max-height: min(32.5rem, calc(100vh - 12.5rem));
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--r-5);
  padding: var(--space-2);
  background: var(--bg-subtle);
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.mp-install__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.mp-install__log-wrap {
  max-height: 22.5rem;
  margin-top: var(--space-3);
  overflow: auto;
  overscroll-behavior: contain;
}

.mp-install__log {
  font-family: var(--font-mono);
  font-size: var(--fs-12);
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
}

.mp-install__log-line {
  padding: 2px 0;
  border-bottom: 1px dashed var(--line);
}

.mp-install__choice-msg {
  margin: 0 0 var(--space-2);
  color: var(--text-color-secondary);
  line-height: 1.6;
}

.mp-install__choice-actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-4);
}
</style>

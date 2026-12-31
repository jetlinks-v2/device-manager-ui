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
            :type-options="[{ label: typeLabel, value: protocolType }]"
            :show-type-tabs="false"
            :default-type="protocolType"
            selection-mode="single"
            :labels="pickerLabels"
          />
        </div>
        <div class="mp-install__actions">
          <a-button @click="handleClose">{{ cancelText }}</a-button>
          <j-permission-button
            type="primary"
            :disabled="!canInstall"
            :loading="installing || checkingInstalled"
            :has-permission="writePermission"
            @click="onClickInstallOrPrompt"
          >
            {{ installText }}
          </j-permission-button>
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
      <j-permission-button
        :loading="installing"
        :has-permission="writePermission"
        @click="runInstallStream(false)"
      >
        {{ choiceInstall }}
      </j-permission-button>
      <j-permission-button
        type="primary"
        :loading="installing"
        :has-permission="writePermission"
        @click="runInstallStream(true)"
      >
        {{ choiceUpgrade }}
      </j-permission-button>
    </div>
  </a-modal>
</template>

<script setup lang="ts">
import { toRef } from 'vue'
import { MarketplaceResourcePicker } from '@jetlinks-web-core/components/MarketplaceResourcePicker'
import {
  useMarketplaceProtocolInstall,
  type MarketplaceInstallSuccessPayload,
} from './useMarketplaceProtocolInstall'

defineOptions({ name: 'MarketplaceProtocolInstallModal' })

const props = withDefaults(
  defineProps<{
    visible: boolean
    /** 能力市场资源类型，协议固定为 protocol */
    protocolType?: string
    /** 透传安装/升级请求 body（如 name、description；编辑协议时含 id） */
    installPayload?: Record<string, unknown>
    /** 打开时预填到能力搜索框中的关键字（编辑协议时可传 pkgId） */
    defaultKeyword?: string
    /**
     * 从协议编辑页打开：主按钮文案为「确认」而非「安装」，且不出现「升级」字样；
     * 已安装资源时直接走升级流，不再弹出安装/升级二选一。
     */
    protocolEditMode?: boolean
  }>(),
  {
    protocolType: 'protocol',
    installPayload: () => ({}),
    defaultKeyword: '',
    protocolEditMode: false,
  },
)

const emit = defineEmits<{
  (e: 'update:visible', v: boolean): void
  (e: 'success', payload?: MarketplaceInstallSuccessPayload): void
}>()

const {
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
} = useMarketplaceProtocolInstall({
  visible: toRef(props, 'visible'),
  protocolType: toRef(props, 'protocolType'),
  installPayload: toRef(props, 'installPayload'),
  protocolEditMode: toRef(props, 'protocolEditMode'),
  onVisibleChange: (v) => emit('update:visible', v),
  onSuccess: (payload) => emit('success', payload),
})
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
  max-height: min(32.5rem, calc(100vh - 13rem));
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--r-3);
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
  padding: var(--space-3);
  border-radius: var(--r-3);
  border: 1px solid var(--line);
  background: var(--bg-subtle);
  overflow: auto;
  overscroll-behavior: contain;
}

.mp-install__log {
  font-family: var(--font-mono);
  font-size: var(--fs-12);
  line-height: 1.5;
  color: var(--text-color-secondary);
  white-space: pre-wrap;
  word-break: break-all;
}

.mp-install__log-line {
  padding: var(--space-1) 0;
  border-bottom: 1px dashed var(--line);

  &:last-child {
    border-bottom: 0;
  }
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

<template>
  <span class="device-alarm-notify" :class="{ 'device-alarm-notify--form': layout === 'form' }">
    <span v-if="layout !== 'form'" class="notification-heading">
      <a-tooltip :title="$t(model.notification.enabled ? 'DeviceAlarm.notification.turnOff' : 'DeviceAlarm.notification.turnOn')" :trigger="['hover', 'focus']">
        <a-button type="text" size="small" class="notification-toggle" :class="{ 'is-off': !model.notification.enabled }"
          :disabled="disabled" :aria-pressed="model.notification.enabled" :aria-label="$t(model.notification.enabled ? 'DeviceAlarm.notification.turnOff' : 'DeviceAlarm.notification.turnOn')"
          @click="notification.toggleEnabled">
          <span class="notification-bell" aria-hidden="true"><AIcon :type="model.notification.enabled ? 'BellFilled' : 'BellOutlined'" /></span>
        </a-button>
      </a-tooltip>
      <span>{{ $t('DeviceAlarm.notification.short') }}</span>
      <DeviceAlarmNotificationHelp :model="model" />
    </span>
    <span class="device-alarm-notify__sentence">
      <template v-if="view.visible">
        <div class="notification-blocks" :class="{ 'notification-blocks--compact': compact }">
          <div class="notification-blocks__items">
            <section v-for="(block, index) in view.items" :key="block.key" :ref="element => view.setElement(block.key, element)"
              class="notification-block" :aria-label="$t('DeviceAlarm.notification.channelBlock', { index: index + 1 })">
              <div class="notification-block__heading">
                <div class="notification-block__title">
                  <template v-if="compact">
                    <img v-if="block.method?.key === 'wechat' || block.method?.key === 'dingtalk'" class="notification-block__icon" :src="block.method.key === 'wechat' ? WeixinCorp : DingTalk" alt="" />
                    <AIcon v-else :type="block.method?.icon || 'SendOutlined'" />
                    <a-select :value="block.channelId" :options="block.channelOptions" size="small" :bordered="false"
                      :dropdown-match-select-width="false"
                      class="notification-block__channel" :aria-label="$t('DeviceAlarm.editor.notificationChannel')"
                      :placeholder="$t('DeviceAlarm.notification.channelShort')" :loading="loading" :disabled="blocked"
                      @update:value="view.selectChannel(block.key, $event)">
                      <template #option="{ label }"><span class="notification-block__channel-option">{{ label }}</span></template>
                    </a-select>
                  </template>
                  <label v-else :for="`iot-alarm-channel-${block.key}`">{{ $t('DeviceAlarm.editor.notificationChannel') }}</label>
                  <DeviceAlarmTemplateStatus v-if="block.channelId && block.templates" :templates="block.templates"
                    :include-relieve="Boolean(model.autoRelieve && model.notification.includeRelieve)" @open="$emit('request-methods')" />
                </div>
                <div class="notification-block__actions">
                  <template v-if="canConfigure && block.channelId && block.channelId !== 'inside-mail'">
                    <a-button type="text" size="small" class="notification-block__template-action" :disabled="disabled" @click="configureTemplate('alarm-device', block.channelId)">{{ $t('DeviceAlarm.notification.configureTemplate') }}</a-button>
                    <a-button v-if="model.autoRelieve && model.notification.includeRelieve && model.notification.relieveTopicProvider !== 'alarm-device'" type="text" size="small" class="notification-block__template-action" :disabled="disabled"
                      @click="configureTemplate('alarm-device-relieve', block.channelId)">{{ $t('DeviceAlarm.notification.configureRelieveTemplate') }}</a-button>
                  </template>
                  <a-tooltip v-if="block.channelId || view.items.length > 1" :title="$t('DeviceAlarm.notification.removeChannelBlock', { index: index + 1 })">
                    <a-button
                      type="text"
                      size="small"
                      :disabled="blocked"
                      :aria-label="$t('DeviceAlarm.notification.removeChannelBlock', { index: index + 1 })"
                      @click="view.remove(block.key)"
                    >
                      <AIcon :type="compact ? 'CloseOutlined' : 'DeleteOutlined'" />
                    </a-button>
                  </a-tooltip>
                </div>
              </div>
              <a-select v-if="!compact" :id="`iot-alarm-channel-${block.key}`" :value="block.channelId" :options="block.channelOptions" size="large"
                :placeholder="$t('DeviceAlarm.notification.channelShort')" :loading="loading" :disabled="blocked"
                @update:value="view.selectChannel(block.key, $event)" />
              <a-alert v-if="block.unavailable" type="warning" show-icon :message="$t('DeviceAlarm.notification.unavailableChannel')" />
              <span v-else-if="block.fixed" class="notification-block__hint">{{ $t('DeviceAlarm.notification.fixedRecipientHint') }}</span>
              <div v-else-if="block.channelId" class="notification-block__recipients">
                <span class="notification-block__label">{{ $t(compact ? 'DeviceAlarm.notification.sendTo' : 'DeviceAlarm.notification.user') }}</span>
                <div class="notification-block__targets">
                  <span class="notification-targets" :class="{ 'notification-targets--form': layout === 'form', 'notification-targets--compact': compact, 'notification-targets--single': block.kinds.length === 1 }">
                    <a-radio-group v-if="block.kinds.length > 1" :value="block.kind" size="small" :disabled="blocked"
                      :aria-label="$t('DeviceAlarm.notification.targetKind')" @update:value="view.setKind(block.key, $event)">
                      <a-radio-button v-for="kind in block.kinds" :key="kind" :value="kind">{{ $t(`DeviceAlarm.notification.workTarget.${kind}`) }}</a-radio-button>
                    </a-radio-group>
                    <DeviceAlarmRecipients v-if="block.kind === 'people'" :value="block.ids" :key="block.channelId" :scope-key="`${view.scopeKey}:${block.channelId}`" :compact="compact"
                      :disabled="blocked" :open="view.recipientKey === block.key" @update:open="view.setRecipientOpen(block.key, $event)" @update:value="view.setTargets(block.key, 'people', $event)" />
                    <template v-else>
                      <a-alert v-if="block.directory?.failed" type="error" show-icon :message="$t('DeviceAlarm.notification.targetsFailed')">
                        <template #action><a-button type="link" size="small" :disabled="blocked" @click="view.retry(block.kind)">{{ $t('PropertyRules.retry') }}</a-button></template>
                      </a-alert>
                      <a-select :value="block.ids" :options="block.options" mode="multiple" show-search size="middle"
                        option-filter-prop="label" :max-tag-count="compact ? 0 : 2" :loading="block.directory?.loading"
                        :max-tag-placeholder="compact ? () => $t('DeviceAlarm.notification.selectedCount', { count: block.ids.length }) : undefined"
                        :disabled="blocked || block.directory?.loading || block.directory?.failed"
                        :placeholder="$t(`DeviceAlarm.notification.workTargetSearch.${block.kind}`)" :aria-label="$t(`DeviceAlarm.notification.workTargetSearch.${block.kind}`)"
                        @update:value="view.setTargets(block.key, block.kind, $event)" />
                    </template>
                  </span>
                  <DeviceAlarmNotificationGroups v-if="compact" summary-only :notification="model.notification" :methods="methods"
                    :channel-id="block.channelId" :scope-key="view.scopeKey" :disabled="blocked" @remove="view.removeRecipient" />
                </div>
              </div>
            </section>
          </div>
          <div class="notification-blocks__footer">
            <a-button :type="compact ? 'text' : 'dashed'" :block="!compact" :disabled="blocked" @click="view.add"><AIcon type="PlusOutlined" />{{ $t('DeviceAlarm.notification.addChannel') }}</a-button>
            <span class="notification-relieve">
              <a-tooltip :title="layout === 'form' ? undefined : $t(model.autoRelieve ? 'DeviceAlarm.notification.includeRelieveHint' : 'DeviceAlarm.notification.requireRelieve')" :trigger="['hover', 'focus']" placement="topLeft">
                <a-checkbox class="notification-include-relieve" :checked="Boolean(model.autoRelieve && model.notification.includeRelieve)" :disabled="disabled || !model.autoRelieve" @update:checked="notification.setIncludeRelieve">{{ $t('DeviceAlarm.notification.includeRelieve') }}</a-checkbox>
              </a-tooltip>
              <span v-if="layout === 'form'" class="notification-relieve__hint">{{ $t(model.autoRelieve ? 'DeviceAlarm.notification.includeRelieveHint' : 'DeviceAlarm.notification.requireRelieve') }}</span>
            </span>
          </div>
        </div>
        <a-alert v-if="failed" type="error" show-icon :message="$t('PropertyRules.resourcesFailed')">
          <template #action><a-button size="small" type="link" @click="$emit('retry-methods')">{{ $t('PropertyRules.retry') }}</a-button></template>
        </a-alert>
        <a-alert v-else-if="!loading && !methods.length" type="info" show-icon :message="$t('DeviceAlarm.notification.noTypes')" />
      </template>
    </span>
    <DeviceAlarmMessageTemplateConfig v-if="model.notification.enabled && notification.showLegacyMessageTemplate" :model="model" :disabled="disabled" />
  </span>
</template>

<script setup lang="ts">
// 告警弹窗和属性卡共用同一通知草稿。父级持有 model 与方法列表，保存仍由外层显式触发。
// 行内模式有独立开关，表单以空渠道表达关闭。选择器上报开合，预览按渠道定位并复用模板授权。
import { computed, reactive, watch, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import DeviceAlarmMessageTemplateConfig from './DeviceAlarmMessageTemplateConfig.vue'
import DeviceAlarmNotificationHelp from './editor/DeviceAlarmNotificationHelp.vue'
import { DingTalk, WeixinCorp } from '@jetlinks-web-core/assets/notice'
import DeviceAlarmRecipients from './DeviceAlarmRecipients.vue'
import DeviceAlarmNotificationGroups from './DeviceAlarmNotificationGroups.vue'
import DeviceAlarmTemplateStatus from './DeviceAlarmTemplateStatus.vue'
import { useAlarmNotificationBlocks } from '../hooks/useAlarmNotificationBlocks'
import { useNotificationConfigNavigation } from '@jetlinks-web-core/hooks/useNotificationConfigNavigation'
import { useAlarmNotification } from '../hooks/useAlarmNotification'
import type { DeviceAlarmFormModel, DeviceAlarmNotifyMethod } from '../types'

const props = defineProps({
  model: { type: Object as PropType<DeviceAlarmFormModel>, required: true },
  methods: { type: Array as PropType<DeviceAlarmNotifyMethod[]>, default: () => [] },
  loading: { type: Boolean, default: false },
  failed: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  reveal: { type: Boolean, default: undefined },
  revealChannel: { type: String, default: undefined },
  layout: { type: String as PropType<'inline' | 'form'>, default: 'inline' },
})
const emit = defineEmits<{ (e: 'request-methods'): void; (e: 'retry-methods'): void; (e: 'open-change', value: boolean): void; (e: 'update:selected-channel', value: string | undefined): void }>()
const { t: $t } = useI18n()
const notification = reactive(useAlarmNotification(props, () => emit('request-methods'), value => emit('open-change', value), true))
const compact = computed(() => props.layout === 'inline')
const blocked = computed(() => props.disabled || props.loading || props.failed)
const view = reactive(useAlarmNotificationBlocks(props, open => emit('open-change', open)))
const { available: canConfigure, open: openConfiguration } = useNotificationConfigNavigation(() => emit('retry-methods'))
watch(() => notification.selectedChannelId, id => { if (props.layout !== 'form') emit('update:selected-channel', id) })
function configureTemplate(topic: 'alarm-device' | 'alarm-device-relieve', id?: string) {
  const method = props.methods.find(method => method.id === id)
  const fixed = method?.fixedReceiver
  const templateId = topic === 'alarm-device-relieve' ? fixed?.relieveTemplateId : fixed?.templateId
  openConfiguration(topic, method?.providerId ?? (id?.startsWith('@channels:') ? undefined : id), templateId ? { templateId } : {})
}
</script>

<style scoped lang="less" src="./DeviceAlarmNotificationConfig.less"></style>
<style scoped>
.notification-blocks, .notification-blocks__items { display: grid; gap: var(--space-4); min-width: 0; }
.notification-block { display: grid; gap: var(--space-3); min-width: 0; padding: var(--space-4); border: 1px solid var(--line); border-radius: var(--r-4); background: var(--bg); }
.notification-block__heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); min-height: 24px; color: var(--ink-1); font-weight: 600; }
.notification-block__title { display: flex; align-items: center; gap: var(--space-1); min-width: 0; }
.notification-block__label, .notification-block__hint { color: var(--ink-3); font-size: var(--fs-12); overflow-wrap: anywhere; }
.notification-block__actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--space-1); margin-inline-start: auto; }
.notification-block__template-action:not(:disabled) { color: var(--ink-3); }
.notification-block__template-action:not(:disabled):hover, .notification-block__template-action:focus-visible { color: var(--accent); }
.notification-blocks:not(.notification-blocks--compact) .notification-block :deep(.notification-chip) { width: 100%; }
.notification-block__recipients, .notification-block__targets { display: grid; gap: var(--space-3); min-width: 0; }
.notification-blocks__footer { display: grid; gap: var(--space-4); min-width: 0; }
.notification-blocks--compact { gap: var(--space-2); width: 100%; font-size: var(--fs-14); }
.notification-blocks--compact .notification-blocks__items { gap: var(--space-3); }
.notification-blocks--compact .notification-block { gap: var(--space-2); border: 0; border-radius: 0; padding: 0; background: transparent; }
.notification-blocks--compact .notification-block + .notification-block { padding-top: var(--space-2); border-top: 1px solid var(--line); }
.notification-blocks--compact .notification-block__heading { flex-wrap: nowrap; font-weight: 500; }
.notification-blocks--compact .notification-block__title { flex: 1; gap: var(--space-1); }
.notification-block__icon { width: 16px; height: 16px; object-fit: contain; flex: none; }
.notification-block__channel { flex: 0 1 auto; min-width: calc(var(--space-4) * 6); max-width: 100%; }
.notification-block__channel :deep(.ant-select-selector) { padding-inline: 0; }
.notification-block__channel-option { display: block; width: min(calc(var(--space-4, 16px) * 20), calc(100vw - var(--space-4, 16px) * 4)); white-space: normal; overflow-wrap: anywhere; }
.notification-blocks--compact .notification-block__recipients { grid-template-columns: auto minmax(0, 1fr); gap: var(--space-3); }
.notification-blocks--compact .notification-block__label { padding-top: var(--space-1); font-size: inherit; }
.notification-blocks--compact .notification-block__targets { justify-items: start; gap: var(--space-1); }
.notification-blocks--compact .notification-block__hint { padding-inline-start: calc(var(--space-4) + var(--space-1)); line-height: 1.5; }
.notification-blocks--compact .notification-blocks__footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); }
.notification-blocks--compact .notification-blocks__footer > :deep(.ant-btn) { padding-inline: 0; color: var(--jet-theme-primary); }
@media (max-width: 540px) {
  .notification-blocks--compact .notification-block__heading { flex-wrap: wrap; }
  .notification-blocks--compact .notification-block__title { flex-basis: 100%; }
  .notification-blocks--compact .notification-block__recipients { grid-template-columns: minmax(0, 1fr); gap: var(--space-1); }
}
.notification-targets { display: inline-flex; flex-wrap: wrap; align-items: center; gap: var(--space-1); min-width: 0; max-width: 100%; }
.notification-targets :deep(.ant-select) { width: calc(var(--space-4) * 12); max-width: 100%; }
.notification-targets :deep(.ant-radio-group) { display: inline-flex; flex-wrap: wrap; }
.notification-targets--form { display: grid; gap: var(--space-3); width: 100%; }
.notification-targets--form :deep(.ant-select), .notification-targets--form :deep(.notification-chip) { width: 100%; }
.notification-targets--compact { display: grid; grid-template-columns: max-content minmax(0, 1fr); align-items: stretch; gap: var(--space-2); width: min(100%, calc(var(--space-4) * 24)); }
.notification-targets--compact.notification-targets--single { grid-template-columns: minmax(0, 1fr); }
.notification-targets--compact :deep(.ant-radio-group) { flex: none; align-items: center; border: 1px solid var(--line); background: var(--bg-sunken); border-radius: var(--r-1); }
.notification-targets--compact :deep(.ant-radio-button-wrapper) { height: calc(var(--rule-control-height, 32px) - 2px); line-height: calc(var(--rule-control-height, 32px) - 2px); border: 0; background: transparent; padding-inline: var(--space-2); border-radius: var(--r-1); }
.notification-targets--compact :deep(.ant-radio-button-wrapper::before) { display: none; }
.notification-targets--compact :deep(.ant-radio-button-wrapper-checked:not(.ant-radio-button-wrapper-disabled)) { background: var(--jet-theme-primary-soft); color: var(--jet-theme-primary); }
.notification-targets--compact :deep(.ant-radio-group) { grid-row: 1; }
.notification-targets--compact :deep(.ant-select) { grid-row: 1; width: 100%; min-width: 0; }
.notification-targets--compact :deep(.notification-chip) { grid-row: 1; width: 100%; min-width: 0; max-width: 100%; height: auto; min-height: var(--rule-control-height, 32px); padding-inline: var(--space-2); border: 1px solid var(--line); border-radius: var(--r-1); background: var(--bg); text-align: start; }
.notification-targets--compact :deep(.notification-chip__arrow) { margin-inline-start: auto; }
.notification-targets--compact :deep(.ant-alert) { grid-column: 1 / -1; grid-row: 2; }
@media (max-width: 540px) {
  .notification-targets--compact { grid-template-columns: minmax(0, 1fr); }
  .notification-targets--compact :deep(.ant-select), .notification-targets--compact :deep(.notification-chip) { grid-row: auto; }
  .notification-targets--compact :deep(.ant-alert) { grid-row: auto; }
}
</style>

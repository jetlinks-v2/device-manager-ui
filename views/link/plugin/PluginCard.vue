<template>
  <div class="plugin-card">
    <CardSummary
      class="plugin-card__surface"
      :data="summary"
      :background-opacity="100"
      :interactive="false"
    >
      <template #title>
        <span class="plugin-card__title" :title="`${summary.title}\nID: ${data.id}`">
          <span class="plugin-card__type-icon" aria-hidden="true">
            <AIcon :type="getPluginTypeIcon(data.type)" />
          </span>
          <span class="plugin-card__name">{{ summary.title }}</span>
        </span>
      </template>

      <template #subtitle>
        <span class="plugin-card__subtitle" :title="summary.subtitle">
          {{ summary.subtitle }}
        </span>
      </template>

      <template v-if="loading || packageName || packageDescription" #meta>
        <div class="plugin-card__runtime">
          <a-skeleton-input
            v-if="loading"
            class="plugin-card__summary-loading"
            active
            size="small"
          />
          <template v-else-if="packageName || packageDescription">
            <span
              v-if="packageName"
              class="plugin-card__driver-name"
              :title="packageName"
            >{{ packageName }}</span>
            <span
              v-if="packageDescription"
              class="plugin-card__description"
              :title="packageDescription"
            >{{ packageDescription }}</span>
          </template>
        </div>
      </template>

      <template #status>
        <a-dropdown
          v-model:open="menuOpen"
          :trigger="['click']"
          placement="bottomRight"
          @open-change="open => open && emit('inspect', false)"
        >
          <a-button
            type="text"
            size="small"
            class="plugin-card__more-btn"
            :aria-label="t('pluginRuntime.actions')"
            @click.stop
          >
            <AIcon type="EllipsisOutlined" />
          </a-button>
          <template #overlay>
            <a-menu @click="({ domEvent }) => domEvent.stopPropagation()">
              <a-menu-item
                v-for="action in actions"
                :key="action.key"
                class="plugin-card__menu-item"
              >
                <j-permission-button
                  type="text"
                  size="small"
                  class="plugin-card__menu-btn"
                  :danger="action.key === 'delete'"
                  :disabled="action.disabled"
                  :has-permission="`${permission}:${action.key}`"
                  :pop-confirm="action.popConfirm"
                  :pop-confirm-before="action.popConfirm ? closeMenuBeforeConfirm : undefined"
                  :tooltip="action.tooltip"
                  @click.stop="onActionClick(action)"
                >
                  <template #icon><AIcon :type="action.icon" /></template>
                  {{ action.text }}
                </j-permission-button>
              </a-menu-item>
            </a-menu>
          </template>
        </a-dropdown>
      </template>

      <template #footer>
        <RuntimeStatus v-if="loading" :status="status" loading />
        <a-config-provider
          v-else
          :theme="{ components: { Popover: { boxShadowSecondary: 'var(--shadow-pop)' } } }"
        >
          <a-popover
            :open="inspectionOpen"
            :trigger="['hover', 'focus', 'click']"
            placement="topLeft"
            :mouse-enter-delay="0.15"
            :mouse-leave-delay="0.15"
            destroy-tooltip-on-hide
            @open-change="inspect"
          >
            <template #content>
              <RuntimePopover
                v-if="inspection"
                :name="summary.title"
                :runtime="inspection"
                :can-view-logs="canViewLogs"
                @refresh="emit('refresh')"
                @retry="emit('retry', $event)"
                @logs="emit('logs', $event)"
                @close="inspect(false)"
              />
            </template>
            <button
              type="button"
              class="plugin-card__status-trigger"
              :aria-label="`${summary.title} · ${t(`pluginRuntime.${status.state}`)}`"
              :aria-expanded="inspectionOpen"
              @click.stop
              @keydown.stop
              @keydown.esc="inspect(false)"
            >
              <RuntimeStatus :status="status" />
              <AIcon class="plugin-card__status-chevron" type="RightOutlined" aria-hidden="true" />
            </button>
          </a-popover>
        </a-config-provider>
      </template>
    </CardSummary>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { CardSummary } from '@jetlinks-web-core/components/CardBox'
import type { CardSummaryData } from '@jetlinks-web-core/components/CardBox'
import { getI18nText } from '../../../utils/i18n'
import { getPluginTypeLabel, getPluginTypeIcon } from './util'
import type { PluginDriverRecord, PluginRuntimeInfo } from '../../../api/link/pluginRuntime'
import type { pluginAvailability, PluginRuntimeInspection } from './runtimeState'
import RuntimeStatus from './RuntimeStatus.vue'
import RuntimePopover from './RuntimePopover.vue'
import type { PluginCardAction } from './usePluginActions'

const props = defineProps<{
  data: PluginDriverRecord
  actions: PluginCardAction[]
  permission: string
  status: ReturnType<typeof pluginAvailability>
  metadata?: Pick<PluginRuntimeInfo, 'driverName' | 'driverDescription'>
  loading?: boolean
  typeLabel?: string
  inspectionOpen: boolean
  inspection?: PluginRuntimeInspection
  canViewLogs: boolean
}>()

const emit = defineEmits<{
  inspect: [open: boolean]
  refresh: []
  retry: [node: PluginRuntimeInfo]
  logs: [serverId: string]
}>()

const { t } = useI18n()
const menuOpen = ref(false)

function inspect(open: boolean) {
  if (open) menuOpen.value = false
  emit('inspect', open)
}

function closeMenuBeforeConfirm() {
  menuOpen.value = false
}

function onActionClick(action: PluginCardAction) {
  menuOpen.value = false
  action.onClick?.()
}

const packageName = computed(() => props.metadata?.driverName?.trim())
const packageDescription = computed(() => props.metadata?.driverDescription?.trim())
const summary = computed<CardSummaryData>(() => ({
  title: getI18nText(props.data, 'name') || props.data.id,
  subtitle: [
    props.typeLabel || props.data.type
      ? t('pluginRuntime.driverType', { type: props.typeLabel || getPluginTypeLabel(props.data.type) })
      : t('pluginRuntime.definition'),
    props.data.version,
  ].filter(Boolean).join(' · '),
}))
</script>

<style scoped lang="less">
.plugin-card {
  height: calc(var(--plugin-card-row-height, 192px) - var(--space-4));
  min-width: 0;
}

.plugin-card__surface {
  --panel-radius: var(--r-6);
  --fs-h3: var(--fs-14);
  --card-summary-footer-padding: var(--space-2) var(--space-4);
  border-color: var(--line);
  box-shadow: none;
  transition: border-color var(--duration-fast) var(--ease-out);
}

.plugin-card__surface:hover {
  border-color: var(--line-strong);
  box-shadow: none;
}

.plugin-card__title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  font-size: var(--fs-14);
  font-weight: 600;
  line-height: 1.5;
  color: var(--text-color);
}

.plugin-card__type-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: var(--r-3);
  background: var(--bg-control);
  color: var(--text-color);
  font-size: var(--fs-14);
}

.plugin-card__name {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.plugin-card__runtime {
  display: flex;
  flex-direction: column;
  gap: calc(var(--space-1) / 2);
  width: 100%;
  min-width: 0;
  padding-bottom: var(--space-1);
  font-size: var(--fs-12);
  line-height: 1.5;
}

.plugin-card__driver-name {
  min-width: 0;
  overflow: hidden;
  color: var(--text-color-secondary);
  font-weight: 500;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.plugin-card__description {
  display: block;
  min-width: 0;
  overflow: hidden;
  color: var(--text-color-muted);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.plugin-card__summary-loading {
  height: 1.125rem;
  line-height: 1.125rem;
  overflow: hidden;
}

.plugin-card__subtitle {
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--text-color-muted);
  font-size: var(--fs-12);
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}

.plugin-card__more-btn {
  color: var(--text-color-secondary);
}

.plugin-card__menu-btn {
  width: 100%;
  height: 24px;
  padding: 0;
  text-align: left;
  background: transparent;
}

.plugin-card__status-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-width: 0;
  width: calc(100% + var(--space-4) * 2);
  margin: calc(var(--space-2) * -1) calc(var(--space-4) * -1);
  padding: var(--space-2) var(--space-4);
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  line-height: 1.5;
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-out);
}

.plugin-card__status-trigger:hover {
  background: var(--bg-subtle);
}

.plugin-card__status-trigger:focus-visible {
  outline: 2px solid var(--color-link);
  outline-offset: -2px;
}

.plugin-card__status-chevron {
  flex: none;
  color: var(--text-color-placeholder);
  font-size: var(--fs-12);
  transition: color var(--duration-fast) var(--ease-out);
}

.plugin-card__status-trigger:hover .plugin-card__status-chevron {
  color: var(--text-color-secondary);
}
</style>

<template>
  <JlDrawerShell
    :open="open"
    :width="520"
    :icon="iconName"
    :title="todo?.title ?? $t('IotDeviceDetail.todoHandler.handleTitle')"
    :sub="subTitle"
    @update:open="(v) => emit('update:open', v)"
  >
    <template v-if="todo && targetModule" #head-extra>
      <a-button
        size="small"
        class="todo-handler__module-link"
        :disabled="busy"
        @click="onOpenModule"
      >
        <template #icon>
          <AIcon type="ArrowUpOutlined" aria-hidden="true" />
        </template>
        {{ targetModule.label }}
      </a-button>
    </template>

    <div v-if="todo" class="todo-handler">
      <!-- 待办元信息 -->
      <section class="todo-handler__meta">
        <div class="todo-handler__priority">
          <IotDeviceStatusPill :risk="todo.priority" />
          <span v-if="todo.sourceLabel" class="todo-handler__source-pill">{{ todo.sourceLabel }}</span>
        </div>
        <p class="todo-handler__detail">{{ todo.detail }}</p>
        <p class="todo-handler__tags">
          <span><AIcon type="UserOutlined" aria-hidden="true" />{{ todo.ownerLabel }}</span>
          <span v-if="todo.dueAt"><AIcon type="ClockCircleOutlined" aria-hidden="true" />{{ todo.dueAt }}</span>
        </p>
      </section>

      <section v-if="todo.records?.length" class="todo-handler__section" :aria-label="$t('IotDeviceDetail.todoHandler.recordsSection')">
        <header>
          <AIcon type="HistoryOutlined" aria-hidden="true" />
          <h3>{{ $t('IotDeviceDetail.todoHandler.recordsSection') }}</h3>
        </header>
        <ul class="todo-handler__records">
          <li v-for="record in todo.records" :key="record.id">
            <strong>{{ record.actor }}</strong>
            <span>{{ record.actedAt }}</span>
            <p>{{ record.action }}</p>
          </li>
        </ul>
      </section>

      <!-- ─── 按 actionKind 切换 drawer 内容 ─── -->

      <!-- a. diagnose: 关联设备 + 主点位 + 派生原因 -->
      <template v-if="todo.actionKind === 'diagnose' || !todo.actionKind">
        <section v-if="relatedDevices.length" class="todo-handler__section" :aria-label="$t('IotDeviceDetail.todoHandler.relatedDevices')">
          <header>
            <AIcon type="HddOutlined" aria-hidden="true" />
            <h3>{{ $t('IotDeviceDetail.todoHandler.sectionCount', { name: $t('IotDeviceDetail.todoHandler.relatedDevices'), count: relatedDevices.length }) }}</h3>
          </header>
          <ul class="todo-handler__device-list">
            <li v-for="d in relatedDevices" :key="d.id">
              <strong>{{ d.name }}</strong>
              <span class="todo-handler__device-meta">{{ d.location }} · {{ d.lastSeen }}</span>
              <IotDeviceStatusPill :status="d.status" />
            </li>
          </ul>
        </section>

        <section v-if="todo.evidence?.length" class="todo-handler__section" :aria-label="$t('IotDeviceDetail.todoHandler.derivedBasis')">
          <header>
            <AIcon type="BulbOutlined" aria-hidden="true" />
            <h3>{{ $t('IotDeviceDetail.todoHandler.derivedBasis') }}</h3>
          </header>
          <ul class="todo-handler__evidence">
            <li v-for="e in todo.evidence" :key="e">{{ e }}</li>
          </ul>
        </section>
      </template>

      <!-- b. verify-alarm: 告警事件 + 现场指引 -->
      <template v-else-if="todo.actionKind === 'verify-alarm'">
        <section v-if="relatedAlarms.length" class="todo-handler__section" :aria-label="$t('IotDeviceDetail.todoHandler.alarmEvents')">
          <header>
            <AIcon type="AlertOutlined" aria-hidden="true" />
            <h3>{{ $t('IotDeviceDetail.todoHandler.sectionCount', { name: $t('IotDeviceDetail.todoHandler.alarmEvents'), count: relatedAlarms.length }) }}</h3>
          </header>
          <ul class="todo-handler__alarms">
            <li v-for="a in relatedAlarms" :key="a.id">
              <span class="todo-handler__alarms-time">{{ a.occurredAt }}</span>
              <div>
                <strong>{{ a.title }}</strong>
                <p>{{ a.payload.summary }}</p>
              </div>
              <span class="todo-handler__alarms-level" :data-level="a.payload.level">{{ alarmLevelLabel(a.payload.level) }}</span>
            </li>
          </ul>
        </section>

        <section class="todo-handler__section" :aria-label="$t('IotDeviceDetail.todoHandler.onSiteGuide')">
          <header>
            <AIcon type="EnvironmentOutlined" aria-hidden="true" />
            <h3>{{ $t('IotDeviceDetail.todoHandler.onSiteGuide') }}</h3>
          </header>
          <ul class="todo-handler__evidence">
            <li>{{ $t('IotDeviceDetail.todoHandler.onSiteGuideDispatch') }}</li>
            <li>{{ $t('IotDeviceDetail.todoHandler.onSiteGuideVideo') }}</li>
            <li v-for="e in todo.evidence ?? []" :key="e">{{ e }}</li>
          </ul>
        </section>
      </template>

      <!-- c. adjust-rule: 每条涉及规则一个可编辑表单。系统给建议，用户决定最终值。 -->
      <template v-else-if="todo.actionKind === 'adjust-rule'">
        <section class="todo-handler__section" :aria-label="$t('IotDeviceDetail.todoHandler.ruleAdjust')">
          <header>
            <AIcon type="ControlOutlined" aria-hidden="true" />
            <h3>{{ $t('IotDeviceDetail.todoHandler.ruleCount', { count: ruleAdjustments.length }) }}</h3>
          </header>
          <p class="todo-handler__tip">
            {{ $t('IotDeviceDetail.todoHandler.ruleTip') }}
          </p>

          <article
            v-for="adj in ruleAdjustments"
            :key="adj.ruleId"
            class="todo-handler__rule"
          >
            <header>
              <strong>{{ adj.deviceName }}</strong>
              <span>{{ adj.ruleName }}</span>
            </header>
            <p class="todo-handler__rule-current">{{ $t('IotDeviceDetail.todoHandler.currentValue', { value: adj.currentTrigger }) }}</p>
            <p class="todo-handler__rule-suggestion">
              <AIcon type="BulbOutlined" aria-hidden="true" />
              {{ $t('IotDeviceDetail.todoHandler.suggestionValue', { value: adj.suggestionText }) }}
            </p>

            <div class="todo-handler__rule-fields">
              <label>
                <span>{{ $t('IotDeviceDetail.todoHandler.threshold') }}</span>
                <div class="todo-handler__rule-input">
                  <a-input-number
                    v-model:value="ruleForms[adj.ruleId].value"
                    :step="adj.unit === '分钟' ? 5 : 1"
                  />
                  <em>{{ displayUnit(adj.unit) }}</em>
                </div>
                <small>{{ $t('IotDeviceDetail.todoHandler.suggestedThreshold', { value: adj.suggestedValue, unit: displayUnit(adj.unit) }) }}</small>
              </label>
              <label>
                <span>{{ $t('IotDeviceDetail.todoHandler.duration') }}</span>
                <div class="todo-handler__rule-input">
                  <a-input-number
                    v-model:value="ruleForms[adj.ruleId].duration"
                    :step="5"
                  />
                  <em>{{ $t('IotSceneLinkage.unit.minutes') }}</em>
                </div>
                <small>{{ $t('IotDeviceDetail.todoHandler.suggestedDuration', { value: adj.suggestedDuration }) }}</small>
              </label>
            </div>

            <div class="todo-handler__rule-actions">
              <a-button
                class="todo-handler__rule-apply-suggestion"
                size="small"
                @click="applySuggestionToForm(adj)"
              >
                <template #icon>
                  <AIcon type="CheckOutlined" aria-hidden="true" />
                </template>
                {{ $t('IotDeviceDetail.todoHandler.useSuggestion') }}
              </a-button>
              <a-button
                v-if="isFormDirty(adj)"
                class="todo-handler__rule-reset"
                size="small"
                @click="resetForm(adj)"
              >
                {{ $t('IotDeviceDetail.todoHandler.restoreInitial') }}
              </a-button>
            </div>
          </article>
        </section>
      </template>

      <!-- d. view-grouping: 分组建议 -->
      <template v-else-if="todo.actionKind === 'view-grouping'">
        <section class="todo-handler__section" :aria-label="$t('IotDeviceDetail.todoHandler.groupSuggestion')">
          <header>
            <AIcon type="FolderOpenOutlined" aria-hidden="true" />
            <h3>{{ $t('IotDeviceDetail.todoHandler.groupSuggestion') }}</h3>
          </header>
          <ul class="todo-handler__evidence">
            <li v-for="e in todo.evidence ?? []" :key="e">{{ e }}</li>
          </ul>
        </section>
      </template>

      <!-- e. create-ticket: 维修工单 —— 当前在 inbox 提示，由维修模块承接 -->
      <template v-else-if="todo.actionKind === 'create-ticket'">
        <aside class="todo-handler__teaser">
          <header>
            <AIcon type="ToolOutlined" aria-hidden="true" />
            <span>{{ $t('IotDeviceDetail.todoHandler.dispatchRepair') }}</span>
          </header>
          <p>{{ $t('IotDeviceDetail.todoHandler.repairComingSoon') }}</p>
        </aside>
      </template>
    </div>

<template #foot>
      <a-button :disabled="busy" @click="emit('update:open', false)">{{ $t('IotDeviceDetail.common.cancel') }}</a-button>

      <!-- create-ticket 是升级 teaser，没有具体处置动作，只显示"关闭" -->
      <template v-if="todo && todo.actionKind !== 'create-ticket'">
        <label class="todo-handler__action-select">
          <span>{{ $t('IotDeviceDetail.todoHandler.selectAction') }}</span>
          <a-select
            :value="selectedActionKey"
            :disabled="busy"
            :options="actionSelectOptions"
            :placeholder="$t('IotDeviceDetail.todoHandler.selectPlaceholder')"
            @change="onActionSelectChange"
          />
        </label>
        <a-button
          type="primary"
          :disabled="busy || !selectedActionKey"
          @click="onExecuteSelectedAction"
        >
          <template #icon>
            <AIcon :type="primaryActionIcon" aria-hidden="true" />
          </template>
          {{ $t('IotDeviceDetail.todoHandler.execute') }}
        </a-button>
      </template>
    </template>
  </JlDrawerShell>
</template>

<script setup lang="ts">
import JlDrawerShell from '@jetlinks-web-core/components/JlDrawerShell/index.vue'
import IotDeviceStatusPill from './IotDeviceStatusPill.vue'
import { useIotTodoHandlerDrawer, IotTodoHandlerDrawerProps, type IotTodoHandlerDrawerEvents } from './useIotTodoHandlerDrawer'
const props = defineProps(IotTodoHandlerDrawerProps)
const emit = defineEmits<IotTodoHandlerDrawerEvents>()
const { $t, iconName, subTitle, selectedActionKey, actionSelectOptions, targetModule, primaryActionIcon, relatedDevices, relatedAlarms, ruleAdjustments, ruleForms, applySuggestionToForm, resetForm, isFormDirty, displayUnit, alarmLevelLabel, onActionSelectChange, onExecuteSelectedAction, onOpenModule } = useIotTodoHandlerDrawer(props, emit)
</script>

<style scoped src="./IotTodoHandlerDrawer.css"></style>

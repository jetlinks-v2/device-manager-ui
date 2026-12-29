<template>
  <section class="command-tab" :aria-label="$t('IotDeviceDetail.commands.aria')">
    <div class="command-layout">
      <aside class="command-sidebar" :aria-label="$t('IotDeviceDetail.commands.sidebarAria')">
        <header class="command-sidebar__head">
          <div>
            <AIcon type="SendOutlined" aria-hidden="true" />
            <strong>{{ $t('IotDeviceDetail.commandCenter.tab.function') }}</strong>
          </div>
          <span>{{ $t('IotDeviceDetail.common.itemCount', { count: commands.length }) }}</span>
        </header>

        <a-input
          v-model:value="keyword"
          class="command-search"
          :placeholder="$t('IotDeviceDetail.commands.searchPlaceholder')"
          allow-clear >
          <template #prefix>
            <AIcon type="SearchOutlined" aria-hidden="true" />
          </template>
        </a-input>


        <div v-if="filteredCommands.length" class="command-list">
          <div
            v-for="command in filteredCommands"
            :key="command.id"
            class="command-item"
            :class="{ 'is-active': command.id === selectedCommandId }"
            @click="selectCommand(command.id)">
            <span class="command-item__icon" :data-tone="categoryMeta(command.category).tone">
              <AIcon :type="categoryMeta(command.category).icon" aria-hidden="true" />
            </span>
            <span class="command-item__main">
              <strong>{{ command.name }}</strong>
              <em>{{ command.identifier }}</em>
            </span>
          </div>
        </div>

        <CloudEmpty v-else class="command-empty" :description="$t('IotDeviceDetail.commands.noMatch')" />
      </aside>

      <section class="command-config" :aria-label="$t('IotDeviceDetail.commands.configAria')">
        <template v-if="selectedCommand">
          <header class="command-config__head">
            <div>
              <span class="command-config__eyebrow">{{ categoryMeta(selectedCommand.category).label }}</span>
              <h3>{{ selectedCommand.name }}</h3>
              <p>{{ selectedCommand.description }}</p>
            </div>
          </header>

          <dl class="command-meta">
            <div class="command-meta__item">
              <dt>{{ $t('IotDeviceDetail.commands.meta.identifier') }}</dt>
              <dd>{{ selectedCommand.identifier }}</dd>
            </div>
            <div class="command-meta__item">
              <dt>{{ $t('IotDeviceDetail.commands.meta.callMode') }}</dt>
              <dd>{{ selectedCommand.callMode === 'async' ? $t('IotDeviceDetail.commands.callMode.async') : $t('IotDeviceDetail.commands.callMode.sync') }}</dd>
            </div>
            <div class="command-meta__item">
              <dt>{{ $t('IotDeviceDetail.commands.meta.output') }}</dt>
              <dd>{{ selectedCommand.outputDescription }}</dd>
            </div>
          </dl>

          <div class="command-params">
            <div class="command-params__head">
              <strong>{{ $t('IotDeviceDetail.commands.inputParams') }}</strong>
              <a-segmented
                v-if="selectedCommand.inputParams.length"
                v-model:value="inputMode"
                size="small"
                :options="[
                  { label: $t('IotDeviceDetail.commands.inputMode.form'), value: 'form' },
                  { label: 'JSON', value: 'json' },
                ]"
              />
              <span v-else>{{ $t('IotDeviceDetail.commands.noInputParams') }}</span>
            </div>

            <div v-if="selectedCommand.inputParams.length && inputMode === 'form'" class="param-table">
              <div class="param-row param-row--head">
                <span>{{ $t('IotDeviceDetail.commands.paramName') }}</span>
                <span>{{ $t('IotDeviceDetail.commands.paramType') }}</span>
                <span>{{ $t('IotDeviceDetail.commands.paramValue') }}</span>
              </div>
              <label v-for="param in selectedCommand.inputParams" :key="param.key" class="param-row">
                <span>
                  <strong>{{ param.name }}</strong>
                  <em>{{ param.key }}{{ param.required ? ` · ${$t('IotDeviceDetail.common.required')}` : '' }}</em>
                </span>
                <span>{{ paramTypeLabel(param.type) }}</span>
                <span>
                  <a-select
                    v-if="param.type === 'enum'"
                    class="command-param-control"
                    :value="selectParamValue(param.key)"
                    :options="param.options ?? []"
                    @change="(value) => setParamValue(param.key, value as string)"
                  />
                  <a-checkbox
                    v-else-if="param.type === 'boolean'"
                    :checked="Boolean(commandParams[param.key])"
                    @change="(event) => setParamValue(param.key, event.target.checked)"
                  >
                    {{ $t('IotDeviceDetail.common.enabled') }}
                  </a-checkbox>
                  <a-textarea
                    v-else-if="param.type === 'object' || param.type === 'array'"
                    class="command-param-control"
                    :value="jsonParamValue(param.key)"
                    :rows="3"
                    :placeholder="param.type === 'array' ? $t('IotDeviceDetail.commands.inputJsonPlaceholder') : $t('IotDeviceDetail.commands.inputObjectPlaceholder')"
                    @update:value="(value) => setParamValue(param.key, value)"
                  />
                  <a-input-number
                    v-else-if="param.type === 'number'"
                    class="command-param-control"
                    :value="Number(commandParams[param.key] ?? 0)"
                    :placeholder="param.placeholder"
                    @update:value="(value) => setParamValue(param.key, Number(value ?? 0))"
                  />
                  <a-input
                    v-else
                    class="command-param-control"
                    :value="textParamValue(param.key)"
                    :placeholder="param.placeholder"
                    @update:value="(value) => setParamValue(param.key, value)"
                  />
                  <small v-if="param.unit">{{ param.unit }}</small>
                </span>
              </label>
            </div>

            <div v-else-if="selectedCommand.inputParams.length && inputMode === 'json'" class="command-json-editor">
              <a-textarea
                v-model:value="commandJson"
                :rows="12"
                spellcheck="false"
                :placeholder="$t('IotDeviceDetail.commands.inputParamsPlaceholder')"
              />
            </div>

            <div v-else class="command-no-params">
              {{ $t('IotDeviceDetail.commands.noParamsHint') }}
            </div>
          </div>

          <div v-if="executeError" class="command-error">
            {{ executeError }}
          </div>

          <footer class="command-actions">
            <span>{{ $t('IotDeviceDetail.commands.executeHint') }}</span>
            <a-button @click="resetParams">{{ $t('IotDeviceDetail.common.clear') }}</a-button>
            <a-button
              type="primary"
              :disabled="!canExecute"
              @click="executeSelectedCommand"
            >
              <template #icon>
                <AIcon type="PlayCircleOutlined" aria-hidden="true" />
              </template>
              {{ busy ? $t('IotDeviceDetail.commands.executing') : $t('IotDeviceDetail.commands.execute') }}
            </a-button>
          </footer>
        </template>

        <CloudEmpty v-else class="empty-state">
          <template #description>
            <strong>{{ $t('IotDeviceDetail.commands.emptyTitle') }}</strong>
            <span>{{ $t('IotDeviceDetail.commands.emptyDescription') }}</span>
          </template>
        </CloudEmpty>
      </section>

      <aside class="command-result" :aria-label="$t('IotDeviceDetail.commands.resultAria')">
        <header class="command-result__head">
          <div>
            <AIcon type="LineChartOutlined" aria-hidden="true" />
            <strong>{{ $t('IotDeviceDetail.commands.resultTitle') }}</strong>
          </div>
          <span v-if="result" :data-tone="statusMeta(result.status).tone">
            {{ statusMeta(result.status).label }}
          </span>
        </header>

        <template v-if="result">
          <div class="result-summary" :data-tone="statusMeta(result.status).tone">
            <AIcon :type="statusMeta(result.status).icon" aria-hidden="true" />
            <div class="result-summary__main">
              <strong>{{ result.summary }}</strong>
              <span>{{ result.requestId }} · {{ result.duration }}</span>
            </div>
          </div>

          <ol class="result-steps">
            <li v-for="step in result.steps" :key="step.id" :data-status="step.status">
              <span />
              <div class="result-step__body">
                <strong>{{ step.title }}</strong>
                <em>{{ step.node }} · {{ step.happenedAt }}</em>
                <p>{{ step.content }}</p>
              </div>
            </li>
          </ol>

          <details class="payload-panel">
            <summary>{{ $t('IotDeviceDetail.commands.requestPayload') }}</summary>
            <pre>{{ result.requestPayload }}</pre>
          </details>
          <details class="payload-panel">
            <summary>{{ $t('IotDeviceDetail.commands.responsePayload') }}</summary>
            <pre>{{ result.responsePayload }}</pre>
          </details>
        </template>

        <CloudEmpty v-else class="command-result__empty">
          <template #description>
            <strong>{{ $t('IotDeviceDetail.commands.noResultTitle') }}</strong>
            <span>{{ $t('IotDeviceDetail.commands.noResultDescription') }}</span>
          </template>
        </CloudEmpty>
      </aside>
    </div>
  </section>
</template>

<script setup lang="ts">

import { useIotDeviceCommandsTab, IotDeviceCommandsTabProps, type IotDeviceCommandsTabEvents } from './useIotDeviceCommandsTab'
const props = defineProps(IotDeviceCommandsTabProps)
const emit = defineEmits<IotDeviceCommandsTabEvents>()
const { $t, keyword, selectedCommandId, commandParams, inputMode, commandJson, executeError, selectedCommand, filteredCommands, canExecute, categoryMeta, statusMeta, selectCommand, setParamValue, selectParamValue, textParamValue, jsonParamValue, resetParams, paramTypeLabel, executeSelectedCommand } = useIotDeviceCommandsTab(props, emit)
</script>

<style scoped src="./IotDeviceCommandsTab.css"></style>

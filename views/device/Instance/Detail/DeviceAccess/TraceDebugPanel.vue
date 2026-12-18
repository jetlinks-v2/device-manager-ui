<template>
  <aside class="trace-debug-panel">
    <div class="trace-debug-panel__head">
      <div class="trace-debug-panel__title-row">
        <ApiOutlined class="trace-debug-panel__icon" aria-hidden="true" />
        <span class="trace-debug-panel__title">{{ $t('InstanceDeviceAccess.traceDebug.title') }}</span>
      </div>
      <p class="trace-debug-panel__sub">
        {{ $t('InstanceDeviceAccess.traceDebug.subtitle') }}
      </p>
    </div>

    <a-alert
      v-if="!isOnline"
      type="warning"
      show-icon
      class="trace-debug-panel__alert"
      :message="$t('InstanceDeviceAccess.traceDebug.offline')"
    />

    <a-segmented
      v-model:value="mode"
      block
      size="small"
      class="trace-debug-panel__mode"
      :options="modeOptions"
    />

    <div class="trace-debug-panel__body">
      <CloudEmpty
        v-if="!hasAnyCapability && isOnline"
        :description="$t('InstanceDeviceAccess.traceDebug.empty')"
      />

      <template v-else-if="isOnline">
        <!-- 读属性 -->
        <div v-show="mode === 'read'" class="trace-debug-panel__section">
          <a-form layout="vertical" class="trace-debug-form">
            <a-form-item :label="$t('Function.index.125063-3')">
              <a-select
                v-model:value="readPropertyIds"
                mode="multiple"
                allow-clear
                show-search
                :placeholder="$t('Function.index.125063-3')"
                :options="readPropertyOptions"
                :filter-option="filterPropertyOption"
              />
            </a-form-item>
            <a-button
              type="primary"
              block
              size="small"
              :loading="loading"
              :disabled="!readPropertyIds.length"
              @click="onRead"
            >
              {{ $t('Function.index.125063-6') }}
            </a-button>
          </a-form>
        </div>

        <!-- 写属性 -->
        <div v-show="mode === 'write'" class="trace-debug-panel__section">
          <a-form layout="vertical" class="trace-debug-form">
            <a-form-item :label="$t('Function.index.125063-3')">
              <a-select
                v-model:value="writePropertyId"
                allow-clear
                show-search
                :placeholder="$t('Function.index.125063-3')"
                :options="writePropertyOptions"
                :filter-option="filterPropertyOption"
                @change="onWritePropertyChange"
              />
            </a-form-item>
            <a-form-item
              v-if="selectedWriteProperty"
              :label="$t('Function.index.125063-4')"
              :required="true"
            >
              <j-value-item
                v-model:modelValue="writeValue"
                :item-type="writeValueType"
                :options="writeValueOptions"
              />
            </a-form-item>
            <a-button
              type="primary"
              block
              size="small"
              :loading="loading"
              :disabled="!writePropertyId || writeValue === undefined || writeValue === null"
              @click="onWrite"
            >
              {{ $t('Function.index.125063-6') }}
            </a-button>
          </a-form>
        </div>

        <!-- 功能调用 -->
        <div v-show="mode === 'invoke'" class="trace-debug-panel__section">
          <a-form layout="vertical" class="trace-debug-form">
            <a-form-item :label="$t('Function.index.125063-5')">
              <a-select
                v-model:value="functionId"
                allow-clear
                show-search
                :placeholder="$t('Function.index.125063-5')"
                :options="functionOptions"
                :filter-option="filterPropertyOption"
                @change="onFunctionChange"
              />
            </a-form-item>
            <template v-if="functionId">
              <a-segmented
                v-model:value="invokeInputMode"
                size="small"
                class="trace-debug-panel__invoke-mode"
                :options="invokeModeOptions"
              />
              <template v-if="invokeInputMode === 'form'">
                <div v-if="invokeInputDefs.length" class="trace-debug-panel__inputs-label">
                  {{ $t('Function.index.125063-7') }}
                </div>
                <a-form-item
                  v-for="input in invokeInputDefs"
                  :key="`${functionId}-${input.id}`"
                  :label="input.name ? `${input.name} (${input.id})` : input.id"
                  :required="!!input?.expands?.required"
                >
                  <j-value-item
                    v-model:modelValue="invokeFormValues[input.id]"
                    :item-type="input?.valueType?.type"
                    :options="getValueOptions(input?.valueType)"
                  />
                </a-form-item>
              </template>
              <a-form-item v-else :label="$t('InstanceDeviceAccess.traceDebug.jsonInput')">
                <a-textarea
                  v-model:value="invokeJsonText"
                  :rows="7"
                  :placeholder="$t('InstanceDeviceAccess.traceDebug.jsonInputPlaceholder')"
                />
              </a-form-item>
            </template>
            <a-button
              type="primary"
              block
              size="small"
              :loading="loading"
              :disabled="!functionId"
              @click="onInvoke"
            >
              {{ $t('Function.index.125063-6') }}
            </a-button>
          </a-form>
        </div>
      </template>

      <div v-if="invokeResult" class="trace-debug-result">
        <div class="trace-debug-result__title">{{ $t('InstanceDeviceAccess.traceDebug.resultTitle') }}</div>
        <div v-if="invokeResult.success" class="trace-debug-result__ok">
          <a-tag color="success">{{ $t('InstanceDeviceAccess.952800-21') }}</a-tag>
          <span class="trace-debug-result__ok-time">{{
            `${$t('InstanceDeviceAccess.traceDebug.resultTime')}: ${invokeResult.time}`
          }}</span>
        </div>
        <a-alert
          v-else
          type="error"
          show-icon
          :message="$t('InstanceDeviceAccess.952800-22')"
          :description="`${$t('InstanceDeviceAccess.traceDebug.resultTime')}: ${invokeResult.time}`"
        />
        <div v-if="!invokeResult.success && invokeResult.payload" class="trace-debug-result__payload">
          <pre>{{ invokeResult.payload }}</pre>
        </div>
      </div>
    </div>
  </aside>
</template>

<script lang="ts" setup>
import { ApiOutlined } from '@ant-design/icons-vue'
import { useTraceDebugPanel } from './composables/useTraceDebugPanel'

const emit = defineEmits<{
  (e: 'trace-match', traceId: string): void
}>()

const {
  $t, mode, loading, readPropertyIds, writePropertyId, writeValue, functionId,
  invokeInputMode, invokeFormValues, invokeJsonText, invokeResult, isOnline, modeOptions,
  readPropertyOptions, writePropertyOptions, functionOptions, invokeModeOptions,
  invokeInputDefs, selectedWriteProperty, writeValueType, writeValueOptions,
  getValueOptions, hasAnyCapability, filterPropertyOption, onWritePropertyChange,
  onFunctionChange, onRead, onWrite, onInvoke,
} = useTraceDebugPanel(emit)
</script>

<style lang="less" scoped src="./TraceDebugPanel.less"></style>

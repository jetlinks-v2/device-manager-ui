<template>
  <div class="network-debug-panel">
    <div class="network-debug-panel__header">
      <div class="network-debug-panel__title-row">
        <div class="network-debug-panel__title-main">
          <AIcon type="ApiOutlined" class="network-debug-panel__title-icon" />
          <span class="network-debug-panel__title">{{ $t('Terminal.index.remote-59') }}</span>
          <span class="network-debug-panel__title-hint">{{ $t('Terminal.index.remote-98') }}</span>
        </div>
        <a-tag :color="running ? 'processing' : 'default'">
          {{ running ? $t('Terminal.index.remote-82') : $t('Terminal.index.remote-81') }}
        </a-tag>
      </div>
    </div>

    <a-alert
      v-if="!online"
      class="network-debug-panel__offline"
      type="warning"
      show-icon
      :message="$t('Terminal.index.remote-61')"
    />

    <div class="network-debug-panel__layout">
      <div class="network-debug-panel__config">
        <div class="network-debug-panel__section-title">{{ $t('Terminal.index.remote-62') }}</div>
        <a-form layout="vertical">
          <a-form-item :label="$t('Terminal.index.remote-64')">
            <a-input-number
              v-model:value="formState.byteLength"
              :min="1"
              :step="256"
              :disabled="running"
              style="width: 100%"
            />
          </a-form-item>
          <a-form-item :label="$t('Terminal.index.remote-63')">
            <a-input-number
              v-model:value="formState.duration"
              :min="1"
              :step="1"
              :disabled="running"
              style="width: 100%"
            />
          </a-form-item>
          <a-form-item :label="$t('Terminal.index.remote-65')">
            <a-input-number
              v-model:value="formState.concurrency"
              :min="1"
              :step="1"
              :disabled="running"
              style="width: 100%"
            />
          </a-form-item>
          <a-form-item>
            <template #label>
              <span class="network-debug-panel__form-label">
                <span>{{ $t('Terminal.index.remote-66') }}</span>
                <a-tooltip :title="$t('Terminal.index.remote-83')">
                  <AIcon type="QuestionCircleOutlined" class="network-debug-panel__label-help" />
                </a-tooltip>
              </span>
            </template>
            <a-switch v-model:checked="formState.duplex" :disabled="running" />
          </a-form-item>
          <a-form-item>
            <template #label>
              <span class="network-debug-panel__form-label">
                <span>{{ $t('Terminal.index.remote-67') }}</span>
                <a-tooltip :title="$t('Terminal.index.remote-84')">
                  <AIcon type="QuestionCircleOutlined" class="network-debug-panel__label-help" />
                </a-tooltip>
              </span>
            </template>
            <a-switch v-model:checked="formState.random" :disabled="running" />
          </a-form-item>
          <a-space wrap>
            <a-button type="primary" :disabled="running || !online" @click="startTest">
              {{ $t('Terminal.index.remote-68') }}
            </a-button>
            <a-button :disabled="!running" @click="stopTest()">
              {{ $t('Terminal.index.remote-69') }}
            </a-button>
            <a-button :disabled="running || !samples.length" @click="clearSamples">
              {{ $t('Terminal.index.remote-87') }}
            </a-button>
          </a-space>
        </a-form>
      </div>

      <div class="network-debug-panel__result">
        <div class="network-debug-panel__metrics">
          <div class="network-debug-panel__metric-card">
            <div class="network-debug-panel__metric-label">
              <span>{{ $t('Terminal.index.remote-71') }}</span>
              <a-tooltip :title="$t('Terminal.index.remote-94')">
                <AIcon type="QuestionCircleOutlined" class="network-debug-panel__metric-help" />
              </a-tooltip>
            </div>
            <div class="network-debug-panel__metric-value">{{ currentThroughput }}</div>
          </div>
          <div class="network-debug-panel__metric-card">
            <div class="network-debug-panel__metric-label">
              <span>{{ $t('Terminal.index.remote-72') }}</span>
              <a-tooltip :title="$t('Terminal.index.remote-95')">
                <AIcon type="QuestionCircleOutlined" class="network-debug-panel__metric-help" />
              </a-tooltip>
            </div>
            <div class="network-debug-panel__metric-value">{{ peakThroughput }}</div>
          </div>
          <div class="network-debug-panel__metric-card">
            <div class="network-debug-panel__metric-label">
              <span>{{ $t('Terminal.index.remote-73') }}</span>
              <a-tooltip :title="$t('Terminal.index.remote-96')">
                <AIcon type="QuestionCircleOutlined" class="network-debug-panel__metric-help" />
              </a-tooltip>
            </div>
            <div class="network-debug-panel__metric-value">{{ totalTraffic }}</div>
          </div>
          <div class="network-debug-panel__metric-card">
            <div class="network-debug-panel__metric-label">
              <span>{{ $t('Terminal.index.remote-74') }}</span>
              <a-tooltip :title="$t('Terminal.index.remote-97')">
                <AIcon type="QuestionCircleOutlined" class="network-debug-panel__metric-help" />
              </a-tooltip>
            </div>
            <div class="network-debug-panel__metric-value">{{ totalCount }}</div>
          </div>
        </div>

        <a-alert
          v-if="errorMessage"
          class="network-debug-panel__error"
          type="error"
          show-icon
          :message="$t('Terminal.index.remote-89')"
          :description="errorMessage"
        />

        <div class="network-debug-panel__list">
          <div class="network-debug-panel__list-head">
            <span>{{ $t('Terminal.index.remote-77') }}</span>
            <span class="network-debug-panel__list-tip">{{ $t('Terminal.index.remote-88') }}</span>
          </div>

          <CloudEmpty
            v-if="!displaySamples.length"
            :description="$t('Terminal.index.remote-75')"
          >
            <template #image>
              <AIcon type="AreaChartOutlined" class="network-debug-panel__empty-icon" />
            </template>
            <div class="network-debug-panel__empty-desc">
              {{ $t('Terminal.index.remote-76') }}
            </div>
          </CloudEmpty>

          <div v-else class="network-debug-panel__sample-list">
            <div
              v-for="sample in displaySamples"
              :key="sample.index"
              class="network-debug-panel__sample-item"
            >
              <div class="network-debug-panel__sample-top">
                <span class="network-debug-panel__sample-index">#{{ sample.index }}</span>
                <span>{{ $t('Terminal.index.remote-91') }}: {{ sample.timeText }}</span>
              </div>
              <div class="network-debug-panel__sample-grid">
                <div>
                  <span class="network-debug-panel__sample-label">{{ $t('Terminal.index.remote-74') }}</span>
                  <span>{{ sample.count }}</span>
                </div>
                <div>
                  <span class="network-debug-panel__sample-label">{{ $t('Terminal.index.remote-79') }}</span>
                  <span>{{ sample.bytesText }}</span>
                </div>
                <div>
                  <span class="network-debug-panel__sample-label">{{ $t('Terminal.index.remote-80') }}</span>
                  <span>{{ sample.throughputText }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">

import { useNetworkDebugPanel, NetworkDebugPanelProps } from './useNetworkDebugPanel'
const props = defineProps<NetworkDebugPanelProps>()

const { $t, formState, running, errorMessage, samples, displaySamples, currentThroughput, peakThroughput, totalTraffic, totalCount, stopTest, clearSamples, startTest } = useNetworkDebugPanel(props)
</script>

<style scoped lang="less" src="./NetworkDebugPanel.less"></style>

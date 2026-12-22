<template>
  <section class="sim-debug" :aria-label="$t('IotDeviceDetail.simulator.aria')">
    <div class="sim-banner" :data-online="session.connection.online">
      <AIcon :type="session.connection.online ? 'CheckCircleOutlined' : 'ExclamationCircleOutlined'" aria-hidden="true" />
      <span>{{ session.connection.online ? $t('IotDeviceDetail.simulator.online') : $t('IotDeviceDetail.simulator.offline') }}</span>
      <a-button type="default" size="small" class="sim-banner__link shell-compact-action">
        {{ $t('IotDeviceDetail.accessSession.connectionCount', { count: session.connection.connectionCount }) }}
        <template #icon>
          <AIcon type="DownOutlined" aria-hidden="true" />
        </template>
      </a-button>
      <dl>
        <div>
          <dt>{{ $t('IotDeviceDetail.accessSession.field.connectionAddress') }}</dt>
          <dd>{{ session.connection.connectionAddress || '-' }}</dd>
        </div>
        <div>
          <dt>{{ $t('IotDeviceDetail.accessSession.field.accessMode') }}</dt>
          <dd>{{ session.connection.accessMode }}</dd>
        </div>
        <div>
          <dt>{{ $t('IotDeviceDetail.accessSession.field.connectTime') }}</dt>
          <dd>{{ formatTime(session.connection.connectedAt) }}</dd>
        </div>
        <div>
          <dt>{{ $t('IotDeviceDetail.accessSession.field.lastCommTime') }}</dt>
          <dd>{{ formatTime(session.connection.lastCommunicatedAt) }}</dd>
        </div>
        <div>
          <dt>{{ $t('IotDeviceDetail.accessSession.field.pendingMessages') }}</dt>
          <dd>{{ session.connection.pendingMessages }}</dd>
        </div>
      </dl>
    </div>

    <div class="sim-layout">
      <aside class="sim-command">
        <header>
          <AIcon type="LinkOutlined" aria-hidden="true" />
          <div>
            <h3>{{ $t('IotDeviceDetail.simulator.remoteDebug') }}</h3>
            <p>{{ $t('IotDeviceDetail.simulator.remoteDebugDesc') }}</p>
          </div>
        </header>

        <a-segmented
          class="sim-mode-tabs"
          :value="activeMode"
          :options="modeOptions"
          :aria-label="$t('IotDeviceDetail.simulator.modeAria')"
          @change="(value) => emit('select-preset', value as SimulatorActionMode)"
        />

        <p class="sim-mode-desc">{{ activePreset?.description }}</p>

        <label class="sim-field">
          <span>{{ targetLabel }}</span>
          <a-select
            :value="target"
            :options="targetOptions"
            @change="(value) => emit('update:target', String(value ?? ''))"
          />
        </label>

        <label class="sim-field">
          <span>{{ $t('IotDeviceDetail.simulator.payload') }}</span>
          <a-textarea
            :value="payload"
            :rows="10"
            spellcheck="false"
            @update:value="(value) => emit('update:payload', value)"
          />
        </label>

        <a-button class="sim-send" disabled>
          {{ $t('IotDeviceDetail.simulator.viewOnly') }}
        </a-button>

        <div class="sim-result" data-accepted="true">
          <strong class="sim-result__status">{{ $t('IotDeviceDetail.simulator.accepted') }}</strong>
          <span>{{ $t('IotDeviceDetail.simulator.generatedAlarms', { count: generatedAlarms }) }}</span>
        </div>
      </aside>

      <section class="sim-trace-panel">
        <header class="sim-trace-panel__head">
          <div>
            <AIcon type="InfoCircleOutlined" aria-hidden="true" />
            <span>{{ $t('IotDeviceDetail.simulator.traceGuide') }}</span>
          </div>
          <div class="sim-trace-actions">
            <span>{{ $t('IotDeviceDetail.simulator.traceCount', { count: session.traces.length }) }}</span>
            <a-button size="small" @click="emit('reset-payload')">
              <template #icon>
                <AIcon type="RedoOutlined" aria-hidden="true" />
              </template>
              {{ $t('IotDeviceDetail.common.reset') }}
            </a-button>
            <a-button type="primary" size="small" @click="emit('update:paused', !paused)">
              <template #icon>
                <AIcon :type="paused ? 'PlayCircleOutlined' : 'PauseOutlined'" aria-hidden="true" />
              </template>
              {{ paused ? $t('IotDeviceDetail.common.resume') : $t('IotDeviceDetail.common.pause') }}
            </a-button>
          </div>
        </header>

        <div class="sim-trace-list">
          <div
            v-for="trace in session.traces"
            :key="trace.id"
            class="sim-trace-row"
            :class="{ 'is-active': selectedTrace?.id === trace.id }"
            @click="emit('open-trace', trace.traceId)">
            <span class="sim-direction-icon" :data-direction="trace.direction">
              <AIcon :type="trace.direction === 'uplink' ? 'ArrowUpOutlined' : 'ArrowDownOutlined'" aria-hidden="true" />
            </span>
            <strong>{{ trace.title }}</strong>
            <span>{{ trace.summary }}</span>
            <em :data-status="trace.status">{{ statusLabel(trace.status) }}</em>
            <small>{{ trace.duration }}</small>
            <b>
              {{ $t('IotDeviceDetail.common.viewDetail') }}
              <AIcon type="RightOutlined" aria-hidden="true" />
            </b>
          </div>
          <CloudEmpty v-if="!session.traces.length" class="sim-empty" :description="$t('IotDeviceDetail.simulator.noTraces')" />
        </div>
      </section>
    </div>

    <Teleport to="body">
      <div v-if="drawerOpen && selectedTrace" class="sim-drawer-mask" @click.self="emit('update:drawerOpen', false)">
        <aside class="sim-drawer" :aria-label="$t('IotDeviceDetail.simulator.traceDetailAria')">
          <header>
            <a-button type="default" size="small" class="shell-compact-action" :aria-label="$t('IotDeviceDetail.simulator.closeTraceDetail')" @click="emit('update:drawerOpen', false)">
              <template #icon>
                <AIcon type="CloseOutlined" aria-hidden="true" />
              </template>
            </a-button>
            <h3>{{ $t('IotDeviceDetail.simulator.traceDetailTitle') }}</h3>
          </header>

          <section class="sim-trace-meta">
            <span>traceId</span>
            <strong>{{ selectedTrace.traceId }}</strong>
            <em :data-status="selectedTrace.status">{{ statusLabel(selectedTrace.status) }}</em>
            <em>{{ directionLabel(selectedTrace.direction) }}</em>
            <small>{{ $t('IotDeviceDetail.simulator.traceStats', { steps: selectedTrace.stepCount, logs: selectedTrace.logCount }) }}</small>
          </section>

          <ol class="sim-step-list">
            <li v-for="step in selectedTrace.steps" :key="step.id" :data-status="step.status">
              <span />
              <article>
                <header>
                  <strong>{{ step.title }}</strong>
                  <em>{{ step.node }}</em>
                </header>
                <p>{{ step.content }}</p>
                <time>{{ formatTime(step.happenedAt) }}</time>
              </article>
            </li>
          </ol>

          <section class="sim-payload-grid">
            <article>
              <header>{{ $t('IotDeviceDetail.commands.requestPayload') }}</header>
              <pre>{{ selectedTrace.requestPayload }}</pre>
            </article>
            <article>
              <header>{{ $t('IotDeviceDetail.commands.responsePayload') }}</header>
              <pre>{{ selectedTrace.responsePayload }}</pre>
            </article>
          </section>

          <section class="sim-log-drawer-list">
            <header>{{ $t('IotDeviceDetail.simulator.traceLogs') }}</header>
            <article v-for="log in traceLogs" :key="log.id" :data-level="log.level">
              <time>{{ formatTime(log.time) }}</time>
              <strong>{{ log.node || '-' }}</strong>
              <span>{{ log.message }}</span>
            </article>
          </section>
        </aside>
      </div>
    </Teleport>
  </section>
</template>

<script setup lang="ts">
import type { SimulatorActionMode } from './iotDeviceDetail.types'

import { useIotDeviceSimulatorTab, IotDeviceSimulatorTabProps, type IotDeviceSimulatorTabEvents } from './useIotDeviceSimulatorTab'
const props = defineProps(IotDeviceSimulatorTabProps)
const emit = defineEmits<IotDeviceSimulatorTabEvents>()
const { $t, modeOptions, targetOptions, formatTime, statusLabel, directionLabel } = useIotDeviceSimulatorTab(props, emit)
</script>

<style scoped src="./IotDeviceSimulatorTab.css"></style>

<template>
  <section class="connection-tab" :aria-label="$t('IotDeviceDetail.connection.aria')">
    <section class="connection-hero" :data-tone="connectionTone">
      <div class="connection-hero__icon" aria-hidden="true">
        <AIcon :type="connectionIcon" />
      </div>
      <div class="connection-hero__main">
        <div class="connection-hero__title">
          <strong>{{ connectionTitle }}</strong>
          <span>{{ connectionSubtitle }}</span>
        </div>
        <dl class="connection-facts">
          <div v-for="item in primaryFacts" :key="item.label">
            <dt>{{ item.label }}</dt>
            <dd :class="{ mono: item.mono }">{{ item.value }}</dd>
          </div>
        </dl>
      </div>
    </section>

    <section class="connection-grid">
      <article class="connection-panel">
        <header class="section-head">
          <div>
            <AIcon type="LineChartOutlined" aria-hidden="true" />
            <h3>{{ $t('IotDeviceDetail.connection.lifecycle') }}</h3>
          </div>
          <span>{{ $t('IotDeviceDetail.connection.last24Hours') }}</span>
        </header>
        <div class="connection-lane" aria-hidden="true">
          <span v-for="item in lifecycle" :key="`${item.id}-lane`" :data-status="item.status" />
        </div>
        <div class="timeline-list">
          <article v-for="item in lifecycle" :key="item.id" :data-status="item.status">
            <strong>{{ item.title }}</strong>
            <span>{{ item.time }}</span>
            <p>{{ item.detail }}</p>
          </article>
        </div>
      </article>

      <article class="connection-panel">
        <header class="section-head">
          <div>
            <AIcon type="SafetyCertificateOutlined" aria-hidden="true" />
            <h3>{{ $t('IotDeviceDetail.connection.quality') }}</h3>
          </div>
          <span>{{ qualityWindow }}</span>
        </header>
        <div class="quality-list">
          <article v-for="item in qualityMetrics" :key="item.label" :data-tone="item.tone">
            <span>{{ item.label }}</span>
            <strong>{{ item.value }}</strong>
            <p>{{ item.detail }}</p>
          </article>
        </div>
      </article>
    </section>

    <section class="connection-grid">
      <article class="connection-panel">
        <header class="section-head">
          <div>
            <AIcon type="KeyOutlined" aria-hidden="true" />
            <h3>{{ $t('IotDeviceDetail.connection.identity') }}</h3>
          </div>
          <span>{{ $t('IotDeviceDetail.connection.maskedByDefault') }}</span>
        </header>
        <dl class="kv-list">
          <div v-for="item in identityFacts" :key="item.label">
            <dt>{{ item.label }}</dt>
            <dd :class="{ mono: item.mono }">{{ item.value }}</dd>
          </div>
        </dl>
      </article>

      <article class="connection-panel">
        <header class="section-head">
          <div>
            <AIcon type="FileSearchOutlined" aria-hidden="true" />
            <h3>{{ $t('IotDeviceDetail.connection.recentCommunication') }}</h3>
          </div>
          <span>{{ $t('IotDeviceDetail.common.count.item', { count: communicationLogs.length }) }}</span>
        </header>
        <div class="log-list">
          <article v-for="item in communicationLogs" :key="item.id" :data-level="item.level">
            <strong>{{ item.title }}</strong>
            <span>{{ item.happenedAt }}</span>
            <p>{{ item.message }}</p>
          </article>
        </div>
      </article>
    </section>

    <details class="technical-panel">
      <summary>
        <span>{{ $t('IotDeviceDetail.connection.technicalInfo') }}</span>
        <AIcon type="DownOutlined" aria-hidden="true" />
      </summary>
      <dl class="technical-grid">
        <div v-for="item in technicalFacts" :key="item.label">
          <dt>{{ item.label }}</dt>
          <dd class="mono">{{ item.value }}</dd>
        </div>
      </dl>
    </details>
  </section>
</template>

<script setup lang="ts">

import { useIotDeviceConnectionTab, IotDeviceConnectionTabProps } from './useIotDeviceConnectionTab'
const props = defineProps(IotDeviceConnectionTabProps)

const { $t, connectionTone, connectionIcon, connectionTitle, connectionSubtitle, primaryFacts, identityFacts, technicalFacts, qualityWindow, qualityMetrics, lifecycle, communicationLogs } = useIotDeviceConnectionTab(props)
</script>

<style scoped src="./IotDeviceConnectionTab.css"></style>

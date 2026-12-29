<template>
  <main class="infrastructure-dashboard">
    <div v-if="loading" class="infrastructure-dashboard__state"><a-spin /></div>
    <a-result v-else-if="errors.length" status="error" :title="$t('components.SystemMonitor.loadError')">
      <template #extra><a-button @click="reload">{{ $t('components.SystemMonitor.retry') }}</a-button></template>
    </a-result>
    <DashBoardCanvas v-else :model-value="dashboard" :catalog="catalog"
      :editable="false" :layout-editable="true" :preview-mode="false" :storage-key="infrastructureLayoutStorageKey" />
  </main>
</template>
<script setup lang="ts">
import { DashBoardCanvas } from '@jetlinks-web-core/components/DashBoardCanvas'
import { useInfrastructureDashboard } from './useInfrastructureDashboard'
import { infrastructureLayoutStorageKey } from './infrastructureDashboardLayout'

defineOptions({ name: 'DashBoardPage' })
const { catalog, loading, errors, reload, dashboard } = useInfrastructureDashboard()
</script>
<style scoped lang="less">
.infrastructure-dashboard {
  width: 100%;
  min-width: 0;
  padding-bottom: var(--space-4);
}

.infrastructure-dashboard__state {
  min-height: 30rem;
  display: grid;
  place-items: center;
}

/* 与告警中心一致，由外层页面承担纵向滚动。 */
.infrastructure-dashboard :deep(.dashboard-card-layout) {
  height: auto;
  overflow: visible;
}

/* 保证页面的自然高度规则优先于画布内部嵌套选择器，不受样式加载顺序影响。 */
main.infrastructure-dashboard :deep(.dashboard-card-layout > .dashboard-card-content) {
  height: auto;
  overflow: visible;
  scrollbar-gutter: auto;
}

/* 外扩 2px 裁切边界，避免奇数宽度下右列卡片被切掉右边框。 */
.infrastructure-dashboard :deep(.dashboard-grid) {
  box-sizing: border-box;
  width: auto;
  min-height: 0;
  margin-inline: -2px;
  padding-inline: 2px;
  overflow-x: clip;
  overflow-y: visible;
}
</style>

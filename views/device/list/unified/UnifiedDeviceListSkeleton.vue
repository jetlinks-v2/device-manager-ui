<template>
  <div class="unified-list-skeleton-container" role="status" aria-busy="true" :aria-label="t('IotDeviceDetail.common.loading')">
    <div class="unified-list-skeleton" aria-hidden="true">
      <div class="unified-list-skeleton__toolbar">
        <div class="unified-list-skeleton__statuses">
          <span v-for="item in 3" :key="item" class="unified-list-skeleton__block unified-list-skeleton__status-pill" />
        </div>
        <span class="unified-list-skeleton__block unified-list-skeleton__search" />
        <div class="unified-list-skeleton__actions">
          <span class="unified-list-skeleton__block unified-list-skeleton__btn unified-list-skeleton__btn--primary" />
          <span class="unified-list-skeleton__block unified-list-skeleton__btn" />
          <span class="unified-list-skeleton__block unified-list-skeleton__icon-btn" />
        </div>
      </div>

      <div class="unified-list-skeleton__layout">
        <aside class="unified-list-skeleton__scope">
          <div class="unified-list-skeleton__scope-tabs">
            <span class="unified-list-skeleton__block unified-list-skeleton__scope-tab" />
            <span class="unified-list-skeleton__block unified-list-skeleton__scope-tab" />
          </div>
          <div class="unified-list-skeleton__scope-shortcuts">
            <div v-for="item in 2" :key="item" class="unified-list-skeleton__scope-row">
              <span class="unified-list-skeleton__block unified-list-skeleton__scope-label" :style="{ width: item === 1 ? '62%' : '54%' }" />
              <span class="unified-list-skeleton__block unified-list-skeleton__scope-count" />
            </div>
          </div>
          <span class="unified-list-skeleton__block unified-list-skeleton__scope-search" />
          <div class="unified-list-skeleton__scope-tree">
            <div
              v-for="(node, index) in treeSkeletonNodes"
              :key="index"
              class="unified-list-skeleton__scope-row"
              :style="{ paddingInlineStart: `${node.indent}px` }"
            >
              <span class="unified-list-skeleton__block unified-list-skeleton__scope-label" :style="{ width: `${node.width}%` }" />
              <span class="unified-list-skeleton__block unified-list-skeleton__scope-count" />
            </div>
          </div>
        </aside>

        <section class="unified-list-skeleton__results">
          <div class="unified-list-skeleton__results-header">
            <span class="unified-list-skeleton__block unified-list-skeleton__total" />
            <span class="unified-list-skeleton__block unified-list-skeleton__icon-btn" />
          </div>
          <div class="unified-list-skeleton__results-body">
            <UnifiedDeviceResultsSkeleton
              :columns="skeletonColumns"
              :row-height="edgeNodes ? 88 : 72"
              :show-monitor="edgeNodes"
              :rows="6"
            />
          </div>
          <div class="unified-list-skeleton__results-footer">
            <span class="unified-list-skeleton__block unified-list-skeleton__footer-count" />
            <span class="unified-list-skeleton__block unified-list-skeleton__footer-hint" />
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { TableColumnsType } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { UnifiedDevice } from '../../../../deviceListProvider'
import UnifiedDeviceResultsSkeleton from './UnifiedDeviceResultsSkeleton.vue'

const props = withDefaults(defineProps<{ edgeNodes?: boolean }>(), {
  edgeNodes: false,
})

const { t } = useI18n()

const treeSkeletonNodes = [
  { indent: 0, width: 58 },
  { indent: 14, width: 68 },
  { indent: 14, width: 52 },
  { indent: 28, width: 60 },
  { indent: 14, width: 64 },
]

const skeletonColumns = computed<TableColumnsType<UnifiedDevice>>(() => [
  { key: 'name', width: 240 },
  { key: 'status', width: 184 },
  ...(props.edgeNodes ? [{ key: 'monitor', width: 208 }] : []),
  { key: 'product' },
  { key: 'scope', width: 184 },
  { key: 'action', width: 80 },
])
</script>

<style scoped lang="less">
.unified-list-skeleton-container {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
  container-type: inline-size;
}

.unified-list-skeleton {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
  box-sizing: border-box;
  padding: var(--space-4) var(--space-6);
  overflow: hidden;
  background: var(--bg);
}

.unified-list-skeleton__block {
  display: block;
  flex: none;
  min-width: 0;
  border-radius: var(--r-2);
  background: linear-gradient(90deg, var(--shell-control-bg) 25%, var(--bg-sunken) 50%, var(--shell-control-bg) 75%);
  background-size: 200% 100%;
  animation: unified-list-skeleton-shimmer 1.4s ease-in-out infinite;
}

.unified-list-skeleton__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  padding-bottom: var(--space-3);
}

.unified-list-skeleton__statuses {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1);
  border-radius: var(--r-pill);
  background: var(--bg-sunken);
}

.unified-list-skeleton__status-pill {
  width: 68px;
  height: 30px;
  border-radius: var(--r-pill);
}

.unified-list-skeleton__search {
  flex: 1 1 240px;
  max-width: 440px;
  height: 36px;
  border-radius: var(--r-pill);
}

.unified-list-skeleton__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-inline-start: auto;
}

.unified-list-skeleton__btn {
  width: 88px;
  height: 36px;
  border-radius: var(--r-pill);
}

.unified-list-skeleton__btn--primary {
  width: 104px;
}

.unified-list-skeleton__icon-btn {
  width: 32px;
  height: 32px;
  border-radius: 50%;
}

.unified-list-skeleton__layout {
  display: flex;
  flex: 1 1 0;
  min-width: 0;
  min-height: 0;
}

.unified-list-skeleton__scope {
  display: flex;
  flex: 0 0 248px;
  flex-direction: column;
  gap: var(--space-3);
  min-height: 0;
  padding-inline-end: var(--space-4);
  border-inline-end: 1px solid var(--line);
  box-sizing: border-box;
}

.unified-list-skeleton__scope-tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-1);
  padding: var(--space-1);
  border-radius: var(--r-pill);
  background: var(--bg-sunken);
}

.unified-list-skeleton__scope-tab {
  width: 100%;
  height: 30px;
  border-radius: var(--r-pill);
}

.unified-list-skeleton__scope-shortcuts,
.unified-list-skeleton__scope-tree {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.unified-list-skeleton__scope-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  height: 36px;
  padding-inline: var(--space-2);
  box-sizing: border-box;
}

.unified-list-skeleton__scope-label {
  height: 13px;
}

.unified-list-skeleton__scope-count {
  width: 24px;
  height: 12px;
}

.unified-list-skeleton__scope-search {
  width: 100%;
  height: 32px;
  border-radius: var(--r-pill);
}

.unified-list-skeleton__results {
  display: flex;
  flex: 1 1 0;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding-inline-start: var(--space-6);
}

.unified-list-skeleton__results-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: var(--space-3);
}

.unified-list-skeleton__total {
  width: 72px;
  height: 14px;
}

.unified-list-skeleton__results-body {
  flex: 1 1 0;
  min-height: 0;
  overflow: hidden;
}

.unified-list-skeleton__results-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 32px;
  padding-top: var(--space-3);
}

.unified-list-skeleton__footer-count {
  width: 104px;
  height: 12px;
}

.unified-list-skeleton__footer-hint {
  width: 68px;
  height: 12px;
}

@container (max-width: 768px) {
  .unified-list-skeleton {
    padding: var(--space-3) var(--space-4);
  }

  .unified-list-skeleton__scope {
    display: none;
  }

  .unified-list-skeleton__results {
    padding-inline-start: 0;
  }
}

@keyframes unified-list-skeleton-shimmer {
  to {
    background-position: -200% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .unified-list-skeleton__block {
    animation: none;
  }
}
</style>

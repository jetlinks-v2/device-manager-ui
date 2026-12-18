<template>
  <a-tabs ref="tabsRef" class="device-detail-tabs" :class="{ 'device-detail-tabs--line': variant === 'line', 'device-detail-tabs--stack-extra': stackExtra }" v-bind="$attrs">
    <template v-for="(_, name) in $slots" #[name]="slotProps">
      <slot :name="name" v-bind="slotProps || {}" />
    </template>
  </a-tabs>
</template>

<script setup lang="ts">
import { computed, onUpdated, ref, type ComponentPublicInstance } from 'vue'
import { useResizeObserver } from '@vueuse/core'
defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{ variant?: 'surface' | 'line' }>(), { variant: 'surface' })
const tabsRef = ref<ComponentPublicInstance>()
const stackExtra = ref(false)
const nav = computed<HTMLElement | undefined>(() => tabsRef.value?.$el?.querySelector(':scope > .ant-tabs-nav'))
const navList = computed(() => nav.value?.querySelector<HTMLElement>('.ant-tabs-nav-list'))
const navExtra = computed(() => nav.value?.querySelector<HTMLElement>('.ant-tabs-extra-content'))

// 根据完整标签和操作的实际宽度换行，语言与容器变化不依赖固定断点。
function measureExtra() {
  const element = nav.value
  const list = element?.querySelector<HTMLElement>('.ant-tabs-nav-list')
  const extra = element?.querySelector<HTMLElement>('.ant-tabs-extra-content')
  if (props.variant !== 'line' || !element || !list || !extra) {
    stackExtra.value = false
    return
  }
  const style = getComputedStyle(element)
  const available = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  stackExtra.value = list.scrollWidth + extra.scrollWidth > available
}
useResizeObserver([nav, navList, navExtra], measureExtra)
onUpdated(measureExtra)
</script>

<style scoped lang="less">
.device-detail-tabs {
  min-width: 0;
  :deep(> .ant-tabs-nav) {
    margin-bottom: var(--space-3);
    padding: var(--space-1);
    border-radius: var(--r-2);
    background: var(--jet-theme-bg-layout);
    &::before { border: 0; }
    .ant-tabs-nav-list { gap: var(--space-1); }
    .ant-tabs-tab {
      margin: 0;
      padding: var(--space-1) var(--space-3);
      border: 0;
      border-radius: var(--r-1);
      background: transparent;
    }
    .ant-tabs-tab-active {
      background: var(--jet-theme-bg-container);
      .ant-tabs-tab-btn { color: var(--jet-theme-primary); }
    }
    .ant-tabs-tab-btn { display: inline-flex; align-items: center; gap: var(--space-2); }
    .ant-tabs-tab-btn > .anticon { margin: 0; font-size: var(--fs-14); }
    .ant-tabs-ink-bar { display: none; }
    .ant-tabs-extra-content { padding-inline: var(--space-2); }
  }
}
.device-detail-tabs--line {
  :deep(> .ant-tabs-nav) {
    padding: 0;
    border-radius: 0;
    background: transparent;
    &::before { border-bottom: 1px solid var(--line); }
    .ant-tabs-nav-list { gap: var(--space-4); }
    .ant-tabs-tab { padding: var(--space-3) 0; border-radius: 0; }
    .ant-tabs-tab-active { background: transparent; }
    .ant-tabs-ink-bar { display: block; height: 2px; }
  }
}
.device-detail-tabs--stack-extra {
  :deep(> .ant-tabs-nav) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: stretch;
    .ant-tabs-nav-wrap { min-width: 0; border-bottom: 1px solid var(--line); }
    .ant-tabs-nav-operations { border-bottom: 1px solid var(--line); }
    .ant-tabs-extra-content {
      grid-column: 1 / -1;
      justify-self: end;
      padding-block: var(--space-2);
    }
  }
}
</style>

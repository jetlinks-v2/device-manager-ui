<template>
  <!-- 标题栏：对齐 device-detail-name-wrap + device-detail-meta（名称/状态一行，ID/产品第二行） -->
  <div v-if="mode === 'title'" class="ddb-fb ddb-fb--title">
    <div class="ddb-fb__spine ddb-fb__spine--title" aria-hidden="true" />
    <div class="ddb-fb__title-main">
      <div class="ddb-fb__title-block">
        <!-- 第一行：头像 + 设备名 + 编辑占位 + 状态（同 .device-detail-name-wrap） -->
        <div class="ddb-fb__name-row">
          <div class="ddb-sk ddb-sk--avatar" />
          <div class="ddb-sk ddb-sk--name" />
          <div class="ddb-sk ddb-sk--edit-btn" />
          <span class="ddb-fb__sep" aria-hidden="true">·</span>
          <div class="ddb-sk ddb-sk--status" />
        </div>
        <!-- 第二行：ID 标签 + 设备 ID + 产品（同 .device-detail-meta，12px / line-height 1.35） -->
        <div class="ddb-fb__meta-row">
          <div class="ddb-sk ddb-sk--meta-label" />
          <div class="ddb-sk ddb-sk--meta-id" />
          <span class="ddb-fb__sep" aria-hidden="true">·</span>
          <div class="ddb-sk ddb-sk--meta-product" />
        </div>
      </div>
    </div>
  </div>

  <!-- 内容区：对齐「运行状态」.property-box — 左 200px 搜索+纵向 Tab，右为筛选+卡片栅格 -->
  <div v-else class="ddb-fb ddb-fb--page">
    <div class="ddb-fb__run-left">
      <div class="ddb-sk ddb-sk--search" />
      <div class="ddb-fb__run-tabs" aria-hidden="true">
        <div
          v-for="i in 6"
          :key="'tab' + i"
          class="ddb-fb__run-tab-row"
          :class="{ 'is-active': i === 1 }"
        >
          <div
            class="ddb-sk ddb-sk--tab-line"
            :style="{ width: tabLineWidths[i - 1] + '%' }"
          />
        </div>
      </div>
    </div>
    <div class="ddb-fb__run-right">
      <div class="ddb-fb__run-toolbar">
        <div class="ddb-sk ddb-sk--segment" />
        <div class="ddb-sk ddb-sk--search-wide" />
      </div>
      <div class="ddb-fb__run-grid">
        <div v-for="i in 8" :key="'c' + i" class="ddb-fb__run-card">
          <div class="ddb-sk ddb-sk--line ddb-sk--w-70" />
          <div class="ddb-sk ddb-sk--line" />
          <div class="ddb-sk ddb-sk--line ddb-sk--w-50" />
          <div class="ddb-fb__run-card-foot">
            <div class="ddb-sk ddb-sk--pill-sm" />
            <div class="ddb-sk ddb-sk--pill-sm" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    /** title：页头标题区骨架；page：与运行状态 Tab 同构的左右分栏骨架 */
    mode?: 'title' | 'page'
  }>(),
  {
    mode: 'page'
  }
)

/** 左侧纵向 Tab 文案区宽度变化，贴近真实 Tab 标签长短 */
const tabLineWidths = [78, 62, 88, 55, 70, 48]
</script>

<style scoped lang="less" src="./DeviceDetailFishboneSkeleton.less"></style>

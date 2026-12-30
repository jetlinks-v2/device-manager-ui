<template>
  <SplitterPane class="iot-device-scope" :scroll="false" :padding="0" :aria-label="$t(edgeNodes ? 'UnifiedDeviceList.gatewayScope' : 'IotDeviceList.scope.aria')" :aria-busy="loading || countsLoading || undefined">
    <template #header>
    <a-segmented v-model:value="scopeType" block class="iot-device-scope__tabs" :options="scopeOptions">
      <template #label="{ payload }">
        <span class="iot-device-scope__tab">
          <AIcon :type="payload.icon" />
          <AutoFitText :text="payload.title" />
        </span>
      </template>
    </a-segmented>
    <slot name="header-action" />
    </template>
    <div class="iot-device-scope__body">
      <nav class="iot-device-scope__shortcuts" :aria-label="$t(edgeNodes ? 'UnifiedDeviceList.gatewayScope' : 'IotDeviceList.scope.aria')">
        <a-button v-for="item in quickScopes" :key="item.key" type="text" block class="iot-device-scope__shortcut" :class="{ 'is-selected': activeId === item.key, 'is-zero': item.count === 0 && !countsLoading && !countsError }" :aria-pressed="activeId === item.key" @click="chooseScope(item.key)">
          <IotTreeNodeRow :count="countValue(item.count)" :count-loading="countsLoading" :count-error="countsError">
            <template #icon><AIcon :type="item.icon" /></template>
            <template #label><AutoFitText :text="item.title" /></template>
          </IotTreeNodeRow>
        </a-button>
      </nav>
      <a-alert v-if="loadError && hasData" type="error" :message="$t('UnifiedDeviceList.scopeLoadFailed')">
        <template #action><a-button size="small" @click="$emit('retry')">{{ $t('UnifiedDeviceList.retry') }}</a-button></template>
      </a-alert>
        <div v-if="loading && !hasData" class="iot-device-scope__skeleton" role="status" aria-busy="true" :aria-label="$t('IotDeviceDetail.common.loading')">
          <span class="iot-device-scope__skeleton-block iot-device-scope__skeleton-search" aria-hidden="true" />
          <div class="iot-device-scope__skeleton-tree" aria-hidden="true">
            <div
              v-for="(node, index) in scopeSkeletonRows"
              :key="index"
              class="iot-device-scope__skeleton-row"
              :style="{ paddingInlineStart: `${node.indent}px` }"
            >
              <span class="iot-device-scope__skeleton-block iot-device-scope__skeleton-label" :style="{ width: `${node.width}%` }" />
              <span class="iot-device-scope__skeleton-block iot-device-scope__skeleton-count" />
            </div>
          </div>
        </div>
        <a-result v-else-if="loadError && !hasData" status="error" :title="$t('UnifiedDeviceList.loadFailed')"><template #extra><a-button @click="$emit('retry')">{{ $t('UnifiedDeviceList.retry') }}</a-button></template></a-result>
        <NavigationTree
          v-else-if="hasData"
          class="iot-device-scope__tree"
          :key="scopeType"
          searchable
          :tree-data="treeData"
          :aria-label="$t(edgeNodes ? 'UnifiedDeviceList.gatewayScope' : 'IotDeviceList.scope.aria')"
          :search-node-key="rootId"
          :search-label="searchPlaceholder"
          :search-placeholder="searchPlaceholder"
          :selected-keys="selectedKeys"
          :expanded-keys="expandedKeys"
          :draggable="canDragGroups"
          :node-draggable="canDragGroupNode"
          :allow-drop="allowGroupDrop"
          @update:expanded-keys="onExpand"
          @select="onSelect"
          @drop="handleGroupDrop"
        >
          <template #node-meta="node">
            <span class="iot-device-scope__meta">
              <span class="iot-device-scope__count" :class="{ 'is-zero': node.count === 0 && !countsLoading && !countsError }"><SkeletonText v-if="countsLoading" :width="24" /><AIcon v-else-if="countsError" type="ExclamationCircleOutlined" /><template v-else><span v-if="node.isRoot || countValue(node.count) > 0" aria-hidden="true">{{ $t(edgeNodes ? 'UnifiedDeviceList.gatewayCount' : 'IotDeviceList.scope.deviceCountShort', { count: countValue(node.count) }) }}</span><span class="iot-device-scope__count-label">{{ $t(edgeNodes ? 'UnifiedDeviceList.gatewayCount' : 'IotDeviceList.scope.deviceCountTip', { count: countValue(node.count) }) }}</span></template></span>
            </span>
          </template>
          <template v-if="scopeType === 'group' && showGroupActions" #node-suffix="node">
            <a-dropdown v-if="node.group" :trigger="['click']">
              <a-tooltip :title="$t('IotDeviceList.scope.groupActions', { name: node.group.name })">
                <a-button type="text" size="small" class="iot-device-scope__action" :disabled="actionBusy" :aria-label="$t('IotDeviceList.scope.groupActions', { name: node.group.name })" @click.stop><AIcon type="EllipsisOutlined" aria-hidden="true" /></a-button>
              </a-tooltip>
              <template #overlay><IotDeviceGroupNodeMenu :group="node.group" :disabled="actionBusy" :permissions="groupPermissions" @action="action => handleGroupAction(action, node.group)" /></template>
            </a-dropdown>
          </template>
          <template v-if="scopeType === 'group' && showGroupActions" #node-menu="node"><IotDeviceGroupNodeMenu :group="node.group" :disabled="actionBusy" :permissions="groupPermissions" @action="action => handleGroupAction(action, node.group)" /></template>
          <template v-if="scopeType === 'group' && showGroupActions" #root-menu><IotDeviceGroupNodeMenu :disabled="actionBusy" :permissions="groupPermissions" @action="handleGroupAction" /></template>
          <template #empty><CloudEmpty :description="$t('IotDeviceList.scope.noMatches')" /></template>
        </NavigationTree>
      <div v-else-if="!loading && !loadError" class="iot-device-scope__empty">
        <CloudEmpty :description="$t(scopeType === 'area' ? 'IotDeviceList.scope.emptyAreas' : 'IotDeviceList.scope.emptyGroups')" :image-style="{ height: '60px' }">
          <template v-if="scopeType === 'area' && areaManagementCode">
            <p class="iot-device-scope__empty-hint">{{ $t('IotDeviceList.scope.areaManagementHint') }}</p>
            <a-button type="link" @click="openAreaManagement">{{ $t('IotDeviceList.scope.goAreaManagement') }}<AIcon type="ArrowRightOutlined" aria-hidden="true" /></a-button>
          </template>
          <template v-else-if="scopeType === 'group' && showGroupActions">
            <p class="iot-device-scope__empty-hint">{{ $t('IotDeviceList.scope.groupCreateHint') }}</p>
            <j-permission-button type="link" :has-permission="groupPermissions.add" :disabled="actionBusy" @click="$emit('create-group')">{{ $t('IotDeviceList.scope.createRootGroup') }}</j-permission-button>
          </template>
        </CloudEmpty>
      </div>
    </div>
    <template v-if="hasData && scopeType === 'group' && showGroupActions" #footer>
      <j-permission-button class="iot-device-scope__create-group" :has-permission="groupPermissions.add" :disabled="actionBusy" block @click="$emit('create-group')">
        <template #icon><AIcon type="PlusOutlined" /></template>
        <AutoFitText :text="$t('IotDeviceList.scope.createRootGroup')" />
      </j-permission-button>
    </template>
  </SplitterPane>
</template>

<script setup lang="ts">
import SkeletonText from '@jetlinks-web-core/components/SkeletonText'
import { computed } from 'vue'
import type { TreeProps } from 'ant-design-vue'
import { useRoute } from 'vue-router'
import { useAuthStore, useMenuStore } from '@jetlinks-web-core/store'
import type { DeviceGroup } from '@device-manager-ui/api/deviceGroup'
import { AutoFitText, NavigationTree, SplitterPane } from '@jetlinks-web-core/components'
import IotTreeNodeRow from '@device-manager-ui/components/IotTreeNodeRow.vue'
import IotDeviceGroupNodeMenu from './IotDeviceGroupNodeMenu.vue'
import { resolveGroupDrop, type GroupMoveIntent, type GroupTreeAction } from '../hooks/iotDeviceGroupTreeInteractions'
import { useIotDeviceScopeSidebar } from '../hooks/useIotDeviceScopeSidebar'

interface IotDeviceScopeSidebarProps {
  edgeNodes?: boolean
  // 仅消费范围筛选的页面可关闭管理入口；设备页默认保留分组操作。
  showGroupActions?: boolean
  canAddGroup?: boolean
  canUpdateGroup?: boolean
  canDeleteGroup?: boolean
  // 未装配空间服务时隐藏区域范围，避免生成依赖 space-bind term 的查询。
  showArea?: boolean
  loading?: boolean
  countsLoading?: boolean
  countsError?: boolean
  loadError?: boolean
  actionBusy?: boolean
  activeType: 'area' | 'group'
  activeId: string
  areas: { id: string; name: string; parentId?: string }[]
  groups: DeviceGroup[]
  totalDeviceCount: number
  areaDeviceCounts: Record<string, number>
  groupDeviceCounts: Record<string, number>
  unboundAreaDeviceCount: number
  unassignedGroupDeviceCount: number
  boundAreaDeviceCount?: number
  assignedGroupDeviceCount?: number
}

const props = withDefaults(defineProps<IotDeviceScopeSidebarProps>(), {
  showGroupActions: true,
  canAddGroup: false,
  canUpdateGroup: false,
  canDeleteGroup: false,
  showArea: true,
})
const emit = defineEmits<{
  (event: 'retry'): void
  (event: 'change', value: { type: 'area' | 'group'; id: string }): void
  (event: 'create-group'): void
  (event: 'create-child-group', group: DeviceGroup): void
  (event: 'edit-group', group: DeviceGroup): void
  (event: 'delete-group', group: DeviceGroup): void
  (event: 'move-group', intent: GroupMoveIntent): void
}>()
const { scopeType, scopeOptions, searchPlaceholder, rootId, hasData, quickScopes, treeData, expandedKeys, onExpand, selectedKeys, chooseScope, onSelect, countValue } =
  useIotDeviceScopeSidebar(props, (scope) => emit('change', scope))
const scopeSkeletonRows = [
  { indent: 0, width: 58 },
  { indent: 14, width: 66 },
  { indent: 14, width: 52 },
  { indent: 28, width: 60 },
  { indent: 14, width: 64 },
]
const route = useRoute()
const menu = useMenuStore()
const auth = useAuthStore()
const groupPermissions = computed(() => ({
  add: props.showGroupActions !== false && props.canAddGroup,
  update: props.showGroupActions !== false && props.canUpdateGroup,
  delete: props.showGroupActions !== false && props.canDeleteGroup,
}))
const canDragGroups = computed(() => scopeType.value === 'group' && groupPermissions.value.update && !props.actionBusy)
const canDragGroupNode = (node: NonNullable<TreeProps['treeData']>[number]) => Boolean(node.group)
const allowGroupDrop: NonNullable<TreeProps['allowDrop']> = ({ dragNode, dropNode, dropPosition }) => canDragGroups.value && Boolean(resolveGroupDrop(props.groups, String(dragNode.key), dropNode.isRoot ? undefined : String(dropNode.key), dropPosition, Boolean(dropNode.expanded)))
const handleGroupDrop: NonNullable<TreeProps['onDrop']> = (info) => {
  if (!canDragGroups.value || !info.node.pos) return
  const position = info.dropPosition - Number(info.node.pos.split('-').at(-1))
  const intent = resolveGroupDrop(props.groups, String(info.dragNode.key), info.node.isRoot ? undefined : String(info.node.key), position, Boolean(info.node.expanded))
  if (intent) emit('move-group', intent)
}
function handleGroupAction(action: GroupTreeAction, group?: DeviceGroup) {
  if (props.actionBusy) return
  if (action === 'create-root' && groupPermissions.value.add) emit('create-group')
  else if (group && action === 'create-child' && groupPermissions.value.add) emit('create-child-group', group)
  else if (group && action === 'edit' && groupPermissions.value.update) emit('edit-group', group)
  else if (group && action === 'delete' && groupPermissions.value.delete) emit('delete-group', group)
}
const areaManagementCode = computed(() => {
  const codes = route.params.projectId
    ? ['project/space/Situation', 'space/Situation', 'project/space/AreaManagement', 'space/AreaManagement']
    : ['space/Situation', 'project/space/Situation', 'space/AreaManagement', 'project/space/AreaManagement']
  return codes.find(code => menu.hasMenu(code) && auth.hasPermission(`${code}:view`))
})
function openAreaManagement() { if (areaManagementCode.value) void menu.jumpPage(areaManagementCode.value) }
</script>

<style scoped>
.iot-device-scope {
  --iot-device-scope-pad-start: 12px;
  --iot-device-scope-pad-end: 12px;
  --splitter-pane-header-padding: 0 var(--iot-device-scope-pad-end) 12px var(--iot-device-scope-pad-start);
  --splitter-pane-footer-padding: 12px var(--iot-device-scope-pad-end) 0 var(--iot-device-scope-pad-start);
  --iot-device-scope-row-height: 36px;
  min-height: 0;
  height: 100%;
  overflow: hidden;
}

.iot-device-scope :deep(header.splitter-pane__row .splitter-pane__row-content) {
  flex-wrap: nowrap;
  gap: 6px;
}

.iot-device-scope__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-height: 0;
  flex: 1;
}

.iot-device-scope__tabs.ant-segmented {
  --jet-segmented-control-height: 36px;
  flex: 1 1 auto;
  min-width: 0;
}

.iot-device-scope__shortcuts {
  display: grid;
  width: 100%;
  gap: 2px;
  flex-shrink: 0;
  box-sizing: border-box;
  padding: 0 var(--iot-device-scope-pad-end) 8px var(--iot-device-scope-pad-start);
}

.iot-device-scope__shortcut.ant-btn.ant-btn-text.ant-btn-block {
  display: block;
  height: var(--iot-device-scope-row-height);
  padding-inline: var(--space-3, 12px);
  border-radius: var(--r-pill, 999px);
  text-align: start;
}

.iot-device-scope__shortcut.is-selected,
.iot-device-scope .iot-device-scope__shortcuts .iot-device-scope__shortcut.ant-btn.ant-btn-text.ant-btn-block.is-selected:is(:hover, :active) {
  color: var(--shell-ink-1, #1f2329);
  font-weight: 600;
  background: var(--shell-tree-selected-bg, #eff0f1);
}

.iot-device-scope__shortcut.is-selected :deep(.iot-tree-node-row__icon),
.iot-device-scope__shortcut.is-selected :deep(.iot-tree-node-row__count) {
  color: var(--shell-ink-2, #4e5969);
}

.iot-device-scope__shortcut :deep(.iot-tree-node-row) { width: 100%; font-variant-numeric: tabular-nums; }
.iot-device-scope__shortcut:not(.is-selected) :deep(.iot-tree-node-row__icon) { color: var(--jet-theme-text-secondary); }

.iot-device-scope__tree, .iot-device-scope__empty { margin-inline: var(--iot-device-scope-pad-start) var(--iot-device-scope-pad-end); }
.iot-device-scope__empty { display: flex; flex: 1; min-height: 0; align-items: center; }
.iot-device-scope__empty-hint { margin: var(--space-2) 0; color: var(--jet-theme-text-secondary); font-size: var(--fs-12); }
.iot-device-scope__meta, .iot-device-scope__count { display: inline-flex; align-items: center; justify-content: center; min-width: 24px; }
.iot-device-scope__count { white-space: nowrap; font-variant-numeric: tabular-nums; }
.iot-device-scope__shortcut.is-zero :deep(.iot-tree-node-row__count),
.iot-device-scope__count.is-zero { color: var(--shell-btn-disabled-ink, #c9cdd4); }
.iot-device-scope__skeleton {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-inline: var(--iot-device-scope-pad-start) var(--iot-device-scope-pad-end);
}
.iot-device-scope__skeleton-block {
  display: block;
  flex: none;
  border-radius: var(--r-2);
  background: linear-gradient(90deg, var(--shell-control-bg) 25%, var(--bg-sunken) 50%, var(--shell-control-bg) 75%);
  background-size: 200% 100%;
  animation: iot-device-scope-skeleton-shimmer 1.4s ease-in-out infinite;
}
.iot-device-scope__skeleton-search {
  width: 100%;
  height: 32px;
  border-radius: var(--r-pill);
}
.iot-device-scope__skeleton-tree {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.iot-device-scope__skeleton-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  height: var(--iot-device-scope-row-height);
  padding-inline: var(--space-2);
  box-sizing: border-box;
}
.iot-device-scope__skeleton-label { height: 13px; }
.iot-device-scope__skeleton-count { width: 24px; height: 12px; }
@keyframes iot-device-scope-skeleton-shimmer {
  to { background-position: -200% 0; }
}
@media (prefers-reduced-motion: reduce) {
  .iot-device-scope__skeleton-block { animation: none; }
}
.iot-device-scope__count-label { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.iot-device-scope__action { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; }

@media (pointer: coarse), (max-width: 767px) {
  .iot-device-scope { --iot-device-scope-row-height: 44px; }
  .iot-device-scope__tree :deep(.jet-tree) { --tree-row-height: 44px; }
  .iot-device-scope__tabs.ant-segmented { --jet-segmented-control-height: 52px; }
}

.iot-device-scope__create-group {
  display: flex;
  align-items: center;
  margin-top: 0;
  margin-inline: 0;
  width: 100%;
}

.iot-device-scope__tab {
	display: flex;
	min-width: 0;
	max-width: 100%;
	align-items: center;
	justify-content: center;
	gap: var(--space-1);
}

.iot-device-scope__tab :deep(.anticon) {
	font-size: var(--fs-14);
	flex-shrink: 0;
}
</style>

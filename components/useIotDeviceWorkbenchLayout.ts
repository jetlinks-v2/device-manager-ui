/**
 * 布局会话独占当前实例的组件列表、抽屉、页签和页面草稿。视图通过 v-model 写开关与选中项，
 * 编辑事件由下方动作合并，保存只更新反馈，不持久化，也不按刷新选项启动定时器。
 * 切换数据项目或 KeepAlive 停用时保留布局，恢复沿用原草稿。没有异步结果或订阅，
 * 组件卸载由 Vue 释放计算属性，新实例重新创建配置，互不共享数组和嵌套配置。
 */
import { computed, reactive, ref } from 'vue'
import {
  createWorkbenchConfig,
  type DashboardViewKey, type DashboardWidget, type DashboardWidgetPatch,
  type PageSettings, type WidgetKind, type WorkbenchTranslate,
} from '../utils/iotDeviceWorkbench'

export function useIotDeviceWorkbenchLayout($t: WorkbenchTranslate) {
  const { createWidget, dashboardViewWidgets, ...options } = createWorkbenchConfig($t)
  const { dashboardViews } = options
  const editMode = ref(false)
  const fullscreen = ref(false)
  const selectedWidgetId = ref('widget-online-trend')
  const componentPanelOpen = ref(false)
  const componentPanelMode = ref<'components' | 'settings'>('components')
  const activeDashboardView = ref<DashboardViewKey>('ops')
  const layoutFeedback = ref('')
  const floatToolsOpen = ref(false)
  const floatMenuOpen = ref(false)

  const pageSettings = reactive<PageSettings>({
    name: $t('IotWorkbench.settings.defaultName'),
    refresh: $t('IotWorkbench.option.refresh.30s'),
    density: 'comfortable',
    scope: 'personal',
  })

  const activeWidgets = ref<DashboardWidget[]>([
    createWidget('online-trend', 'widget-online-trend'),
    createWidget('status-distribution', 'widget-status-distribution'),
    createWidget('alarm-trend', 'widget-alarm-trend'),
    createWidget('alert-top', 'widget-alert-top'),
    createWidget('alert-rank', 'widget-alert-rank'),
    createWidget('command-success', 'widget-command-success'),
  ])
  let nextId = 0
  const dashboardViewOptions = computed(() => dashboardViews.map((view) => ({
    value: view.key,
    label: view.label,
  })))

  const activeDashboardViewMeta = computed(() => {
    return dashboardViews.find((view) => view.key === activeDashboardView.value) ?? dashboardViews[0]
  })

  const activeDashboardWidgets = computed(() => {
    const enabledKinds = new Set(dashboardViewWidgets[activeDashboardView.value])
    return activeWidgets.value.filter((widget) => enabledKinds.has(widget.kind))
  })

  const selectedWidget = computed(() => activeWidgets.value.find((widget) => widget.id === selectedWidgetId.value) ?? null)
  const componentPanelTitle = computed(() => {
    if (componentPanelMode.value === 'settings') return pageSettings.name
    return selectedWidget.value ? selectedWidget.value.title : $t('IotWorkbench.drawer.add')
  })

  // 草稿 ID 只在本实例内使用，连续增删即使同毫秒也不能覆盖另一组件。
  function addWidget(kind: WidgetKind) {
    const widget = createWidget(kind, `${kind}-${++nextId}`)
    activeWidgets.value = [...activeWidgets.value, widget]
    selectedWidgetId.value = widget.id
    layoutFeedback.value = $t('IotWorkbench.feedback.added')
    editMode.value = true
  }

  function removeWidget(widgetId: string) {
    activeWidgets.value = activeWidgets.value.filter((widget) => widget.id !== widgetId)
    selectedWidgetId.value = activeWidgets.value[0]?.id ?? ''
    layoutFeedback.value = $t('IotWorkbench.feedback.removed')
  }

  function updateWidget(widgetId: string, patch: DashboardWidgetPatch) {
    activeWidgets.value = activeWidgets.value.map((widget) => {
      if (widget.id !== widgetId) return widget
      return {
        ...widget,
        ...patch,
        config: {
          ...widget.config,
          ...(patch.config ?? {}),
        },
      }
    })
  }

  function selectWidget(widgetId: string) {
    selectedWidgetId.value = widgetId
    componentPanelMode.value = 'components'
    componentPanelOpen.value = true
  }

  function openComponentPanel(widgetId?: string) {
    if (widgetId) selectedWidgetId.value = widgetId
    editMode.value = true
    componentPanelMode.value = 'components'
    componentPanelOpen.value = true
    floatMenuOpen.value = false
  }

  function openPageSettings() {
    componentPanelMode.value = 'settings'
    componentPanelOpen.value = true
    floatMenuOpen.value = false
  }

  function saveLayout(scope: 'personal' | 'team') {
    layoutFeedback.value = scope === 'personal'
      ? $t('IotWorkbench.feedback.personalSaved')
      : $t('IotWorkbench.feedback.teamSaved')
  }

  function updatePageSettings(patch: Partial<PageSettings>) {
    Object.assign(pageSettings, patch)
  }

  return {
    ...options,
    editMode, fullscreen, selectedWidgetId, componentPanelOpen, componentPanelMode,
    activeDashboardView, layoutFeedback, floatToolsOpen, floatMenuOpen, pageSettings,
    dashboardViewOptions, activeDashboardViewMeta, activeDashboardWidgets, activeWidgets,
    selectedWidget, componentPanelTitle, addWidget, removeWidget, updateWidget, selectWidget,
    openComponentPanel, openPageSettings, saveLayout, updatePageSettings,
  }
}

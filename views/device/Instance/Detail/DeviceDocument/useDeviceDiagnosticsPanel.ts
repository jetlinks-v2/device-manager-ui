import dayjs from 'dayjs'
import { computed, nextTick, ref, watch } from 'vue'
import { until } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useRouter, type RouteLocationNormalizedLoaded } from 'vue-router'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { useAIStore } from '@jetlinks-web-core/store/ai'
import {
  clearAiAgentHandoff, readAiAgentHandoff, resolveAiAgentConversationHandoffKey, saveAiAgentHandoff,
} from '@jetlinks-web-core/layout/components/AiChat/agentHandoff'
import { DEVICE_DETAIL_AGENT_CLIENT_ID, DEVICE_AGENT_SUBJECT_TYPE } from '../../../list/agent/useDeviceDetailAgent'
import { buildIotDeviceDetailPath, resolveIotProjectId } from '../../../list/hooks/useIotDeviceRouting'
import { diagnosticQuestion, type DiagnosticSnapshot } from './deviceDiagnostics'

const agentReadyTimeout = 15_000

function isDeviceAgentRoute(route: Pick<RouteLocationNormalizedLoaded, 'meta' | 'params'>, deviceId: string) {
  return route.meta.pageAgentClientId === DEVICE_DETAIL_AGENT_CLIENT_ID
    && (route.params.deviceId ?? route.params.gatewayId ?? route.params.id) === deviceId
}

export function useDeviceDiagnosticsPanel() {
  const { t } = useI18n()
  const router = useRouter()
  const ai = useAIStore()
  const available = computed(() => ai.aiAgentSupported !== false)
  const requestVersion = ref(0)
  let activeDiagnosticHandoff: {
    target: { clientId: string; subjectType: string; subjectId: string; scopeKey: string }
    handoffKey: string
    id?: string
    destinationPath: string
    destinationFullPath: string
    landed: boolean
  } | undefined
  const warnUnavailable = () => onlyMessage(t('DeviceDiagnostics.unavailable'), 'warning')

  const clearActiveDiagnosticHandoff = (closeDrawer = false) => {
    const active = activeDiagnosticHandoff
    if (!active) return
    if (active.id && readAiAgentHandoff({ ...active.target, handoffKey: active.handoffKey })?.id === active.id) {
      clearAiAgentHandoff({ ...active.target, handoffKey: active.handoffKey })
    }
    activeDiagnosticHandoff = undefined
    if (closeDrawer && ai.activeClientId === DEVICE_DETAIL_AGENT_CLIENT_ID) ai.setDrawer(false)
  }

  // 诊断只负责打开当前页面的一次预填。切换详情页签或离开设备页后，不能再把上一次诊断自动重放。
  watch(() => router.currentRoute.value.fullPath, fullPath => {
    const active = activeDiagnosticHandoff
    if (!active?.landed || fullPath === active.destinationFullPath) return
    clearActiveDiagnosticHandoff(true)
  }, { flush: 'sync' })

  function hasReadyAgent(deviceId: string, scopeKey: string) {
    return available.value && !ai.pendingClientId && ai.activeClientId === DEVICE_DETAIL_AGENT_CLIENT_ID
      && ai.showAiButton && ai.agentList.length > 0 && ai.parameters?.subjectType === DEVICE_AGENT_SUBJECT_TYPE
      && ai.parameters?.subjectId === deviceId && ai.parameters?.projectId === scopeKey
  }

  function canDiagnoseDevice(deviceId: string) {
    const route = router.currentRoute.value
    return Boolean(deviceId) && isDeviceAgentRoute(route, deviceId) && hasReadyAgent(deviceId, resolveIotProjectId(route))
  }

  async function open(snapshot: DiagnosticSnapshot) {
    if (!snapshot.deviceId) return
    if (!available.value) { warnUnavailable(); return }
    const version = ++requestVersion.value
    const current = router.currentRoute.value
    const inDevice = isDeviceAgentRoute(current, snapshot.deviceId)
    const destination = inDevice ? current : router.resolve(buildIotDeviceDetailPath(
      resolveIotProjectId(current), snapshot.deviceId, undefined, current,
    ))
    if (!isDeviceAgentRoute(destination, snapshot.deviceId)) { warnUnavailable(); return }

    // 只向目标页面的助手交接：来源页的路由参数可能表示另一个对象。
    const scopeKey = resolveIotProjectId(destination)
    const target = { clientId: DEVICE_DETAIL_AGENT_CLIENT_ID, subjectType: DEVICE_AGENT_SUBJECT_TYPE,
      subjectId: snapshot.deviceId, subjectName: snapshot.deviceName, scopeKey }
    const question = diagnosticQuestion(snapshot, t)
    const time = snapshot.time == null ? '' : dayjs(snapshot.time).format('YYYY-MM-DD HH:mm:ss')
    const details = [time && t('DeviceDiagnostics.snapshotTime', { time }), snapshot.recordId && t('DeviceDiagnostics.recordId', { id: snapshot.recordId }), snapshot.detail]
      .filter(Boolean).join(' · ')
    const handoffKey = resolveAiAgentConversationHandoffKey(target)
    if (!saveAiAgentHandoff({ ...target, handoffKey, preserveDraft: true,
      source: 'device-diagnostics', autoOpen: false, prompt: [question, details].filter(Boolean).join('\n'),
    })) { warnUnavailable(); return }
    const handoffTarget = { ...target, handoffKey }
    const handoffId = readAiAgentHandoff(handoffTarget)?.id
    activeDiagnosticHandoff = {
      target,
      handoffKey,
      id: handoffId,
      destinationPath: destination.path,
      destinationFullPath: destination.fullPath,
      landed: false,
    }
    const discard = () => {
      if (activeDiagnosticHandoff?.id === handoffId) activeDiagnosticHandoff = undefined
      if (handoffId && readAiAgentHandoff(handoffTarget)?.id === handoffId) clearAiAgentHandoff(handoffTarget)
    }

    const fail = () => {
      discard()
      if (requestVersion.value === version) warnUnavailable()
    }
    const onDestination = () => router.currentRoute.value.path === destination.path
      && resolveIotProjectId(router.currentRoute.value) === scopeKey
    if (!inDevice) {
      try {
        if (await router.push(destination.fullPath)) { fail(); return }
      } catch {
        fail()
        return
      }
      await nextTick()
      if (!onDestination()) { fail(); return }
    }

    // 部署查询期间 Store 可能还没有主体参数。等查询结束后再严格核对设备和作用域。
    if (onDestination() && ai.pendingClientId === target.clientId) {
      await until(() => requestVersion.value !== version || !onDestination() || ai.pendingClientId !== target.clientId)
        .toBe(true, { timeout: agentReadyTimeout })
    }
    if (requestVersion.value !== version || !onDestination()) { discard(); return }
    if (hasReadyAgent(target.subjectId, scopeKey)) {
      if (activeDiagnosticHandoff?.id === handoffId) activeDiagnosticHandoff.landed = true
      if (!ai.showAiDrawer) ai.setDrawer(true)
      return
    }
    fail()
  }
  return { open, available, canDiagnoseDevice }
}

import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { hasCommandSupport } from '@jetlinks-web-core/api/commandSupports'
import { useUserStore } from '@jetlinks-web-core/store/user'
import { getRequestBaseApi } from '@jetlinks-web-core/utils/request-context'

const METRIC_CONFIG_SERVICE = 'ruleService:metricConfig'
const pendingProbes = new Map<string, Promise<boolean>>()

/** Share concurrent probes, not results: a new visit can pick up changed capabilities or recover from a failure. */
function probe(scope: string) {
  const pending = pendingProbes.get(scope)
  if (pending) return pending
  const request = hasCommandSupport(METRIC_CONFIG_SERVICE)
    .catch(() => false)
    .finally(() => pendingProbes.delete(scope))
  pendingProbes.set(scope, request)
  return request
}

/** The management command service and metric HTTP routes share a switch. A false result can also mean no visible commands. */
export function useMetricSupport(enabled: () => boolean = () => true) {
  const user = useUserStore(), route = useRoute()
  const supported = ref(false)
  const scope = computed(() => {
    if (!enabled() || !user.userInfo.id) return ''
    void route?.fullPath // Re-evaluate the API target when the project route changes.
    return JSON.stringify([getRequestBaseApi(), user.userInfo.id])
  })
  watch(scope, (key, _previous, onCleanup) => {
    supported.value = false
    if (!key) return
    let current = true
    onCleanup(() => { current = false })
    void probe(key).then(result => {
      if (current) supported.value = result
    })
  }, { immediate: true, flush: 'sync' })
  return supported
}

import { computed, onMounted, shallowRef } from 'vue'
import { getPropertyUnitDictionary } from '../propertyUnits.service'
import type { PropertyUnitSymbols } from '../utils'

// 只发布平台级单位符号。页面和卡片订阅读取同一快照，不在共享状态中保存组件、项目或设备引用。
const symbols = shallowRef<PropertyUnitSymbols>(new Map())
export const propertyUnitSymbols = computed(() => symbols.value)
let latest: ReturnType<typeof getPropertyUnitDictionary>

/** 同一请求只发布一次。显式刷新使早先结果失效，失败保留上次可用字典，首次失败回显物模型原值。 */
export function loadPropertyUnits(refresh = false) {
  const request = getPropertyUnitDictionary(refresh)
  if (latest !== request) {
    latest = request
    void request.then(result => {
      if (latest === request && result) symbols.value = result
    })
  }
  return request
}

/**
 * 页面挂载时确保加载，主动刷新时开启新一代。只有上面的发布函数写入快照。
 * 字典跨页面复用，停用或卸载无需取消其他页面共享的请求，Vue 随宿主销毁释放渲染订阅。
 */
export function usePropertyUnits() {
  onMounted(() => { void loadPropertyUnits() })
  return { symbols: propertyUnitSymbols, refresh: () => loadPropertyUnits(true) }
}

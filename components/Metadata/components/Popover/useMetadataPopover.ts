import { computed, inject, onUnmounted, provide, ref, watch, type Ref } from 'vue'
import { useMask } from '../utils'
import { FULL_SCREEN, TABLE_WRAPPER } from '../../consts'

/** 每个旧弹层拥有稳定 Portal 节点，全屏切换只移动该节点，避免重建 Ant Portal 的过渡状态。 */
export function useMetadataPopover(props: { visible: boolean }, emit: {
  (event: 'ok'): void; (event: 'cancel'): void; (event: 'update:visible', visible: boolean): void
}) {
  const fullScreen = inject<Ref<boolean>>(FULL_SCREEN, ref(false)), contentRoot = ref<HTMLElement>()
  let portal: HTMLElement | undefined
  const mountPortal = (doc: Document) => {
    portal ||= doc.createElement('div')
    const host = doc.fullscreenElement || doc.body
    if (portal.parentElement !== host) host.appendChild(portal)
    return portal
  }
  const getPopupContainer = (node: HTMLElement) => mountPortal(node.ownerDocument)
  // 子级下拉沿当前弹层的堆叠层级挂载，避免仍落在详情容器的遮罩下方。
  const popupRoot = computed(() => contentRoot.value?.closest<HTMLElement>('.metadata-table-popover-warp') || portal)
  provide(TABLE_WRAPPER, popupRoot)
  const { warpClassNames, visibleChange, visible, zIndex } = useMask(props.visible, { visibleChange: value => emit('update:visible', value) })
  const cancel = () => { emit('cancel'); visibleChange(false) }
  watch(() => props.visible, visibleChange)
  watch(fullScreen, value => {
    if (!value) cancel()
    if (portal) mountPortal(portal.ownerDocument)
  })
  onUnmounted(() => { portal?.remove(); portal = undefined })
  return { contentRoot, warpClassNames, visibleChange, visible, zIndex, getPopupContainer, cancel, submit: () => emit('ok') }
}

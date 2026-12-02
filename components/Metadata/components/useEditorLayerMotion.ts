import {nextTick,onBeforeUnmount,watch,type Ref} from 'vue'

/** Animate the existing field container; controls and drafts keep their original owners. */
export function useEditorLayerMotion(active:Readonly<Ref<boolean>>,container:()=>HTMLElement|undefined){
  let animation:Animation|undefined
  let version=0
  watch(active,async()=>{
    const request=++version
    const element=container(),view=element?.ownerDocument.defaultView
    if(!element?.isConnected||!element.animate||view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return
    const height=element.getBoundingClientRect().height
    animation?.cancel()
    await nextTick()
    if(request!==version||!element.isConnected||container()!==element)return
    const next=element.getBoundingClientRect().height
    if(height===next)return
    animation=element.animate([{height:`${height}px`,overflow:'hidden'},{height:`${next}px`,overflow:'hidden'}],{duration:180,easing:'cubic-bezier(.2,0,0,1)'})
  })
  onBeforeUnmount(()=>{version++;animation?.cancel()})
}

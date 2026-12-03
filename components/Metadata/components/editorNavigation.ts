import { computed, nextTick, shallowRef, watch, type InjectionKey } from 'vue'

export type MetadataFieldFocus = 'name' | 'id' | 'valueType'

export interface MetadataEditorEntry {
  id: string
  parent?: MetadataEditorEntry
  inline?: boolean
  viewParent?: MetadataEditorEntry
  inlineTarget?: HTMLElement
  label: () => string
  element?: HTMLElement
  scrollTop?: number
  focusTarget?: 'fields'
  trigger?: HTMLElement | (()=>HTMLElement|undefined)
  validate: () => Promise<unknown>
}
export interface MetadataEditorPlacement {
  target: HTMLElement
  parent?: MetadataEditorEntry
  trigger?: HTMLElement
}

/** Navigation moves the existing editor DOM; model drafts and validation stay with the original owners. */
export function createMetadataEditorNavigation() {
  const current=shallowRef<MetadataEditorEntry>(),target=shallowRef<HTMLElement>(),anchor=shallowRef<HTMLElement>(),busy=shallowRef(false)
  const path=computed(()=>{const entries:MetadataEditorEntry[]=[];for(let entry=current.value;entry;entry=entry.parent)entries.unshift(entry);return entries})
  const viewPath=computed(()=>{const entries:MetadataEditorEntry[]=[];for(let entry=current.value;entry;entry=entry.viewParent||entry.parent)entries.unshift(entry);return entries})
  const layers=computed(()=>viewPath.value.filter(entry=>!entry.inline)),layer=computed<MetadataEditorEntry|undefined>(()=>layers.value[layers.value.length-1]),direction=shallowRef<'forward'|'back'>('forward')
  watch(layer,(next,previous)=>{
    if(previous)previous.scrollTop=target.value?.scrollTop
    let ancestor=previous
    while(ancestor&&ancestor!==next)ancestor=ancestor.viewParent||ancestor.parent
    direction.value=ancestor&&next?'back':'forward'
    void nextTick(()=>{if(layer.value===next&&next&&target.value)target.value.scrollTop=next.scrollTop||0})
  },{flush:'sync'})
  function focus() {
    const entry=current.value
    void nextTick(()=>{
      const element=entry?.element
      if(!entry||current.value!==entry||!element?.getClientRects().length)return
      ;(element.querySelector<HTMLElement>('.ant-form-item-has-error input,.ant-form-item-has-error textarea,[aria-invalid="true"]')||(entry.focusTarget==='fields'?element.querySelector<HTMLElement>('[data-metadata-fields="empty"] .metadata-field-add,[data-metadata-fields="list"] [data-field-focus="name"]'):undefined)||element.querySelector<HTMLElement>('input:not([type="hidden"]):not(:disabled),textarea:not(:disabled),select:not(:disabled)')||element.querySelector<HTMLElement>('button:not(:disabled)'))?.focus({preventScroll:true})
    })
  }
  function show(entry:MetadataEditorEntry,restoreFocus=true){current.value=entry;if(restoreFocus)focus()}
  function close(restoreFocus=true){current.value=undefined;if(restoreFocus)void nextTick(()=>anchor.value?.isConnected&&anchor.value.focus({preventScroll:true}))}
  function restoreTrigger(entry?:MetadataEditorEntry){const trigger=typeof entry?.trigger==='function'?entry.trigger():entry?.trigger;if(trigger?.isConnected)trigger.focus({preventScroll:true})}
  function back(restoreFocus=true){const entry=current.value,parent=entry?.viewParent||entry?.parent;if(parent){show(parent,restoreFocus);if(restoreFocus)void nextTick(()=>restoreTrigger(entry))}else close(restoreFocus)}
  function returnTo(entry:MetadataEditorEntry){const leaving=layers.value[layers.value.indexOf(entry)+1];show(entry);void nextTick(()=>restoreTrigger(leaving))}
  function backLayer(){const parent=layers.value[layers.value.length-2];if(parent)returnTo(parent);else close()}
  async function finish(){
    const selected=current.value,entry=layer.value||selected
    if(!entry||busy.value)return
    busy.value=true
    try{if(await entry.validate()===false){focus();return}if(current.value===selected&&layer.value===entry)backLayer()}catch{focus()}
    finally{busy.value=false}
  }
  return {current,target,anchor,busy,path,viewPath,layers,layer,direction,show,close,back,backLayer,returnTo,finish,focus}
}
export type MetadataEditorNavigation=ReturnType<typeof createMetadataEditorNavigation>
export const METADATA_EDITOR_NAVIGATION:InjectionKey<MetadataEditorNavigation>=Symbol('metadata-editor-navigation')
export const METADATA_EDITOR_PARENT:InjectionKey<MetadataEditorEntry>=Symbol('metadata-editor-parent')

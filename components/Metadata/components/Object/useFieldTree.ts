import {ref,toRaw,watch} from 'vue'
import type {MetadataItem} from '../../../../views/device/Product/typings'

export function fieldObjectType(record:MetadataItem){
  let type=record.valueType
  while(type?.type==='array')type=type.elementType
  return type?.type==='object'?type:undefined
}

export function useFieldTree(rows:()=>MetadataItem[],update:(value:MetadataItem[])=>void){
  const expanded=ref(new Set<number>())
  let keys=new WeakMap<object,number>()
  let sequence=0
  function keyFor(record:MetadataItem){const raw=toRaw(record);if(!keys.has(raw))keys.set(raw,++sequence);return keys.get(raw)!}
  let previous:MetadataItem[]=[]
  // Host echoes clone field arrays; keep the selected tree node and its editor target alive.
  watch(rows,next=>{
    const byId=new Map<string|undefined,MetadataItem|null>(),claimed=new Set<number>(),pending:number[]=[]
    for(const row of previous)byId.set(row.id,byId.has(row.id)?null:row)
    for(const row of next){const key=keys.get(toRaw(row));if(key)claimed.add(key)}
    next.forEach((row,index)=>{
      if(keys.has(toRaw(row)))return
      const match=byId.get(row.id),key=match&&keyFor(match)
      if(key&&!claimed.has(key)){keys.set(toRaw(row),key);claimed.add(key)}else pending.push(index)
    })
    for(const index of pending){const key=next.length===previous.length&&previous[index]?keyFor(previous[index]):undefined;if(key&&!claimed.has(key)){keys.set(toRaw(next[index]),key);claimed.add(key)}else keyFor(next[index])}
    previous=[...next]
  },{immediate:true,flush:'sync'})
  function children(record:MetadataItem):MetadataItem[]|undefined{const type=fieldObjectType(record);return type?type.properties||[]:undefined}
  function toggle(record:MetadataItem){const key=keyFor(record);if(expanded.value.has(key))expanded.value.delete(key);else expanded.value.add(key)}
  function replaceChildren(record:MetadataItem,value:MetadataItem[]){
    const replace=(type:MetadataItem['valueType']):MetadataItem['valueType']=>type?.type==='array'?{...type,elementType:replace(type.elementType)}:{...type,properties:value}
    update(rows().map(row=>{
      if(row!==record)return row
      const next={...row,valueType:replace(row.valueType)}
      keys.set(next,keyFor(row))
      return next
    }))
  }
  function move(index:number,event:KeyboardEvent){
    if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||!['ArrowUp','ArrowDown'].includes(event.key))return
    event.preventDefault();event.stopPropagation()
    const target=index+(event.key==='ArrowUp'?-1:1)
    if(target<0||target>=rows().length)return
    const next=[...rows()],row=next.splice(index,1)[0];next.splice(target,0,row);update(next)
  }
  function reset(){keys=new WeakMap();previous=[];expanded.value.clear()}
  return {expanded,keyFor,children,toggle,replaceChildren,move,reset}
}

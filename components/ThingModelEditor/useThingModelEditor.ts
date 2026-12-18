import {useI18n} from 'vue-i18n'
import {useThingModelEditor as useEditor} from '@jetlinks-web-core/components/Metadata/SectionEditor/useThingModelEditor'
import {deviceMetadataContext} from './context'
import type {ThingModelColumn,ThingModelContext,ThingModelItem} from './types'
export function useThingModelEditor(props:{dataSource:ThingModelItem[];columns?:ThingModelColumn[];context:ThingModelContext},emit:Parameters<typeof useEditor>[1]){
  const {t}=useI18n()
  return useEditor({get dataSource(){return props.dataSource},get columns(){return props.columns},get context(){return deviceMetadataContext(props.context,t)}},emit)
}

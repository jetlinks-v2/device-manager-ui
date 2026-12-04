import {useI18n} from 'vue-i18n'
import {useReadonlyMetadata as useReadonly} from '@jetlinks-web-core/components/Metadata/SectionEditor/useReadonlyMetadata'
import {getEventLevels} from '../../views/device/data'
import type {MetadataType} from '../../views/device/Product/typings'
export function useReadonlyMetadata(type:()=>MetadataType|undefined){
  const {t}=useI18n()
  return useReadonly(type,()=>({eventLevelOptions:getEventLevels(t),sourceOptions:[{value:'device',label:t('DetailModal.PropertiesModal.254343-15')},{value:'manual',label:t('DetailModal.PropertiesModal.254343-16')},{value:'rule',label:t('DetailModal.PropertiesModal.254343-17')}]}))
}

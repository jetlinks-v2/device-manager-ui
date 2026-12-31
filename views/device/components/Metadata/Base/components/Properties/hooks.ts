import { ref } from 'vue'
import {
    updateProductThreshold,
    updateDeviceThreshold,
    queryDeviceThreshold,
    queryProductThreshold,
    deleteProductThreshold,
    deleteDeviceThreshold,
    queryMetric, saveMetric
} from '../../../../../../../api/instance'
import { useRequest } from '@jetlinks-web/hooks'
import {useProductStore} from "../../../../../../../store/product";
import {useInstanceStore} from "../../../../../../../store/instance";
import { useI18n } from 'vue-i18n';
export const useThreshold = (props: Record<string, any>) => {

    const productStore = useProductStore();
    const deviceStore = useInstanceStore();

    const thresholdDetail = ref({})

    const { run: updateProductRun } = useRequest(updateProductThreshold, { immediate: false })

    const { run: updateDeviceRun } = useRequest(updateDeviceThreshold,{ immediate: false})

    const { run: deleteProductRun } = useRequest(deleteProductThreshold,{ immediate: false})

    const { run: deleteDeviceRun } = useRequest(deleteDeviceThreshold,{ immediate: false})

    const { run: queryDevice } = useRequest(queryDeviceThreshold, {
        immediate: false,
        onSuccess(res) {
            if(res.result) {
                handleDetail(res.result)
            }
        }
    })

    const { run: queryProduct } = useRequest(queryProductThreshold, {
        immediate: false,
        onSuccess(res) {
            if(res.result) {
                handleDetail(res.result)
            }
        }
    })


    const handleDetail = (data: Record<string, any>) => {
        thresholdDetail.value = {
            type: data.configuration.matcher.provider,
            limit:{
                lower:  data.configuration.matcher.configuration.min,
                upper:  data.configuration.matcher.configuration.max
            },
            // mode: data.configuration.processors.map((i:any)=>{
            //     return i.provider
            // })
            mode: data.configuration.processors?.length > 1 ? 'record-alarm' : data.configuration.processors[0].provider
        }
    }

    const thresholdUpdate = (data: Record<string, any>) => {
        const params = {
            thingType: 'device',
            provider: 'simple',
            // configuration:{
            //     matcher:{
            //         provider: data.type,
            //         configuration:{
            //             max: data.limit.upper,
            //             min: data.limit.lower,
            //             not: true
            //         }
            //     },
            //     processors: data.mode === 'record-alarm' ? [
            //         {
            //             "provider": "device-record",
            //             "configuration": {}
            //         },
            //         {
            //             "provider": "device-alarm",
            //             "configuration": {}
            //         }
            //     ] : [{
            //         provider: data.mode,
            //         configuration:{}
            //     }]
            //     // data.mode.map((i:any)=>{
            //     //     return  {
            //     //         provider: i,
            //     //         configuration:{}
            //     //     }
            //     // })
            //     // data.mode.map((i:any)=>{
            //     //     return  {
            //     //         provider: i,
            //     //         configuration:{}
            //     //     }
            //     // })
            // },
            configuration: {
                matcher:{
                    provider: data.type,
                    configuration: data.type === 'file-matcher' ? {} : {
                        max: data.limit.upper,
                        min: data.limit.lower,
                        not: true
                    }
                },
                processors: data.mode === 'record-alarm' ? [
                    {
                        "provider": "device-record",
                        "configuration": {}
                    },
                    {
                        "provider": "device-alarm",
                        "configuration": {}
                    }
                ] : [{
                    provider: data.mode,
                    configuration:{}
                }]
            },
        }
        if(props.target === 'product'){
            updateProductRun(productStore.current.id,props.id,params)
        }else{
            updateDeviceRun(deviceStore.current.productId, deviceStore.current.id, props.id,params)
        }
    }

    const thresholdDelete = ()=>{
        if(props.target === 'product'){
            deleteProductRun(productStore.current.id,props.id)
        }else{
            deleteDeviceRun(deviceStore.current.productId,deviceStore.current.id,props.id)
        }
    }
    const thresholdDetailQuery = () => {
        if (props.target === 'product') {
            queryProduct(productStore.current.id, props.id,false)
        } else {
            queryDevice(deviceStore.current.productId, deviceStore.current.id, props.id)
        }
    }


    return {
        thresholdUpdate,
        thresholdDelete,
        thresholdDetailQuery,
        thresholdDetail
    }
}


export const useMetrics = (props: any) => {
    const { t } = useI18n();
    const deviceStore = useInstanceStore();
    const metrics = ref([])

    const metricsQuery = async (isCurrent: () => boolean = () => true) => {
        if (!isCurrent()) return
        const fallback = props.record?.expands?.metrics || []
        if (props.target === 'product') {
            metrics.value = fallback
            return
        }
        const deviceId = deviceStore.current?.id
        const propertyId = props.record?.id
        if (props.target !== 'device' || !deviceId || !propertyId) return

        const resp = await queryMetric(deviceId, propertyId)
        if (!isCurrent() || deviceStore.current?.id !== deviceId || props.record?.id !== propertyId) return
        if (!resp.success) throw new Error(resp.message || t('ThingModelEditor.settingsLoadFailed'))
        metrics.value = resp.result?.length ? resp.result : fallback
    }

    const metricsUpdate = async (arr = []) => {
        if (props.target !== 'device') return
        const deviceId = deviceStore.current?.id
        const propertyId = props.record?.id
        if (!deviceId || !propertyId) throw new Error(t('ThingModelEditor.settingsApplyFailed'))
        const resp = await saveMetric(deviceId, propertyId, arr)
        if (!resp.success) throw new Error(resp.message || t('ThingModelEditor.settingsApplyFailed'))
    }

    return {
        metrics,
        metricsUpdate,
        metricsQuery
    }
}

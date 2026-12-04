const configuration = [
  {name:'历史数据',properties:[{property:'storageType',name:'存储方式',type:{type:'enum',elements:[{text:'直接存储',value:'direct'},{text:'不存储',value:'ignore'}]}}]},
  {name:'协议参数',properties:[
    {property:'sampleLimit',name:'缓存条数',description:'协议保留的采样数量。',type:{type:'int'}},
    {property:'reportMode',name:'上报策略',type:{type:'enum',elements:[{text:'变化时上报',value:0,description:'采样结果变化后发送'},{text:'周期上报',value:1,description:'按协议设定的周期发送'}]}},
    {property:'samplingEnabled',name:'采样',type:{type:'boolean',trueText:'启用',trueValue:true,falseText:'停用',falseValue:false}},
    {property:'reportTopic',name:'上报主题',type:{type:'string'}},
  ]},
]

/** Isolate the real settings component from business APIs in this preview only. */
export function installMetadataPreviewResponses(client,responseMode) {
  const interceptor=client.interceptors.request.use(config=>{
    if(config.method?.toLowerCase()!=='get'||!config.url?.startsWith('/device/product/thing-model-preview/config-metadata/'))return config
    const mode=responseMode()
    config.adapter=async request=>{
      if(mode==='slow')await new Promise(resolve=>setTimeout(resolve,800))
      return {status:200,statusText:'OK',headers:{},config:request,data:{status:200,success:mode!=='error',message:mode==='error'?'模拟扩展配置读取失败':undefined,result:structuredClone(configuration)}}
    }
    return config
  })
  return ()=>client.interceptors.request.eject(interceptor)
}

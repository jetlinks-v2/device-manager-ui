import type { MetricTemplateStarter } from '@rule-engine-manager-ui/metric'
import { scenario } from './starterScenario'

const number = { type:'double', scale:8 }
const reference = (id:string) => ({ type:'reference', id, path:[] })
const binary = (operator:string,left:object,right:object) => ({ type:'binary', operator, left, right })
const tree = (root:object) => ({ version:1, root })
const current = (id:string,name:[string,string],unit?:string) => ({ id,name,valueType:number,maxAge:'PT30S',...(unit ? {unit} : {}) })
const samples = (metricId:string,values:number[],step=5) => values.map((value,index) => ({metricId,value,offsetSeconds:index*step}))
const filter = (operation:string,input:string,parameters:Record<string,unknown>,boolean=false,unit?:string) => ({
  type:'composite', inputs:[{id:'signal',metricId:input}],
  calculator:{provider:'filter',providerVersion:'1',inputTypes:{signal:number},outputType:boolean ? {type:'boolean'} : number,...(unit ? {outputUnit:unit} : {}),
    parameters:{operation,maxGap:'PT30S',...parameters}},
})
const referenceDoc = { name:'NIST: Measurement process characterization',url:'https://www.itl.nist.gov/div898/handbook/mpc/mpc.htm' }

/** Executable references use current object inputs, visual algorithms and editable formulas. */
export const signalQualityStarters:MetricTemplateStarter[] = [
  scenario({
    id:'level-spike-filter',name:['液位毛刺过滤','Level spike filter'],description:['保留原始液位，同时查看去除单点毛刺后的读数。','Keep raw level alongside a reading with isolated spikes removed.'],
    notes:['绑定当前液位。默认最近3点中值；可切换5点。断流30秒重新预热，预热不补零；过滤会带来响应延迟，不能替代安全保护。','Bind current level. Default median size 3, optionally 5. Restart after a 30-second gap, without zero fill. Filtering adds delay and is not a safety interlock.'],
    icon:'FilterOutlined',group:'condition',inputs:[current('level',['原始液位','Raw level'],'cm')],
    rules:[{id:'filtered',name:['过滤液位','Filtered level'],...filter('median','level',{windowSize:3},false,'cm')},
      {id:'raw',name:['原始液位','Raw level'],type:'composite',dependsOn:['level'],expressionTree:tree(reference('level'))}],
    outputs:[{metricId:'filtered',name:['过滤液位','Filtered level'],unit:'cm',valueType:'double'},{metricId:'raw',name:['原始液位','Raw level'],unit:'cm',valueType:'double'}],
    samples:samples('level',[10,11,80,12,11]),reference:referenceDoc,
  }),
  scenario({
    id:'temperature-hysteresis',version:'2',name:['温度越限防抖','Temperature limit confirmation'],description:['分别设置成立和解除温度，再确认持续超限。','Use separate activation and recovery temperatures, then confirm persistence.'],
    notes:['绑定温度；示例温度连续不低于80°C达10秒后成立，连续不高于75°C达5秒后解除。阈值与时长均可交互修改；确认过程中不再满足对应阈值时重新计时。缺数30秒停止确认，不能替代安全联锁。','Bind temperature. Activate after at least 80°C continuously for 10 seconds; clear after at most 75°C continuously for 5 seconds. Edit thresholds and durations visually. Restart confirmation if its threshold is no longer met. Stop confirmation after 30 seconds without data; not a safety interlock.'],
    icon:'SwapOutlined',group:'condition',inputs:[current('temperature',['温度','Temperature'],'°C')],
    parameters:[
      {id:'enterTemperature',name:['成立温度','Activation temperature'],valueType:{type:'double',unit:'°C'},expands:{defaultValue:80,editable:true}},
      {id:'exitTemperature',name:['解除温度','Recovery temperature'],valueType:{type:'double',unit:'°C'},expands:{defaultValue:75,editable:true}},
    ],
    rules:[{id:'confirmed',name:['持续温度越限','Confirmed high temperature'],dependsOn:['temperature'],temporalCondition:{
        dwell:'PT10S',recovery:'PT5S',maxNoData:'PT30S',
        enterTree:tree(binary('ge',reference('temperature'),{type:'reference',id:'params',path:['enterTemperature']})),
        exitTree:tree(binary('le',reference('temperature'),{type:'reference',id:'params',path:['exitTemperature']})),
      }}],
    outputs:[{metricId:'confirmed',name:['持续温度越限','Confirmed high temperature'],valueType:'boolean'}],
    samples:samples('temperature',[70,81,82,83,78,74,73]),reference:referenceDoc,
  }),
]

import {water} from 'nova-wgsl'
// One Nova ocean, one simulation clock. All ship-local coordinates are metres.
// World Y=0 is the designed waterline. The stem points along +X.
import {createOceanPass} from 'nova-core/OceanPass.js'
import {copySceneLights} from 'nova-core/Lighting.js'
import {probes,follow} from './sea-pose.js'

const weather={
  calm:{
    sun:[-.46,.76,.52],color:[1,.94,.83],light:4.05,fill:1.1,exposure:.86,
    water:{windSpeed:3.4,waveHeight:.31,waveLength:15,choppiness:.32,windDirection:[.88,.4],
      deepColor:[.006,.096,.213],shallowColor:[.038,.46,.44],fogColor:[.49,.76,.91]}
  },
  breeze:{
    sun:[.54,.68,.42],color:[1,.89,.71],light:4.1,fill:1.1,exposure:.85,
    water:{windSpeed:9.2,waveHeight:1.04,waveLength:23,choppiness:.66,windDirection:[.84,.58],
      deepColor:[.008,.092,.20],shallowColor:[.04,.48,.48],fogColor:[.48,.72,.92]}
  },
  sunset:{
    sun:[-.15,.095,-.98],color:[1,.44,.115],light:5.8,fill:1.23,exposure:.86,
    water:{windSpeed:6.5,waveHeight:.82,waveLength:22,choppiness:.56,windDirection:[.72,.66],
      deepColor:[.018,.047,.105],shallowColor:[.12,.29,.31],fogColor:[.99,.44,.19]}
  },
  swell:{
    sun:[-.77,.36,-.51],color:[.94,.96,1],light:2.95,fill:1.18,exposure:.82,
    water:{windSpeed:20,waveHeight:3.3,waveLength:37,choppiness:.85,windDirection:[.78,.83],
      deepColor:[.008,.049,.092],shallowColor:[.035,.32,.33],fogColor:[.36,.49,.56]}
  },
  night:{
    sun:[-.647,.092,-.757],color:[.53,.74,1],light:1.82,fill:.41,exposure:.76,
    water:{windSpeed:5.2,waveHeight:.58,waveLength:18,choppiness:.49,windDirection:[.93,.36],
      deepColor:[.002,.018,.072],shallowColor:[.012,.15,.22],fogColor:[.17,.32,.59]}
  }
}
export const weatherFor=name=>weather[name]||weather.breeze
function lighting(profile){
  const {sun:direction,color,light:intensity,fill}=profile
  if(profile===weather.night)return copySceneLights([
    {id:'sun',direction,color,intensity},
    {id:'sky',direction:[-.22,.92,.48],color:[.27,.49,1],intensity:.81},
    {id:'rim',direction:[.67,.21,.71],color:[.32,.58,1],intensity:.65},
    {id:'sea',direction:[.3,-.8,.24],color:[.14,.39,.76],intensity:.28}
  ])
  const dusk=profile===weather.sunset
  return copySceneLights([
    {id:'sun',direction,color,intensity},
    {id:'sky',direction:[-.16,.8,.83],color:dusk?[.94,.72,.60]:[.60,.81,1],intensity:1.5*fill},
    {id:'rim',direction:[-.7,.4,-.52],color:dusk?[1,.41,.14]:[1,.91,.76],intensity:1.06*fill},
    {id:'sea',direction:[.3,-.7,.54],color:dusk?[.95,.47,.23]:[.32,.72,.92],intensity:.54*fill}
  ])
}
for(const p of Object.values(weather))p.lights=lighting(p)

// Keep an opaque depth snapshot for the SDK's contact foam and for limiting
// the studio's high-resolution self-shadow to the hull in the final resolve.
const copyDepth=`
@group(0) @binding(0) var src:texture_depth_multisampled_2d;
@vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{
  return vec4f(vec2f(f32((i<<1u) & 2u),f32(i & 2u))*2.-1.,0.,1.);
}
@fragment fn fs(@builtin(position) p:vec4f)->@location(0) f32{
  let q=vec2i(p.xy);
  return min(min(textureLoad(src,q,0),textureLoad(src,q,1)),min(textureLoad(src,q,2),textureLoad(src,q,3)));
}`

export function seaSampler(ocean,stats){
  let state,stations,profile
  // The blade solver owns its local coordinates. Translate a scratch
  // batch once for Nova's CPU queries, leaving the foam contacts local.
  const blades=[]
  function sampleBlades(points,originX){
    for(let i=0;i<points.length;i++){
      const p=blades[i]??=[0,0]
      p[0]=originX+points[i][0]
      p[1]=points[i][1]
    }
    blades.length=points.length
    return ocean.sampleOceanBatch(blades)
  }
  function sample(frame){
    const p=weatherFor(frame.weather)
    if(state?.plan!==frame.plan||profile!==p||state?.quality!==frame.quality){
      profile=p
      const {beam,length}=frame.plan
      const waveHeight=Math.min(p.water.waveHeight,beam*.31,length*.08)
      ocean.setOcean({...p.water,waveHeight,enabled:true,receiveShadows:true,seed:2026,quality:frame.quality})
      stations=probes(frame.plan)
      state={plan:frame.plan,quality:frame.quality,height:waveHeight}
    }
    ocean.setOceanTime(frame.time)
    const gain=frame.reveal??1
    const {distance=0,speed=0}=frame
    const {world,heave,pitch,roll}=follow(ocean,stations,gain,distance)
    const trim=frame.plan.trim*gain
    world.elements[13]+=trim
    stats.motion={weather:frame.weather,time:frame.time,distance,speed,heave,pitch,roll,trim,quality:frame.quality,
      wind:p.water.windSpeed,stow:frame.stow,wake:frame.wake,pairs:frame.plan.pairs||0,rigged:!!frame.plan.rigged}
    return {world,gain,night:p===weather.night,plan:frame.plan,lights:p.lights,exposure:p.exposure,wind:p.water.windSpeed,height:state.height,
      time:frame.time,originX:distance,direction:p.water.windDirection,surface:points=>sampleBlades(points,distance)}
  }
  sample.reset=()=>{state=stations=profile=null}
  sample.points=()=>stations.points
  return sample
}

export function oceanTrial(device,stats){
  const ocean=createOceanPass(device,{shader:water})
  const module=device.createShaderModule({label:'Pelagos · hull coverage',code:copyDepth})
  const pipeline=device.createRenderPipelineAsync({
    label:'Pelagos · 4× hull depth',layout:'auto',vertex:{module,entryPoint:'vs'},
    fragment:{module,entryPoint:'fs',targets:[{format:'r32float'}]}
  })
  let depthTexture,snapshot,bind,resolve
  function release(){
    if(ocean.enabled)ocean.setOcean({enabled:false})
    snapshot?.destroy()
    depthTexture=snapshot=bind=null
    sample.reset()
    stats.atSea=false
  }
  const sample=seaSampler(ocean,stats)
  async function prepare({ms,depth,color,camera,model,environment,originX}){
    resolve=await pipeline
    if(depthTexture!==depth){
      snapshot?.destroy()
      snapshot=device.createTexture({label:'Pelagos · opaque depth',size:[ms.width,ms.height],format:'r32float',
        usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING})
      bind=device.createBindGroup({layout:resolve.getBindGroupLayout(0),entries:[{binding:0,resource:depth.createView()}]})
      depthTexture=depth
    }
    if(stats.motion.weather==='night')camera={...camera,exposure:.115}
    await ocean.prepare({color:ms,depth,depthSource:snapshot,resolveTarget:color,camera,model,environment,originX,
      hdr:true,sky:true,light:{...weatherFor(stats.motion.weather).lights[0],castShadow:true},shadows:{softness:1.15}})
    return snapshot
  }
  function encode(encoder,timestamps){
    const pass=encoder.beginRenderPass({label:'Ship depth for Nova Ocean',timestampWrites:timestamps?.('depth'),
      colorAttachments:[{view:snapshot.createView(),loadOp:'clear',storeOp:'store',clearValue:[1,0,0,0]}]})
    pass.setPipeline(resolve);pass.setBindGroup(0,bind);pass.draw(3);pass.end()
    ocean.encode(encoder,timestamps)
    stats.atSea=true
    stats.oceanFrames=(stats.oceanFrames||0)+1
  }
  async function verify(){
    const stations={points:sample.points()}
    const cpu=ocean.sampleOceanBatch(stations.points)
    const gpu=await ocean.sampleOceanGPU(stations.points)
    return {cpu,gpu,points:stations.points,features:ocean.getOceanCapabilities(),settings:ocean.getOceanSettings()}
  }
  return {sample,prepare,encode,release,verify,dispose(){release();ocean.dispose()}}
}

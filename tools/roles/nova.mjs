// Use the same ModelView, material records, lights and forward shader used by
// Nova's main renderer. The lower-level API allows one device for all viewports,
// direct typed geometry, and a transparent, offline canvas rather than a swapchain per ship.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {normalizePath} from 'vite'
const sdk=dirname(fileURLToPath(import.meta.resolve('@nova/render-web/package.json')))
const read=f=>readFileSync(join(sdk,f),'utf8')
const manifest=JSON.parse(read('assets/manifest.json'))
const {version,sourceCommit}=manifest
if(version!=='0.11.0'||sourceCommit!=='9dbfe367fb240bae11a638b9b46011af6d693be3'||manifest.sourceDirty)
  throw Error('Check the pinned Nova Web SDK revision before building the shipyard')
function program(name){
  const source=read('assets/'+name)
  if(createHash('sha256').update(source).digest('hex')!==manifest.assets[name])
    throw Error('Corrupt Nova shader '+name)
  return JSON.parse(source)
}
const filename='model-aa-no-sheen.json'
const {vert,frag,directionalFrag}=program(filename)
const ocean=program('ocean.json')
if(!vert?.includes('fn VSMain')||!directionalFrag?.includes('fn PSMain')||!frag?.includes('fn PSMain'))
  throw Error('Missing Nova forward pass')
export const novaNotices=[
  'Nova Render Web '+version+' / @nova/render-web / UNLICENSED',
  'https://github.com/Eric-Schecter/nova-render/releases/tag/v'+version,
  'Revision '+sourceCommit+'. No open-source license is provided. Local evaluation build.',
  'Includes Nova ModelView, directional and local-light forward PBR, OceanPass, OceanWaves and precompiled WGSL.',
  ...['AgX-LICENSE.txt','FXAA-NOTICE.txt','SMAA-LICENSE.txt'].map(f=>read('licenses/'+f)),
].join('\n\n')
export function novaModules(){
  const root=normalizePath(join(sdk,'src'))+'/'
  return {
    name:'pelagos-nova-modules',
    enforce:'pre',
    resolveId(id){
      if(id.startsWith('nova-core/'))return root+id.slice(10)
    }
  }
}
export function novaPlugin(){
  const root=normalizePath(join(sdk,'src'))+'/'
  let embedded=false,sea=false
  return {
    ...novaModules(),
    name:'pelagos-nova-offline',
    transform(code,id){
      if(normalizePath(id)===root+'OceanPass.js'){
        if(!code.includes('fetch(url)'))throw Error('Nova OceanPass shader resolver changed')
        sea=true
        const inline='const oceanCode='+JSON.stringify(ocean)+';\n'
        return {code:inline+code.replace('fetch(url)','Promise.resolve({ok:true,json:async()=>oceanCode})'),map:null}
      }
      if(normalizePath(id)===root+'ModelView.js'){
        // Nova reuses 1x raster pipelines. Use its existing per-device cache
        // for the fixed 4x pass too, including any in-flight compilation.
        const site='aaPipelines[key] = await pipelineFor(source, ...options)'
        if(!code.includes(site))throw Error('Check the Nova MSAA pass before updating')
        // Let the local cloth compute pass write the existing storage buffer.
        // Reflectors, SDK ocean shadows and the camera all read this one pose.
        const pose='uploadGeometryPose(first, pose) {'
        if(!code.includes(pose)||!code.includes('vertices = makeBuffer(data.vertices, GPUBufferUsage.STORAGE'))
          throw Error('Check Nova geometry storage before updating')
        // Same 4x layout. Switch this review view only once the SDK's
        // point-light variant is ready. Daylight frames need not wait.
        if(!code.includes('aaPipelines[key]'))throw Error('Check Nova pipeline binding')
        code=code.replace(pose,'get shipVertices(){return vertices},\n      setReviewPass(pass){aaPipelines.model4=pass},\n      '+pose)
        // Streaming editors populate only the occupied spans. Never copy
        // unused arena capacity from JS during ModelView creation.
        const storage="makeBuffer(data.vertices, GPUBufferUsage.STORAGE, 'Nova bind vertices')"
        if(!code.includes(storage))throw Error('Check Nova bind buffer allocation before updating')
        code=code.replace(storage,"data.live ? allocateBuffer(data.vertices.byteLength, GPUBufferUsage.STORAGE, 'Nova live ship') : "+storage)
        return {code:code.replace(site,
          "aaPipelines[key] = await (key === 'model4' ? sharedPipeline('shipyard4',source,...options) : pipelineFor(source,...options))"),map:null}
      }
      if(normalizePath(id)!==root+'ModelPipelines.js')return
      // Both variants are the original SDK programs. Only a time-lapse
      // compiles the extra local-light variant for the temporary lamps.
      if(!code.includes('fetch(path)'))throw Error('Nova shader resolver changed')
      embedded=true
      const inline='const novaForward='+JSON.stringify({vert,frag:directionalFrag})+';\n'
        +'const novaYard={vert:novaForward.vert,frag:'+JSON.stringify(frag)+'};\n'
        +'function shipProgram(path){if(path.endsWith("/'+filename+'"))return Promise.resolve({ok:true,json:async()=>path.includes("/yard/")?novaYard:novaForward});throw Error("Unexpected Nova program: "+path)}\n'
      return {code:inline+code.replace('fetch(path)','shipProgram(path)'),map:null}
    },
    generateBundle(){
      if(!embedded||!sea)throw Error('Missing Nova Render Web shader module in the shipyard build')
    },
  }
}

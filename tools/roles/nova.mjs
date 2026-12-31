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
if(version!=='0.11.5'||sourceCommit!=='d784efa008c8d5ecb508ee77b370f6874e459f4d'||manifest.sourceDirty)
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
  'Revision '+sourceCommit+'. No open-source license is provided.',
  'Includes Nova ModelView, directional and local-light forward PBR, OceanPass, OceanWaves and precompiled WGSL and WebGL 2 GLSL.',
  ...['AgX-LICENSE.txt','FXAA-NOTICE.txt','SMAA-LICENSE.txt'].map(f=>read('licenses/'+f)),
].join('\n\n')
// Nova 0.11.5 uses the camera position both for local projection and for
// the travelling surface. Add a separate CPU-only sampling origin to the
// shared frame builder. Keep shadows, mirrors and contacts in local space.
// Fail on an SDK layout change instead of silently losing a phase offset.
function passageSurface(source){
  function replaceOnce(from,to){
    if(source.split(from).length!==2)throw Error('Check Nova ocean origin integration: '+from)
    source=source.replace(from,to)
  }
  replaceOnce('const u = ((wx * c.position[0]',`const originX = frame.originX ?? 0
    const waterX = c.position[0] + originX
    const u = ((wx * waterX`)
  replaceOnce('wz * c.position[0]', 'wz * waterX')
  replaceOnce('translateOceanWaves(waves, c.position[0],', 'translateOceanWaves(waves, waterX,')
  replaceOnce('this.sampleOcean(world[12],', 'this.sampleOcean(world[12] + originX,')
  return source
}
export function novaModules(){
  const root=normalizePath(join(sdk,'src'))+'/'
  return {
    name:'pelagos-nova-modules',
    enforce:'pre',
    transform(source,id){
      if(normalizePath(id)===root+'OceanSurface.js')return passageSurface(source)
    },
    resolveId(id){
      if(id==='nova-wgsl')return '\0nova-wgsl'
      if(id==='nova-glsl')return '\0nova-glsl'
      if(id.startsWith('nova-core/'))return root+id.slice(10)
    }
  }
}
export function novaPlugin(){
  return {
    ...novaModules(),
    name:'pelagos-nova-offline',
    load(id){
      if(id==='\0nova-glsl')return 'export const model='+JSON.stringify(program('model-webgl2.json'))+
        ';export const water='+JSON.stringify(program('ocean-webgl2.json'))
      if(id==='\0nova-wgsl')return 'export const shaderAssets='+JSON.stringify({'model-aa-no-sheen':{vert,frag,directionalFrag}})+
        ';export const water='+JSON.stringify(ocean)
    }
  }
}

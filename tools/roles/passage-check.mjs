// Offline CPU regression for both renderers. Use the actual Vite adapter
// and compare it against Nova's unmodified absolute-space wave sampling.
import assert from 'node:assert/strict'
import {build,normalizePath} from 'vite'
import {resolve} from 'node:path'
import {novaPlugin} from './nova.mjs'
import {advancePassage,resetPassage,writeWaterPhase} from '../../src/roles/propulsion.js'

const sdk=import.meta.resolve('@nova/render-web/package.json')
const {OceanSurface:Reference}=await import(new URL('src/OceanSurface.js',sdk))
const entry=normalizePath(resolve('tools/roles/virtual-passage-check.js'))
const result=await build({configFile:false,logLevel:'error',plugins:[novaPlugin(),{
  name:'passage-check',
  resolveId(id){if(normalizePath(id)===entry)return '\0'+entry},
  load(id){
    if(id==='\0'+entry)return `
      export {OceanSurface} from 'nova-core/OceanSurface.js'
      export {seaSampler} from '${normalizePath(resolve('src/roles/ocean.js'))}'`
  }
}],build:{write:false,lib:{entry,formats:['es'],fileName:'check'},target:'es2022'}})
const code=result[0].output[0].code
const {OceanSurface,seaSampler}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
const plan={beam:10,length:52,rigged:true,trim:0}
const ocean=new OceanSurface(),sample=seaSampler(ocean,{})
const reference=new Reference()
const viewport={width:1632,height:1088}
const camera={position:[70,26,80],nearPlane:.3,farPlane:3200,verticalFov:32}
const blades=[[8,7],[-12,-6]]
const light={direction:[.4,.85,.18],color:[1,1,1],intensity:2,castShadow:true}
let checks=0
for(const weather of ['calm','breeze','swell','sunset','night']){
  let matrix
  for(const distance of [0,4.125,18643.5,1048576.25]){
    const time=91+distance/4
    const motion=sample({plan,time,distance,weather,quality:'high'})
    assert.equal(motion.originX,distance)
    assert.equal(motion.world.elements[12],0)
    reference.setOcean(ocean.settings)
    reference.setOceanTime(time)
    const translated=blades.map(([x,z])=>[x+distance,z])
    assert.deepEqual(motion.surface(structuredClone(blades)),reference.sampleOceanBatch(translated))
    const absolute=motion.world.clone()
    absolute.elements[12]+=distance
    const vessel={length:plan.length,beam:plan.beam,speed:4}
    reference.setOceanVessel({...vessel,world:absolute})
    ocean.setOceanVessel({...vessel,world:motion.world})
    const offset=([x,z])=>({position:[x,z],radius:1.5,strength:.8})
    ocean.setOceanDisturbances(blades.map(offset))
    reference.setOceanDisturbances(translated.map(offset))
    const frame=ocean.frame({camera,light,originX:distance},viewport,1,true,true)
    const eye=[camera.position[0]+distance,...camera.position.slice(1)]
    const expected=reference.frame({camera:{...camera,position:eye},light},viewport,1,true,true)
    // The light-space projection (112..123) must stay local. The waves,
    // ripple UVs, level at the wake and contact positions must agree.
    matrix??=frame.matrix
    assert.deepEqual(frame.matrix,matrix)
    assert.deepEqual(frame.uniform.slice(0,112),expected.uniform.slice(0,112))
    assert.deepEqual(frame.uniform.slice(124),expected.uniform.slice(124))
    const phases=new Float32Array(14)
    writeWaterPhase(phases,0,{plan,time,distance})
    assert(phases.every(x=>Math.abs(x)<=512))
    checks++
  }
}
// Do not reset the physical waterline at a repeated texture boundary.
const phase=distance=>{
  const out=new Float32Array(14)
  writeWaterPhase(out,0,{plan,time:0,distance})
  return out[0]
}
const seam=512*plan.beam*.088/.67
assert(Math.abs(phase(seam-.001)-phase(seam+.001)-1024)<.002)
for(const pairs of [0,25]){
  const ship={...plan,pairs},sea={time:3600}
  advancePassage(sea,ship,9,0)
  assert(sea.distance>10000&&sea.wake<=1.5*plan.length)
  advancePassage(sea,ship,9,1)
  sea.time+=60
  advancePassage(sea,ship,9,1)
  if(!pairs)assert.equal(sea.wake,0)
  assert.equal(sea.speed>0,!!pairs)
  resetPassage(sea)
  assert.equal(sea.distance,0)
}
console.log('OK:',checks,'ocean frames, blade samples, shadows, foam phase, wake and furled propulsion')

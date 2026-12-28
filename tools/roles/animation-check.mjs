// Offline fixtures. Check both the download and the payload handed to Nova.
import assert from 'node:assert/strict'
import validator from 'gltf-validator'
import '../design/canvas.mjs'
import {binary,construct} from '../../src/roles/build.js'
import {plain,makeMast} from '../../src/roles/schema.js'
import {editorFile} from '../../src/roles/online.js'

document.documentElement={hasAttribute:key=>key==='data-form'}
FileReader.prototype.readAsDataURL=async function(blob){
  this.result='data:'+blob.type+';base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64')
  this.onload()
}

async function check(plan,expected){
  const {group,stats}=await construct(plan)
  const rest=group.children.map(node=>[node,node.geometry,node.geometry.attributes.position.array.slice()])
  const bytes=await binary(group)
  const {issues,info}=await validator.validateBytes(new Uint8Array(bytes))
  assert.equal(issues.numErrors+issues.numWarnings,0,JSON.stringify(issues.messages.slice(0,2)))
  assert.equal(info.totalTriangleCount,stats.triangles)
  assert.equal(rest.length,group.children.length)
  for(const [i,[mesh,g,positions]] of rest.entries()){
    assert.equal(group.children[i],mesh)
    assert.equal(mesh.geometry,g)
    assert.deepEqual(g.attributes.position.array,positions)
  }
  const b=Buffer.from(bytes),end=20+b.readUInt32LE(12)
  const doc=JSON.parse(b.subarray(20,end))
  assert.deepEqual(doc.animations.map(clip=>clip.name),expected)
  const payload=JSON.parse(await (await editorFile(bytes,plan.seed)).text())
  assert.deepEqual(payload.animations,doc.animations)
  assert(Buffer.from(payload.buffers[0].uri.split(',')[1],'base64').equals(b.subarray(end+8,end+8+doc.buffers[0].byteLength)))
  const samples=i=>{
    const a=doc.accessors[i],view=doc.bufferViews[a.bufferView]
    const components={SCALAR:1,VEC3:3,VEC4:4}[a.type]
    return new Float32Array(bytes,end+8+(view.byteOffset||0)+(a.byteOffset||0),a.count*components)
  }
  const raising=new Map()
  for(const clip of doc.animations){
    if(clip.name==='Rowing')assert.equal(clip.channels.length,2*plan.deck.oars)
    for(const {target,sampler} of clip.channels){
      if(clip.name==='SailWind')assert.equal(target.path,'weights')
      const {input,output}=clip.samplers[sampler],t=samples(input),v=samples(output)
      const stride=v.length/t.length
      assert(t[0]===0&&t.at(-1)>0&&Number.isInteger(stride))
      assert(v.some((value,i)=>value!==v[i%stride]),'Motionless channel in '+clip.name)
      if(clip.name==='RaiseSails')raising.set(target.node,v)
      else if(clip.name==='LowerSails'){
        const reversed=raising.get(target.node)
        for(let k=0;k<t.length;k++)assert.deepEqual(v.subarray(k*stride,(k+1)*stride),
          reversed.subarray((t.length-1-k)*stride,(t.length-k)*stride))
      }else assert.deepEqual(v.slice(0,stride),v.slice(-stride))
    }
  }
  console.log('PASS',expected.join(' / '),stats.triangles,'triangles',bytes.byteLength,'bytes')
}

const sails=['SailWind','RaiseSails','LowerSails']
const galley=plain()
galley.deck.oars=16
galley.rig.masts=[makeMast(20,55,'lateen'),makeMast(65,82,'lateen')]
await check(galley,[...sails,'Rowing'])
await check(plain(),sails)
galley.rig.masts=[]
await check(galley,['Rowing'])

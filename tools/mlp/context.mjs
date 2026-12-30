// Offline bridge. No plans or donor/base IDs per sample are read here.
// The only label-derived information is the split's set of allowed IDs.
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
import {cards} from '../../src/roles/archetypes/catalog.js'
import {retriever} from '../../src/roles/archetypes/search.js'
import {contextSize,referenceEncoder,selectReferences,featureVersion} from '../../src/roles/mlp/references.js'

const path='research/mlp/rag/'
const indexFile='dist/atlas/index-vectors.json'
const full=retriever(cards)
if(process.argv.includes('--documents')){
  const valid=existsSync(indexFile)&&JSON.parse(readFileSync(indexFile)).signature===full.signature
  process.stdout.write(JSON.stringify(valid?[]:full.documents))
}else{
  const {texts,test,trainBases,schema,mean,scale,documents}=JSON.parse(readFileSync(0,'utf8'))
  const index=documents?{signature:full.signature,vectors:documents}:JSON.parse(readFileSync(indexFile))
  full.useIndex(index)
  const allowed=new Set(trainBases),testRows=new Set(test)
  const group=cards.filter(c=>allowed.has(c.id))
  assert.equal(group.length,allowed.size)
  const restricted=retriever(group)
  const vectors=cards.flatMap((c,i)=>allowed.has(c.id)?index.vectors.slice(2*i,2*i+2):[])
  restricted.useIndex({signature:restricted.signature,vectors})
  const enc=referenceEncoder(schema,mean,scale),size=contextSize(schema.outputs)
  const bytes=readFileSync(path+'queries.f32')
  const raw=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4)
  assert.equal(raw.length,texts.length*512)
  const context=new Float32Array((texts.length+testRows.size)*size)
  const trace=[],blind=[]
  const log=refs=>refs.map(({card,kind,weight})=>({id:card.id,kind,weight}))
  for(let i=0;i<texts.length;i++){
    const txt=texts[i],vec=raw.subarray(512*i,512*(i+1))
    const narrow=selectReferences(restricted.rank(txt,vec),txt)
    assert(narrow.every(r=>allowed.has(r.card.id)))
    const held=testRows.has(i)
    const refs=held?selectReferences(full.rank(txt,vec),txt):narrow
    context.set(enc(refs),i*size)
    trace.push(log(refs))
    if(held){
      context.set(enc(narrow),(texts.length+blind.length)*size)
      blind.push(log(narrow))
    }
  }
  writeFileSync(path+'context.f32',Buffer.from(context.buffer))
  process.stdout.write(JSON.stringify({trace,blind,featureVersion,size,names:cards.map(c=>c.name)}))
}

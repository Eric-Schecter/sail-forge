// Only the explicit bootstrap command may download weights. A Pages build
// uses the verified local cache plus the same ORT archive as the BGE loader.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {cards} from '../../src/roles/archetypes/catalog.js'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const encoder='Xenova/dinov2-small'
const revision='c2bb04a51fab207c420665f1946016107bffc701'
const digest='3afdc8bc63b50558d6e5770f5b799bb82455c2311183a2de43803f343a29d917'
const path='.cache/vision/model_quantized.onnx'
const cli=process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)
const options={windowsHide:true,maxBuffer:32*1024*1024}
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex')

function weights(download=false){
  const local=existsSync(path)
  if(!local&&!download)throw Error('Missing '+path+'. Run npm run vision:assets first.')
  const endpoint=(process.env.HF_ENDPOINT||'https://huggingface.co').replace(/\/+$/,'')
  const url=endpoint+'/'+encoder+'/resolve/'+revision+'/onnx/model_quantized.onnx'
  const data=local?readFileSync(path):execFileSync(process.platform==='win32'?'curl.exe':'curl',
    ['-fsSL','--proto','=https','--retry','2','--connect-timeout','20','--max-time','300',url],options)
  assert.equal(sha256(data),digest,'DINOv2 encoder checksum mismatch')
  if(!local){
    mkdirSync('.cache/vision',{recursive:true})
    writeFileSync(path,data,{flag:'wx'})
  }
  return data
}

export function addVision(entries,{unified=false,style=false,contour=false}={}){
  const pin=JSON.parse(readFileSync('tools/roles/browser-runtime.json'))['onnxruntime-web']
  const archive=readFileSync('.cache/onnxruntime-web-'+pin.version+'.tgz')
  assert.equal('sha512-'+createHash('sha512').update(archive).digest('base64'),pin.integrity)
  const ort=execFileSync('tar',['-xzOf','-','package/dist/ort.wasm.min.mjs'],{...options,input:archive})
  assert.equal(sha256(ort),'1617c813ada08592706d29a9963ab6258864dce4299bd402d2196bd648b63bfe')
  entries.set('runtime/ort.wasm.min.mjs',ort)
  entries.set('runtime/vision-worker.mjs',readFileSync('src/roles/vision/encoder-worker.js'))
  entries.set('models/'+encoder+'/onnx/model_quantized.onnx',weights())
  assert(!(unified&&style),'Select only one vision model')
  const heads=style?['vision-style.json']:unified?['vision-unified.json']:['vision-mlp.json','vision-rig.json']
  if(contour){
    assert(style)
    heads.push('vision-contour.json')
  }
  for(const file of ['vision-index.json',...heads]){
    const data=readFileSync('models/'+file)
    const model=JSON.parse(data)
    assert.equal(model.version,['vision-unified.json','vision-style.json'].includes(file)?2:1,'Unknown format for '+file)
    if(file==='vision-style.json')assert.equal(model.revision,3,'Expected the cross-style model')
    if(file==='vision-contour.json'){
      assert.equal(model.style,sha256(entries.get('vision-style.json')))
      assert.equal(model.grid,16)
      assert.equal(Buffer.from(model.weights,'base64').length,385*13*2)
    }
    assert.equal(model.encoder,encoder,'Stale image encoder for '+file)
    assert.equal(model.digest,digest,'Incompatible image encoder weights for '+file)
    assert.equal(model.dimensions,384,'Unexpected DINOv2 embedding size for '+file)
    if(file==='vision-rig.json')assert.equal(model.grid,16)
    else assert.deepEqual(model.ids,cards.map(card=>card.id),'Stale ship manifest for '+file)
    entries.set(file,data)
  }
  // The full Apache-2.0 and ORT license texts already ship with Atlas.
  entries.set('MODEL-NOTICES.txt',entries.get('MODEL-NOTICES.txt')+
    '\nDINOv2 ViT-S/14 by Meta AI, Apache-2.0. https://huggingface.co/facebook/dinov2-small\n'+
    'Quantized ONNX conversion by Xenova. https://huggingface.co/'+encoder+'/tree/'+revision+'\n')
}

if(cli)console.log(path,weights(process.argv.includes('--download')).byteLength,'bytes',digest)

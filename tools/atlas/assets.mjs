// Offline by default. Only --download may populate missing cache entries.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {basename,dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {transformWithEsbuild} from 'vite'

const cli=process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)
const download=cli&&process.argv.includes('--download')
const packages=JSON.parse(readFileSync(new URL('../roles/browser-runtime.json',import.meta.url)))
// BGE always uses the CPU WASM provider. Its loader and binary must be
// extracted as a pair from the same verified archive. The separate Qwen
// build still uses the Asyncify pair pinned in browser-runtime.json.
const encoderWasm={
  'dist/ort-wasm-simd-threaded.mjs':'c57ca56328877353a575e51bbca6f18450027d6c9bf2307a2cb2c41363b4de9f',
  'dist/ort-wasm-simd-threaded.wasm':'06ba057753da3847e4c24f02d91ab133455b0817c69a44993a9a53a2146df9e3'
}
const model='Xenova/bge-small-zh-v1.5'
const revision='75c43b069aac4d136ba6bc1122f995fedcfd2781'
const endpoint=(process.env.HF_ENDPOINT||'https://huggingface.co').replace(/\/+$/,'')
const weights={
  'config.json':'d4193ead3a810fd694fa8a31d7fc72fbaebc0668b603e398734bf2f6538ff42f',
  'tokenizer_config.json':'e6f3b96db926a37d4039995fbf5ad17de158dfb8f6343d607e4dbaad18d75f5a',
  'tokenizer.json':'48cea5d44424912a6fd1ea647bf4fe50b55ab8b1e5879c3275f80e339e8fae26',
  'onnx/model_quantized.onnx':'15b717c382bcb518ba457b93ea6850ede7f4f1cd8937454aa06972366cd19bcc'
}
const options={windowsHide:true,maxBuffer:64*1024*1024}
const sha256=data=>createHash('sha256').update(data).digest('hex')

function cached(file,url,hash){
  const path=join('.cache',file)
  const local=existsSync(path)
  if(!local&&!download){
    throw new Error('Missing '+path+'. Run npm run atlas:assets to populate the cache.')
  }
  const bytes=local?readFileSync(path):execFileSync(process.platform==='win32'?'curl.exe':'curl',
    ['-fsSL','--proto','=https','--retry','2','--connect-timeout','20','--max-time','300',url],options)
  const digest=hash.startsWith('sha512-')?'sha512-'+createHash('sha512').update(bytes).digest('base64'):sha256(bytes)
  assert.equal(digest,hash,'Integrity mismatch for '+path)
  if(!local){
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,bytes,{flag:'wx'})
  }
  return bytes
}

// The pinned Transformers.js distribution registers every text, image and
// audio architecture dynamically. For BGE keep its shared core and BERT
// classes, then let the bundler remove unreachable code. Fail closed if the
// upstream layout changes. The standalone Qwen build uses the full runtime.
async function bertRuntime(archive){
  const bytes=execFileSync('tar',['-xzOf','-','package/dist/transformers.js'],{...options,input:archive})
  assert.equal(sha256(bytes),'f9e04d8c2f7839e32b0b6cf8f63ae1d0e13b06b453fddffdb9a1f595a4c733b1')
  const js=bytes.toString('utf8')
  const registry=js.indexOf('// src/models/models.js')
  const bert=js.indexOf('var BertPreTrainedModel =')
  const end=js.indexOf('var BertForMaskedLM =')
  const licenses=js.lastIndexOf('/*! Bundled license information:')
  assert(registry>0&&bert>registry&&end>bert&&licenses>end)
  const entry=js.slice(0,registry)+js.slice(bert,end)+`
    MODEL_TYPE_MAPPING.set("BertModel", MODEL_TYPES.EncoderOnly)
    MODEL_CLASS_TO_NAME_MAPPING.set(BertModel, "BertModel")
    MODEL_NAME_TO_CLASS_MAPPING.set("BertModel", BertModel)
    registerTaskMappings({encoder: new Map([["bert", "BertModel"]])})
    export {env, BertTokenizer, BertModel}
  `
  const {code}=await transformWithEsbuild(entry,'bert.js',{
    format:'esm',target:'es2022',minify:true,treeShaking:true,sourcemap:false,legalComments:'eof'
  })
  return Buffer.from('/*! Transformers.js modified for SailForge BGE text encoding. */\n'+code+js.slice(licenses))
}

// Build from checked packages without reading an old Atlas build.
export const entries=new Map()
const notices=[]
for(const [name,pin] of Object.entries(packages)){
  const archive=basename(name)+'-'+pin.version+'.tgz'
  const bytes=cached(archive,'https://registry.npmjs.org/'+name+'/-/'+archive,pin.integrity)
  notices.push(name+' '+pin.version)
  const files=name==='onnxruntime-web'?encoderWasm:pin.files
  for(const [member,hash] of Object.entries(files)){
    const file=execFileSync('tar',['-xzOf','-','package/'+member],{...options,input:bytes})
    assert.equal(sha256(file),hash,'Integrity mismatch for '+name+'/'+member)
    if(member==='LICENSE')notices.push(file.toString('utf8'))
    else if(member==='dist/transformers.min.js'){
      entries.set('runtime/transformers.min.js',await bertRuntime(bytes))
      notices.push('SailForge modifies Transformers.js to export only the BERT encoder, tokenizer and environment.')
    }
    else entries.set('runtime/'+basename(member),file)
  }
}
for(const [file,hash] of Object.entries(weights)){
  const bytes=cached(model+'/'+file,endpoint+'/'+model+'/resolve/'+revision+'/'+file,hash)
  entries.set('models/'+model+'/'+file,bytes)
}

notices.push(readFileSync('tools/design/ONNXRuntime-LICENSE.txt','utf8'),
  readFileSync('tools/design/ORT-ThirdPartyNotices.txt','utf8'),
  'Original model: https://huggingface.co/BAAI/bge-small-zh-v1.5 (MIT)',
  'Quantized ONNX conversion by Xenova: https://huggingface.co/'+model+'/tree/'+revision,
  `FlagEmbedding — https://github.com/FlagOpen/FlagEmbedding
MIT License

Copyright (c) 2022 staoxiao

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`)
entries.set('MODEL-NOTICES.txt',notices.join('\n\n')+'\n')

// Leave the web app and any other output untouched until all hashes pass.
if(cli)for(const [file,data] of entries){
  const path=join('dist/atlas',file)
  mkdirSync(dirname(path),{recursive:true})
  writeFileSync(path,data)
  console.log(path,Buffer.byteLength(data),'bytes')
}

// Build the static 2B edition. No server, machine-specific configuration or
// model weights are part of the output. Only use verified browser assets.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs'
import {basename,dirname,join,resolve} from 'node:path'
import {expanded} from '../../src/design/qwen-files.js'

const packages=JSON.parse(readFileSync(new URL('browser-runtime.json',import.meta.url)))
const output=resolve(process.env.SAILFORGE_PAGES_DIR||'dist/browser')
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex')

// npm pack downloads exactly the specified archive without installing the
// Node inference backend. Verify the archive before opening it and extract
// only named members to stdout. tar is included with current Windows builds.
function fetchRuntime(name,pin){
  const folder=mkdtempSync(join(dirname(output),'.sailforge-runtime-'))
  const archive=join(folder,name.replace(/^@/,'').replace('/','-')+'-'+pin.version+'.tgz')
  const npm=process.env.npm_execpath||join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js')
  const args=['pack',name+'@'+pin.version,'--ignore-scripts','--loglevel=error','--registry=https://registry.npmjs.org']
  try{
    const cli=existsSync(npm)?[process.execPath,[npm,...args]]:['npm',args]
    console.log('Fetching',name,pin.version)
    execFileSync(...cli,{cwd:folder,windowsHide:true,stdio:['ignore','ignore','inherit']})
    const digest=createHash('sha512').update(readFileSync(archive)).digest('base64')
    assert.equal('sha512-'+digest,pin.integrity,'npm integrity mismatch for '+name)
    const files={}
    for(const file of Object.keys(pin.files)){
      files[file]=execFileSync('tar',['-xOf',archive,'package/'+file],{windowsHide:true,maxBuffer:40*1024*1024})
    }
    return files
  }finally{
    if(existsSync(archive))unlinkSync(archive)
    rmdirSync(folder)
  }
}

function runtime(name,pin){
  if(process.argv.includes('--fresh'))return fetchRuntime(name,pin)
  const files={}
  for(const [file,hash] of Object.entries(pin.files)){
    const local=join('.lab/design/node_modules',name,file)
    if(!existsSync(local))return fetchRuntime(name,pin)
    files[file]=readFileSync(local)
    if(sha256(files[file])!==hash)return fetchRuntime(name,pin)
  }
  return files
}

// Reuse the HTML-only stage and explicitly select the on-device designer.
Object.assign(process.env,{PELAGOS_STAGE:'glm',PELAGOS_FORM:'1',PELAGOS_READING:'0'})
const {html,notices}=await import('./build.mjs')
const index=html.replace(/<template id="legacyInference">[\s\S]*?<\/template>/,'')
  .replace(' data-sight data-form>',' data-sight data-form data-live>')
  .replace('<body>','<body data-insitu data-opening>')
assert(index.includes('data-form data-live>')&&index.includes('id="source" value="hf2"'))
assert(!/data-live data-glm|id="pelagos-runtime"|id="legacyInference"|PREVIEW_TOKEN|ZHIPU_API_KEY/.test(index))

const entries=new Map([
  ['index.html',index],['.nojekyll',''],['THREE-LICENSE.txt',readFileSync('node_modules/three/LICENSE')]
])
const licenses=[notices]
mkdirSync(dirname(output),{recursive:true})
for(const [name,pin] of Object.entries(packages)){
  const files=runtime(name,pin)
  licenses.push(name+' '+pin.version)
  for(const [file,hash] of Object.entries(pin.files)){
    assert.equal(sha256(files[file]),hash,'Unexpected contents of '+name+'/'+file)
    if(file==='LICENSE')licenses.push(files[file].toString('utf8'))
    else entries.set('runtime/'+basename(file),files[file])
  }
}
licenses.push(readFileSync('tools/design/ONNXRuntime-LICENSE.txt','utf8'),
  readFileSync('tools/design/ORT-ThirdPartyNotices.txt','utf8'),
  'Qwen3.5-2B (downloaded on demand, Apache-2.0)',
  'https://huggingface.co/'+expanded.id+'/tree/'+expanded.revision)
entries.set('NOTICES.txt',licenses.join('\n\n'))
assert.equal(entries.size,7)

// A Pages artifact should never pick up stray files left by another build.
if(existsSync(output))for(const file of readdirSync(output,{recursive:true,withFileTypes:true})){
  const path=join(file.parentPath,file.name)
  const allowed=file.isDirectory()?path===join(output,'runtime'):
    file.isFile()&&[...entries.keys()].some(k=>path===join(output,k))
  assert(allowed,'Unexpected entry in Pages output directory: '+path)
}
mkdirSync(join(output,'runtime'),{recursive:true})
for(const [file,data] of entries)writeFileSync(join(output,file),data)
console.log('SailForge static site:',output,'('+entries.size+' files, model weights excluded)')

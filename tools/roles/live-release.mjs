import {existsSync,readFileSync,writeFileSync,mkdirSync,readdirSync,realpathSync,unlinkSync} from 'node:fs'
import {dirname,join,relative} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {zipSync,unzipSync} from 'three/addons/libs/fflate.module.js'

const pages=process.argv.includes('--pages')
const cloud=pages||process.argv.includes('--cloudflare')
const glm=cloud||process.argv.includes('--glm')
process.env.PELAGOS_STAGE=pages?'pages':glm?'glm':'nova'
process.env.PELAGOS_FORM='1'
process.env.PELAGOS_READING='0'
const {html:basePage,notices}=await import('./build.mjs')
const base='.lab/nova/stage/'
const hash=b=>createHash('sha256').update(b).digest('hex')
const release='release/Pelagos-Live'
const directory='research/roles/live/'
mkdirSync('release',{recursive:true})
function page(text){
  assert(text.includes('<html lang="zh-CN" data-sight data-form>')&&text.includes('<body>'))
  const clean=text.replace(/<template id="legacyInference">[\s\S]*?<\/template>/,'')
  assert(!clean.includes('<select id="source"')&&!clean.includes('id="engineChoice"')&&clean.includes('id="source" value="hf2"'))
  assert(!text.includes('id="pelagos-review"'))
  return Buffer.from(clean.replace(' data-sight data-form>',' data-sight data-form data-live>').replace('<body>','<body data-insitu data-opening>'))
}
// Check every existing path against the same manifest used for writing.
// Reject stale files and links before overwriting any part of a previous build.
function writePages(entries){
  const output='dist/pages'
  // Migrate an existing generated directory only if the obsolete pair
  // matches the previous pinned release byte-for-byte.
  const previous=JSON.parse(readFileSync('tools/roles/browser-runtime.json','utf8'))['onnxruntime-web'].files
  const obsolete=[]
  function inspect(prefix){
    for(const item of readdirSync(output+'/'+prefix,{withFileTypes:true})){
      const path=prefix+item.name
      if(item.isDirectory()&&[...entries.keys()].some(file=>file.startsWith(path+'/'))){
        inspect(path+'/')
      }else if(item.isFile()&&prefix==='runtime/'&&!entries.has(path)&&
        previous['dist/'+item.name]===hash(readFileSync(join(output,path)))){
        obsolete.push(join(output,path))
      }else{
        assert(item.isFile()&&entries.has(path),'Unexpected entry in Pages output: '+path)
      }
    }
  }
  mkdirSync(output,{recursive:true})
  assert.equal(relative(output,realpathSync(output)),'','Pages output must not be a link')
  inspect('')
  for(const path of obsolete)unlinkSync(path)
  for(const [file,data] of entries){
    const path=join(output,file)
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,data)
  }
}
// Reuse the lightweight UI shell for Pages. Its text-only mode has no
// design endpoint and loads only static assets from the deployment path.
if(glm){
  const html=page(basePage).toString()
    .replace(' data-live>',' data-live data-glm>')
    .replace('id="source" value="hf2"','id="source" value="glm"')
    .replace('<body data-insitu data-opening>',()=>'<body data-insitu data-opening><script type="application/json" id="notices">'+
      JSON.stringify(notices).replaceAll('<','\\u003c')+'</script>')
  assert(html.includes('data-glm>')&&html.includes('id="source" value="glm"'))
  assert(!/ZHIPU_API_KEY|PREVIEW_TOKEN|id="pelagos-runtime"/.test(html))
  const name=cloud?'Cloudflare':'GLM'
  if(pages){
    const site=html.replace(' data-glm>',' data-glm data-retrieval data-text-only>')
    assert(site.includes('data-glm data-retrieval data-text-only>')&&!site.includes('id="legacyInference"'))
    assert(!site.includes('data-design-api='))
    const {shipModels}=await import('../atlas/models.mjs')
    const entries=shipModels({pages:true})
    const {entries:assets}=await import('../atlas/assets.mjs')
    for(const [file,data] of assets)entries.set(file,data)
    const localIndex='dist/atlas/index-vectors.json'
    const vectors=existsSync(localIndex)?localIndex:'models/index-vectors.json'
    // An absent or stale vector cache can be rebuilt by the local encoder.
    // Never publish stale card descriptions or out-of-order rows.
    let index='null'
    if(existsSync(vectors)){
      const {cards}=await import('../../src/roles/archetypes/catalog.js')
      const {retriever}=await import('../../src/roles/archetypes/search.js')
      const data=readFileSync(vectors)
      try{
        retriever(cards).useIndex(JSON.parse(data))
        index=data
      }catch{console.warn('Stale ship index. The browser will regenerate it locally.')}
    }
    entries.set('index-vectors.json',index)
    const pins=Object.fromEntries([...entries].filter(([file])=>file!=='MODEL-NOTICES.txt')
      .map(([file,data])=>[file,hash(data)]))
    const manifest='<script type="application/json" id="ship-assets">'+JSON.stringify(pins).replaceAll('<','\\u003c')+'</script>'
    const pinned=site.replace('</head>',()=>manifest+'</head>')
    assert(pinned.includes(manifest))
    entries.set('index.html',pinned)
    entries.set('.nojekyll','')
    writePages(entries)
    console.log('SailForge Pages',entries.size,'files,',Buffer.byteLength(pinned),'HTML bytes')
    process.exit(0)
  }
  writeFileSync('release/SailForge-'+name+'.html',html)
  console.log('SailForge',name,Buffer.byteLength(html),'bytes')
  process.exit(0)
}
mkdirSync(directory,{recursive:true})
const single=page(readFileSync(base+'Pelagos-Roles.html','utf8'))
writeFileSync(release+'.html',single)
console.log('Pelagos Live',single.length,'bytes')
if(!process.argv.includes('--quick')){
  const files=['index.html','.nojekyll','THREE-LICENSE.txt','NOTICES.txt','runtime/transformers.min.js',
    'runtime/ort-wasm-simd-threaded.asyncify.mjs','runtime/ort-wasm-simd-threaded.asyncify.wasm']
  const entries=Object.fromEntries(files.map(name=>[name,name==='index.html'?page(basePage):readFileSync(base+'roles-pages/'+name)]))
  const zip=zipSync(entries,{level:6})
  const result=unzipSync(zip)
  for(const file of files)assert(entries[file].equals(result[file]))
  writeFileSync(release+'-Pages.zip',zip)
  const details=b=>({bytes:b.length,sha256:hash(b)})
  writeFileSync(directory+'delivery.json',JSON.stringify({single:details(single),zip:details(zip),
    files:Object.fromEntries(files.map(k=>[k,details(entries[k])]))},null,2))
  console.log('Verified',zip.length,'bytes',files)
}

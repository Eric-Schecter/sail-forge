import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {zipSync,unzipSync} from 'three/addons/libs/fflate.module.js'

const pages=process.argv.includes('--pages')
const cloud=pages||process.argv.includes('--cloudflare')
const glm=cloud||process.argv.includes('--glm')
process.env.PELAGOS_STAGE=glm?'glm':'nova'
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
// The private preview uses a loopback service. The public site embeds only
// an HTTPS address. Never put credentials or model weights in either build.
if(glm){
  const html=page(basePage).toString()
    .replace(' data-live>',' data-live data-glm>')
    .replace('id="source" value="hf2"','id="source" value="glm"')
    .replace('<body data-insitu data-opening>',()=>'<body data-insitu data-opening><script type="application/json" id="notices">'+
      JSON.stringify(notices).replaceAll('<','\\u003c')+'</script>')
    .replace('<div id="message" role="alert"></div>','<div id="message" role="alert"></div><small style="grid-column:1/-1;text-align:center;color:#bed4df;font-size:11px;padding:1px 0 4px">GLM-4.6V-Flash · 生成时将描述和参考图发送至智谱</small>')
  assert(html.includes('data-glm>')&&html.includes('id="source" value="glm"'))
  assert(!/ZHIPU_API_KEY|PREVIEW_TOKEN|id="pelagos-runtime"/.test(html))
  const name=cloud?'Cloudflare':'GLM'
  const result=cloud?html.replace('生成时将描述和参考图发送至智谱','经 Cloudflare 将描述和参考图发送至智谱'):html
  if(pages){
    const origin=process.env.SAILFORGE_WORKER_ORIGIN||'https://sailforge-design.hhh147464939.workers.dev'
    assert(/^https:\/\/[a-z0-9.-]+$/i.test(origin),'Expected an HTTPS origin without a path')
    const output='dist/pages'
    mkdirSync(output,{recursive:true})
    assert(readdirSync(output).every(file=>['.nojekyll','index.html'].includes(file)),'Use an empty Pages directory')
    const site=result.replace(' data-glm>',` data-glm data-design-api="${origin}/api/glm">`)
    assert(site.includes('data-design-api="')&&!site.includes('id="legacyInference"'))
    writeFileSync(output+'/index.html',site)
    writeFileSync(output+'/.nojekyll','')
    console.log('SailForge Pages',Buffer.byteLength(site),'bytes')
    process.exit(0)
  }
  writeFileSync('release/SailForge-'+name+'.html',result)
  console.log('SailForge',name,Buffer.byteLength(result),'bytes')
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

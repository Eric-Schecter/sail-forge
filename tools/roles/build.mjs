import {build} from 'vite'
import {novaPlugin,novaModules,novaNotices} from './nova.mjs'
import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
const license=readFileSync(new URL('../LICENSE',import.meta.resolve('three')),'utf8')
const source='src/roles/'
const textOnly=process.env.PELAGOS_STAGE==='pages'
const embeddedRuntime=!textOnly&&process.env.PELAGOS_STAGE!=='glm'
const output=process.env.PELAGOS_STAGE==='nova'?'.lab/nova/stage/':'release/'
// Keep scene artwork local to each page, including file:// and subdirectory installs.
const entry=readFileSync(source+'index.html','utf8')
  .replace(' data-sight>',process.env.PELAGOS_READING==='1'?'>':process.env.PELAGOS_FORM==='1'?' data-sight data-form>':' data-sight>')
  .replace(/src="\.\/(scenes\/[a-z]+\.webp)"/g,(_,path)=>
    'src="data:image/webp;base64,'+readFileSync(source+path).toString('base64')+'"')
const css=readFileSync(source+'style.css','utf8')
let url=''
if(!textOnly){
  const {loadImage,createCanvas}=await import('../design/canvas.mjs')
  const image=await loadImage('references/galleon.png')
  const sample=createCanvas(897,image.height)
  sample.getContext('2d').drawImage(image,0,0)
  // Lossless, unannotated original artwork. Use the same measurement path as a file.
  url=sample.toDataURL('image/png')
}
const result=await build({configFile:false,plugins:[novaPlugin()],worker:{plugins:()=>[novaModules()]},build:{
  target:'es2022',write:false,lib:{entry:source+'app.js',formats:['iife'],name:'PelagosRoles'},
  minify:'esbuild',rollupOptions:{output:{inlineDynamicImports:true}}
}})
const js=result[0].output.find(item=>item.type==='chunk').code
if(!textOnly&&!js.includes('__EXAMPLE_IMAGE__'))throw Error('Missing sample asset')
export const html=entry.replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+css+'</style>')
  .replace('<link rel="stylesheet" href="./process.css">',()=>'<style>'+readFileSync(source+'process.css','utf8')+'</style>')
  .replace('<link rel="stylesheet" href="./scene-study.css">',()=>'<style>'+readFileSync(source+'scene-study.css','utf8')+'</style>')
  .replace('<link rel="stylesheet" href="./progress-net.css">',()=>'<style>'+readFileSync(source+'progress-net.css','utf8')+'</style>')
  .replace('<link rel="stylesheet" href="./spatial.css">',()=>'<style>'+readFileSync(source+'spatial.css','utf8')+'</style>')
  .replace('<link rel="stylesheet" href="./guide.css">',()=>'<style>'+readFileSync(source+'guide.css','utf8')+'</style>')
  .replace('<link rel="stylesheet" href="./sight.css">',()=>'<style>'+readFileSync(source+'sight.css','utf8')+'</style>')
  .replace('<link rel="stylesheet" href="./visual-controls.css">',()=>'<style>'+readFileSync(source+'visual-controls.css','utf8')+'</style>')
  .replace('<link rel="stylesheet" href="./part-strip.css">',()=>'<style>'+readFileSync(source+'part-strip.css','utf8')+'</style>')
  .replace('<script type="module" src="./app.js"></script>',()=>'<\x21--\n'+license+'\n-->\n<script>'+js.replace(/<\/script/gi,'<\\/script').replace('__EXAMPLE_IMAGE__',()=>url)+'</script>')
// Only standalone offline packages embed the separate Qwen runtime.
const modules='.lab/design/node_modules/'
const runtimeNotices=!embeddedRuntime?[]:[
  '@huggingface/transformers 4.3.2, @huggingface/tokenizers / Apache-2.0',
  readFileSync(modules+'@huggingface/transformers/LICENSE','utf8'),
  '@huggingface/jinja / MIT',readFileSync(modules+'@huggingface/jinja/LICENSE','utf8'),
  'ONNX Runtime Web, commit 8d85527a010e294a26b274749f74294b2a32cec5',
  readFileSync('tools/design/ONNXRuntime-LICENSE.txt','utf8'),
  'Optional Qwen3.5 0.8B and 2B models (not included). Apache-2.0.',
  'https://huggingface.co/onnx-community/Qwen3.5-2B-ONNX-OPT/tree/ed446636739bf426e73c5a00714fd8e010d36c21',
]
export const notices=[
  'SailForge / Third-party software',novaNotices,
  'Three.js r180 / MIT',license,...runtimeNotices,
  'Abridged maritime dictionary extracts from W. H. Smyth, The Sailor’s Word-Book, 1867 (public domain).',
  'https://www.gutenberg.org/ebooks/26000',
  'Multilingual maritime classification data from Wikidata (CC0 1.0), via QLever. https://www.wikidata.org/wiki/Wikidata:Licensing',
  'Derived observations from W. Falconer, G. C. V. Holmes, E. Keble Chatterton (public domain).',
  'https://www.gutenberg.org/ebooks/57705   https://www.gutenberg.org/ebooks/33098   https://www.gutenberg.org/ebooks/73464',
  readFileSync('tools/roles/wordnet-notices.txt','utf8'),
  ...(!embeddedRuntime?[]:[
    'https://huggingface.co/onnx-community/Qwen3.5-0.8B-ONNX-OPT/tree/9a4c21d8f724176b0a7edaaed36303044451886e',
    readFileSync('tools/design/ORT-ThirdPartyNotices.txt','utf8')
  ])
].join('\n\n')
if(embeddedRuntime){
  const shipped=['@huggingface/transformers/dist/transformers.min.js',
    'onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs',
    'onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm']
  const root=output+'roles-pages/runtime/'
  mkdirSync(root,{recursive:true})
  const packed=shipped.map(path=>{
    copyFileSync(modules+path,root+path.split('/').at(-1))
    return gzipSync(readFileSync(modules+path),{level:7}).toString('base64')
  })
  const tag=(id,value)=>'<script type="application/json" id="'+id+'">'+JSON.stringify(value).replaceAll('<','\\u003c')+'</script>'
  const single=html.replace('<body>',()=>'<body>'+tag('pelagos-runtime',packed)+tag('notices',notices))
  writeFileSync(output+'Pelagos-Roles.html',single)
  writeFileSync(output+'roles-pages/NOTICES.txt',notices)
  console.log('Standalone',Buffer.byteLength(single),'bytes')
  writeFileSync(output+'roles-pages/index.html',html)
  writeFileSync(output+'roles-pages/THREE-LICENSE.txt',license)
  writeFileSync(output+'roles-pages/.nojekyll','')
  console.log('Pelagos Roles,',Buffer.byteLength(html),'bytes')
}

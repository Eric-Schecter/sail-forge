import {createServer} from 'node:http'
import {readFile,realpath} from 'node:fs/promises'
import {resolve,extname,sep} from 'node:path'
const root=await realpath('dist/atlas')
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css',
  '.json':'application/json','.wasm':'application/wasm','.onnx':'application/octet-stream','.webp':'image/webp','.txt':'text/plain; charset=utf-8'}
const server=createServer(async(req,res)=>{
  try{
    if(!['GET','HEAD'].includes(req.method))throw Error()
    const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname)
    const file=await realpath(resolve(root,'.'+(path==='/'?'/index.html':path)))
    const type=types[extname(file)]
    if(!file.startsWith(root+sep)||typeof type!=='string')throw Error()
    const bytes=await readFile(file)
    res.writeHead(200,{'Content-Type':type,'Content-Length':bytes.length,'Cache-Control':/\.(wasm|onnx)$/.test(file)?'private, max-age=86400':'no-cache'})
    res.end(req.method==='HEAD'?null:bytes)
  }catch{res.writeHead(404);res.end()}
})
server.listen(Number(process.env.PORT||5198),'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port+'/'))

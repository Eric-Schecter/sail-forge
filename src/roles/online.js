// Nova's shipyard receiver expects a self-contained ship-<number>.gltf File.
// Rewrap the GLB payload directly, so no mesh or texture is re-encoded.
const endpoint=new URL('https://eric-schecter.github.io/nova-editor/')
export async function editorFile(bytes,seed){
  const raw=new DataView(bytes)
  if(raw.getUint32(0,true)!==0x46546c67||raw.getUint32(4,true)!==2||
    raw.getUint32(8,true)!==bytes.byteLength||raw.getUint32(16,true)!==0x4e4f534a)throw Error('船只 GLB 格式无效')
  const length=raw.getUint32(12,true),bin=20+length
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,length)))
  if(raw.getUint32(bin+4,true)!==0x004e4942||doc.buffers?.length!==1||
     doc.buffers[0].byteLength>raw.getUint32(bin,true)||bin+8+raw.getUint32(bin,true)!==bytes.byteLength||
     doc.images?.some(img=>img.uri))throw Error('模型需要包含全部网格与纹理')
  const view=new Uint8Array(bytes,bin+8,doc.buffers[0].byteLength)
  const reader=new FileReader()
  doc.buffers[0].uri=await new Promise((resolve,reject)=>{
    reader.onload=()=>resolve(reader.result)
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(new Blob([view],{type:'application/octet-stream'}))
  })
  const file=new File([JSON.stringify(doc)],'ship-'+seed+'.gltf',{type:'model/gltf+json'})
  if(file.size>128*1024*1024)throw Error('船只超过 Nova Editor 的 128 MiB 上限')
  return file
}

export function openEditor(snapshot,seed){
  const source=location.origin
  if(source!==endpoint.origin&&!/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(source)){
    throw Error('自动传递模型需要从本机启动器或指定的 Pages 站点打开。也可导出 GLB 后在 Nova Editor 中导入。')
  }
  const url=new URL(endpoint)
  url.searchParams.set('shipyard',source)
  // Open synchronously in the user's click. The editor may finish loading
  // before serialization, or vice versa. Only this exact window can receive.
  return new Promise((resolve,reject)=>{
    let popup,file,ready=false,finished=false
    const timer=setTimeout(()=>finish('编辑器未响应。请检查网络，或导出 GLB 手动导入。'),60000)
    const watch=setInterval(()=>{if(popup?.closed)finish('在线编辑窗口已关闭')},600)
    function finish(message){
      if(finished)return
      finished=true
      clearTimeout(timer);clearInterval(watch)
      window.removeEventListener('message',handshake)
      window.removeEventListener('pagehide',leave)
      if(message)reject(Error(message))
      else resolve()
    }
    function leave(){finish('页面已关闭')}
    function send(){
      if(!file||!ready||finished)return
      try{
        if(popup.closed)return finish('在线编辑窗口已关闭')
        popup.postMessage({type:'shipyard-model',file},endpoint.origin)
        finish()
      }catch{finish('无法把船只传给 Nova Editor，请导出 GLB 后手动导入。')}
    }
    function handshake(event){
      if(event.source!==popup||event.origin!==endpoint.origin||event.data?.type!=='nova-editor-ready')return
      ready=true
      send()
    }
    window.addEventListener('message',handshake)
    window.addEventListener('pagehide',leave,{once:true})
    try{
      popup=window.open(url.href,'_blank')
      if(!popup)return finish('浏览器阻止了新标签页。允许弹出窗口后请重试。')
      snapshot().then(bytes=>editorFile(bytes,seed)).then(value=>{file=value;send()}).catch(e=>finish(e.message))
    }catch{finish('无法打开 Nova Editor，请检查浏览器的弹窗设置。')}
  })
}

// Fully convolutional encoder and decoder for a monochrome illustration.
// The output is a spatial tensor, not a predicted vessel class. The weights
// are signed bytes scaled independently per output channel. Only this small
// detector runs on CPU. Qwen continues to use the user's WebGPU adapter.
function expand(layer){
  const {stride,k,b}=layer
  const out=b.length
  const raw=new Int8Array(Uint8Array.from(atob(layer.w),c=>c.charCodeAt(0)).buffer)
  const weights=Float32Array.from(raw,(v,i)=>v*k[i%out])
  return {stride,out,weights,bias:Float32Array.from(b)}
}

// Channel-last convolution. The packed layout puts adjacent output
// channels together, so an input pixel can be shared by all the filters.
function conv(input,layer,final){
  const {w,h,d,data}=input
  const {stride,out,weights,bias}=layer
  const nx=w/stride,ny=h/stride
  const result=new Float32Array(nx*ny*out)
  const r=final?0:1,shape=2*r+1
  const step=d*out
  if(step*shape*shape!==weights.length)throw Error('Incompatible drawing filters')
  for(let y=0,j=0;y<h;y+=stride){
    for(let x=0;x<w;x+=stride,j+=out){
      result.set(bias,j)
      for(let v=-r;v<=r;v++){
        if(y+v<0||y+v>=h)continue
        const first=x<r?0:-r,last=x+r>=w?0:r
        let a=((y+v)*w+x+first)*d
        const end=a+(last-first+1)*d
        let k=((v+r)*shape+r+first)*step
        for(;a<end;a++,k+=out){
          const t=data[a]
          if(t===0)continue
          for(let m=0;m<out;m++)result[j+m]+=t*weights[k+m]
        }
      }
      if(final){
        for(let m=j;m<j+out;m++)result[m]=1/(1+Math.exp(-result[m]))
      }else for(let m=j;m<j+out;m++)if(result[m]<0)result[m]=0
    }
  }
  return {w:nx,h:ny,d:out,data:result}
}

function join(small,skip){
  const {w,h}=skip,d=small.d+skip.d
  const data=new Float32Array(w*h*d)
  for(let y=0,j=0;y<h;y++)for(let x=0;x<w;x++){
    const a=((y>>1)*small.w+(x>>1))*small.d,b=(y*w+x)*skip.d
    for(let t=0;t<small.d;t++)data[j++]=small.data[a+t]
    for(let t=0;t<skip.d;t++)data[j++]=skip.data[b+t]
  }
  return {w,h,d,data}
}

export function pageNet(model){
  const {width:w,height:h}=model
  const weights=model.filters.map(expand)
  return bytes=>{
    if(bytes.length!==w*h*2)throw Error('Incompatible drawing patch')
    let p=0
    const pair=x=>conv(conv(x,weights[p++]),weights[p++])
    const a=pair({w,h,d:2,data:Float32Array.from(bytes,v=>v/255)})
    const b=pair(a),c=pair(b)
    const base=conv(pair(c),weights[p++])
    const u=pair(join(base,c))
    const v=pair(join(u,b))
    return conv(pair(join(v,a)),weights[p++],true)
  }
}

// Use both area-averaged darkness and a darker sample. This keeps fine
// rigging when the original image is much larger than the model's grid.
export function pageBytes({gray,w,h},nx,ny,flip=false,pad=0){
  const out=new Uint8Array(nx*ny*2)
  const ax=w/(nx-2*pad),ay=h/(ny-2*pad)
  for(let j=pad;j<ny-pad;j++)for(let i=pad;i<nx-pad;i++){
    const loX=(i-pad)*ax,hiX=Math.min(w,loX+ax)
    const loY=(j-pad)*ay,hiY=Math.min(h,loY+ay)
    let dark=0,total=0
    for(let y=Math.floor(loY);y<hiY;y++){
      const span=Math.min(y+1,hiY)-Math.max(y,loY)
      for(let x=Math.floor(loX);x<hiX;x++){
        const ink=255-gray[y*w+x]
        dark=Math.max(dark,ink)
        total+=ink*span*(Math.min(x+1,hiX)-Math.max(x,loX))
      }
    }
    const offset=(j*nx+(flip?nx-1-i:i))*2
    const avg=Math.max(0,Math.min(255,total/(ax*ay)))
    out[offset]=Math.round(avg)
    out[offset+1]=Math.round(avg*.31+dark*.69)
  }
  return out
}

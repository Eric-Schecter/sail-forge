import {link,resources} from 'nova-core/WebGL2Program.js'

// The GL ocean pass has already tone-mapped to RGBA8. Grade that image
// separately from the HDR presentation used by the WebGPU path.
const vert=`#version 300 es
void main(){
  gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);
}`
const frag=`#version 300 es
precision highp float;
uniform sampler2D frame;
uniform highp sampler2D hullDepth;
uniform vec4 lamp[9];
uniform int count;
uniform bool dark;
out vec4 color;
void main(){
  vec2 pt=gl_FragCoord.xy;
  ivec2 pixel=ivec2(pt);
  vec3 c=texelFetch(frame,pixel,0).rgb;
  if(dark){
    float warm=smoothstep(.12,.55,c.r-c.b);
    c=mix(c*vec3(.66,.78,.98),c,warm);
    for(int i=0;i<9;++i){
      if(i>=count)break;
      vec4 l=lamp[i];
      vec2 d=(pt-l.xy)/l.w;
      float r=dot(d,d);
      if(r>12.||texelFetch(hullDepth,ivec2(l.xy),0).r<l.z)continue;
      c+=vec3(1.,.44,.105)*(.29*exp(-r)+1.6*exp(-120.*r));
    }
  }else{
    float y=dot(c,vec3(.2126,.7152,.0722));
    c=mix(vec3(y),c,1.15);
    c=smoothstep(vec3(.015),vec3(.97),c)*.55+c*.53;
  }
  color=vec4(c,1.);
}`
export function finishSea(gl){
  return resources(gl,own=>{
    const pass=own('Program',link(gl,{vert,frag}))
    const frame=own('Texture')
    const loc=name=>gl.getUniformLocation(pass,name)
    const count=loc('count'),dark=loc('dark'),lamp=loc('lamp[0]')
    gl.useProgram(pass)
    gl.uniform1i(loc('frame'),0)
    gl.uniform1i(loc('hullDepth'),1)
    gl.useProgram(null)
    let w,h
    return {draw(depth,camera,motion,night){
      const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D,frame)
      if(w!==width||h!==height){
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST)
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w=width,h=height,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
      }
      gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,w,h)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D,depth)
      gl.useProgram(pass)
      gl.uniform1i(dark,motion.night)
      const lights=[]
      if(motion.night){
        camera.updateMatrixWorld()
        for(const {at} of night.lamps){
          const point=at.clone().applyMatrix4(motion.world)
          const distance=-point.clone().applyMatrix4(camera.matrixWorldInverse).z
          const p=point.project(camera)
          if(distance<=0||Math.abs(p.x)>=1||Math.abs(p.y)>=1)continue
          const radius=height*camera.projectionMatrix.elements[5]*night.scale/(2*distance)
          const bias=.32*night.scale*camera.near/(distance*distance)
          lights.push((p.x+1)*w*.5,(p.y+1)*h*.5,(p.z+1)*.5-bias,Math.min(90,radius*1.25))
        }
      }
      if(lights.length)gl.uniform4fv(lamp,lights)
      gl.uniform1i(count,lights.length/4)
      gl.drawArrays(gl.TRIANGLES,0,3)
      gl.useProgram(null)
      gl.bindTexture(gl.TEXTURE_2D,null)
      gl.activeTexture(gl.TEXTURE0)
    }}
  })
}

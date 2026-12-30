import {link,resources} from 'nova-core/WebGL2Program.js'

// Consume Nova's resolved linear frame before the next ocean draw.
const vert=`#version 300 es
void main(){
  gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);
}`
const frag=`#version 300 es
precision highp float;
uniform highp sampler2D frame;
uniform float exposure;
uniform highp sampler2D hullDepth;
uniform vec4 lamp[9];
uniform float ghostTint;
uniform int count;
uniform bool dark;
out vec4 color;
void main(){
  vec2 pt=gl_FragCoord.xy;
  ivec2 pixel=ivec2(pt);
  // Same film curve and sRGB transfer as present.wgsl.
  vec3 x=max(vec3(0.),texelFetch(frame,pixel,0).rgb*exposure);
  vec3 y=clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
  vec3 c=mix(1.055*pow(y,vec3(1./2.4))-.055,12.92*y,lessThanEqual(y,vec3(.0031308)));
  if(dark){
    float warm=smoothstep(.12,.55,c.r-c.b);
    c=mix(c*vec3(.66,.78,.98),c,warm);
    for(int i=0;i<9;++i){
      if(i>=count)break;
      vec4 l=lamp[i];
      vec2 d=(pt-l.xy)/l.w;
      float r=dot(d,d);
      if(r>12.||texelFetch(hullDepth,ivec2(l.xy),0).r<l.z)continue;
      c+=mix(vec3(1.,.44,.105),vec3(.12,.96,.54),ghostTint)*(.29*exp(-r)+1.6*exp(-120.*r));
    }
  }
  color=vec4(c,1.);
}`
export function finishSea(gl){
  return resources(gl,own=>{
    const pass=own('Program',link(gl,{vert,frag}))
    const loc=name=>gl.getUniformLocation(pass,name)
    const count=loc('count'),dark=loc('dark'),lamp=loc('lamp[0]')
    gl.useProgram(pass)
    gl.uniform1i(loc('frame'),0)
    gl.uniform1i(loc('hullDepth'),1)
    gl.useProgram(null)
    const exposure=loc('exposure'),tint=loc('ghostTint')
    return {draw({color,opaque},camera,motion,night){
      const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D,color)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D,opaque)
      gl.useProgram(pass)
      gl.uniform1f(exposure,motion.exposure)
      gl.uniform1i(dark,motion.night)
      gl.uniform1f(tint,motion.ghostTint??0)
      const lights=[]
      if(motion.night){
        camera.updateMatrixWorld()
        for(const {at} of night.lamps){
          const point=at.clone().applyMatrix4(motion.world)
          const distance=-point.clone().applyMatrix4(camera.matrixWorldInverse).z
          const p=point.project(camera)
          if(distance<=0||Math.abs(p.x)>=1||Math.abs(p.y)>=1)continue
          const radius=h*camera.projectionMatrix.elements[5]*night.scale/(2*distance)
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
      gl.bindTexture(gl.TEXTURE_2D,null)
    }}
  })
}

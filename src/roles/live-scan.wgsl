// Construction light in ship-local metres. Wind has already written this
// frame's posed vertices into the Nova stream. No view-aligned progress bar.
struct Light {
  clip:mat4x4f,
  eye:vec4f,     // local eye and strength of the grazing light
  plane:vec4f,   // axis and current coordinate on the edited surface
  scan:vec4f,    // travel in metres, hull length, fade, cloth only
  screen:vec4f,  // physical size, pixels per CSS pixel, hover
  camera:vec4f,  // near, far
}
@group(0) @binding(0) var<uniform> light:Light;
@group(0) @binding(1) var<storage,read> stream:array<vec4f>;
@group(0) @binding(2) var<storage,read> seeds:array<vec4f>;
@group(0) @binding(3) var depth:texture_depth_multisampled_2d;

fn project(p:vec3f)->vec4f {
  let v=light.clip*vec4f(p,1.);
  return vec4f(v.xy,(v.z+v.w)*.5,v.w);
}
fn distanceToBand(p:vec3f)->f32 {
  return dot(p,light.plane.xyz)-light.plane.w;
}

struct Surface {
  @builtin(position) p:vec4f,
  @location(0) normal:vec3f,
  @location(1) view:vec3f,
  @location(2) hem:vec2f,
  @location(3) band:f32,
}
@vertex fn vs(@builtin(vertex_index) i:u32,@builtin(instance_index) sheet:u32)->Surface {
  let local=stream[i*5u].xyz;
  var o:Surface;
  o.p=project(local);
  o.normal=stream[i*5u+1u].xyz;
  o.view=light.eye.xyz-local;
  o.hem=vec2f(stream[i*5u+2u].y,f32(sheet));
  o.band=distanceToBand(local);
  return o;
}
@fragment fn fs(s:Surface)->@location(0) vec4f {
  let n=s.normal*inverseSqrt(max(dot(s.normal,s.normal),.00001));
  let rim=1.-clamp(abs(dot(n,normalize(s.view))),0.,1.);
  let d=min(s.hem.x,1.-s.hem.x)/max(fwidth(s.hem.x),.00001);
  let hem=(1.-smoothstep(0.,6.,d))*s.hem.y;
  if(light.screen.w>.5){
    let edge=clamp(hem+.55*rim*rim,0.,1.);
    return vec4f(vec3f(1.,.59,.18)*(.20+.74*edge),.12+.26*edge);
  }
  let energy=(.009+.79*rim*rim*rim+1.65*hem)*light.eye.w;
  let base=vec3f(1.,.716,.364)*energy;
  // Keep the line narrow when the slicing plane grazes a curved panel.
  // A deck almost parallel to the plane must not flash as a solid patch.
  // Convert projected slope to stroke width and fade near tangency.
  let slope=fwidth(s.band)*light.screen.z;
  let width=clamp(slope,.00006*light.scan.y,.006*light.scan.y);
  let q=s.band/max(width,.00001);
  let tangentFade=smoothstep(.000025,.00039,slope/light.scan.y);
  let activeLight=light.scan.z*tangentFade*select(1.,s.hem.y,light.scan.w>.5);
  let crest=(1.-smoothstep(.43,1.37,abs(q)))*activeLight;
  let echo=(1.-smoothstep(.16,.86,abs(q+4.3)))*activeLight;
  let halo=exp2(-abs(q)*select(.23,.44,q>0.))*activeLight;
  let line=vec3f(4.4,2.33,.87)*crest+vec3f(.91,.29,.045)*echo;
  let glow=vec3f(1.23,.34,.041)*halo;
  return vec4f(base+glow+line,clamp(.82*halo+.52*echo,0.,1.));
}

struct Grain {
  @builtin(position) p:vec4f,
  @location(0) uv:vec2f,
  @location(1) @interpolate(flat) energy:vec2f,
}
fn local(i:u32)->vec3f {return stream[5u*i].xyz;}
@vertex fn grains(@builtin(vertex_index) id:u32,@builtin(instance_index) index:u32)->Grain {
  let seed=seeds[index];
  let i=u32(seed.x);
  let a=local(i);
  let b=local(i+1u);
  let c=local(i+2u);
  let anchor=a+(b-a)*seed.y+(c-a)*seed.z;
  let normal=cross(b-a,c-a);
  let n=normal*inverseSqrt(max(dot(normal,normal),.000000001));
  let facing=select(-n,n,dot(n,light.eye.xyz-anchor)>0.);
  let r=fract(seed.w*vec4f(97.21,311.94,53.3,1347.17));
  let travel=distanceToBand(anchor)/light.scan.x;
  let t=travel+(r.x-.5)*.075;
  let fade=smoothstep(-.21,-.025,t)*(1.-smoothstep(.19,.52,t))*light.scan.z;
  let lift=smoothstep(-.018,.48,t);
  let angle=r.y*6.2831853;
  let scatter=vec3f(cos(angle),.85+1.45*r.z,sin(angle));
  let path=(scatter*.031+facing*.035)*light.scan.y;
  let p=project(anchor+path*lift);
  let finish=project(anchor);
  let size=light.screen.xy;
  let dir=(finish.xy/max(finish.w,.01)-p.xy/max(p.w,.01))*size;
  let tangent=select(vec2f(1.,0.),dir/max(.001,length(dir)),length(dir)>.01);
  let across=vec2f(-tangent.y,tangent.x);
  let uv=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(1,1),
                        vec2f(-1,-1),vec2f(1,1),vec2f(-1,1))[id];
  let radius=light.screen.z*(.68+1.32*r.w*r.w*r.w);
  let stretch=1.+.72*lift;
  let shift=(uv.x*stretch*tangent+uv.y*across)*radius*4.4;
  var o:Grain;
  o.p=vec4f(p.xy+shift*2.*p.w/size,p.zw);
  o.uv=uv*4.4;
  o.energy=vec2f(fade*(.71+.29*r.y),r.w);
  if(fade<.006 || p.w<=.01){o.p=vec4f(2.,2.,0.,1.);}
  return o;
}
fn metres(z:f32)->f32 {
  let near=light.camera.x;
  let far=light.camera.y;
  return near*far/(far-z*(far-near));
}
@fragment fn dust(g:Grain)->@location(0) vec4f {
  let q=vec2i(g.p.xy);
  // Nova's main depth includes the ship, sails and moving sea.
  let z=min(min(textureLoad(depth,q,0),textureLoad(depth,q,1)),
            min(textureLoad(depth,q,2),textureLoad(depth,q,3)));
  if(metres(g.p.z)>metres(z)+.00075*light.scan.y){discard;}
  let dd=dot(g.uv,g.uv);
  let core=1.-smoothstep(.14,1.52,dd);
  let halo=exp2(-dd*.34);
  let alpha=min(1.,core+.41*halo)*g.energy.x;
  let tint=mix(vec3f(1.,.56,.115),vec3f(1.,.992,.83),core);
  return vec4f(tint*alpha,alpha);
}

// Instance positions are metres in ship-local coordinates. Extrude only the
// stroke width in pixels. The shared Nova depth contains ship AND water.
struct Frame {
  clip: mat4x4f,
  screen: vec4f, // physical pixels, pixels per CSS pixel, directed path
  view: vec4f,   // near, far, ship length, sea
}
struct Mark {
  a: vec4f, // local start + stroke half-width / radius
  b: vec4f, // local end + node or line type
  tint: vec4f,
}
@group(0) @binding(0) var<uniform> f: Frame;
@group(0) @binding(1) var<storage, read> marks: array<Mark>;
@group(0) @binding(2) var depth: texture_depth_multisampled_2d;
struct Pixel {
  @builtin(position) p: vec4f,
  @location(0) @interpolate(linear) uv: vec2f,
  @location(1) @interpolate(flat) id: u32,
}
@vertex fn vs(@builtin(vertex_index) vid:u32, @builtin(instance_index) id:u32)->Pixel {
  var out:Pixel;
  let m=marks[id];
  let a=f.clip*vec4f(m.a.xyz,1.);
  let b=f.clip*vec4f(m.b.xyz,1.);
  let corner=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(1,1),
                            vec2f(-1,-1),vec2f(1,1),vec2f(-1,1))[vid];
  let t=corner.x*.5+.5;
  let size=f.screen.xy;
  let ratio=f.screen.z;
  let isLine=m.b.w<.5;
  let extent=m.a.w*ratio;
  let arrow=isLine && m.b.w>=0. && f.screen.w>.5;
  let halfSize=select(extent+2.1*ratio+1.,7.5*ratio+1.,arrow);
  var pos=a;
  var shift=corner*halfSize;
  out.uv=shift;
  if(isLine){
    let dir=(b.xy/max(b.w,.01)-a.xy/max(a.w,.01))*size;
    let ortho=vec2f(-dir.y,dir.x)/max(length(dir),.001);
    pos=mix(a,b,t);
    shift=ortho*halfSize*corner.y;
    let pixels=length(dir)*.5;
    let sight=f.screen.w>1.5;
    let along=select(-100.*ratio,(t-select(.58,.5,sight))*pixels,pixels>select(30.,50.,sight)*ratio);
    out.uv=vec2f(along,corner.y*halfSize);
  }
  // The host camera has -w..w clip z. Nova's perspective depth is 0..w.
  out.p=vec4f(pos.xy+2.*shift*pos.w/size,(pos.z+pos.w)*.5,pos.w);
  if(min(a.w,b.w)<.01){out.p=vec4f(2,2,0,1);}
  out.id=id;
  return out;
}
fn metres(z:f32)->f32{
  return f.view.x*f.view.y/(f.view.y-z*(f.view.y-f.view.x));
}
fn nearest(q:vec2i)->f32{
  return min(min(textureLoad(depth,q,0),textureLoad(depth,q,1)),
             min(textureLoad(depth,q,2),textureLoad(depth,q,3)));
}
// On-demand picking uses the same last submitted transform and depth as
// the field. Reject a node behind the hull, a sail or a wave.
@group(0) @binding(4) var<storage,read_write> probes:array<vec4f>;
@compute @workgroup_size(1) fn pick(@builtin(global_invocation_id) id:vec3u){
  let probe=probes[id.x];
  let p=f.clip*vec4f(probe.xyz,1.);
  let uv=p.xy/p.w*vec2f(.5,-.5)+.5;
  let q=vec2i(uv*f.screen.xy);
  let delta=metres((p.z/p.w+1.)*.5)-metres(nearest(q));
  let visible=p.w>.01&&all(uv>=vec2f(0.))&&all(uv<vec2f(1.))&&delta<=probe.w*f.view.z;
  probes[id.x].w=select(0.,1.,visible);
}
@fragment fn fs(i:Pixel)->@location(0) vec4f{
  let m=marks[i.id];
  let q=vec2i(i.p.xy);
  let z=nearest(q);
  let hidden=metres(i.p.z)-metres(z)>f.view.z*.001;
  // -2 is an exact armature centreline. Only expose its screened
  // segments at sea. All network links retain the normal depth test.
  if(m.b.w< -1.5){
    if(f.view.w<.5 || !hidden){discard;}
  }else if(hidden){discard;}
  let isLine=m.b.w<.5;
  let directed=isLine && m.b.w>=0. && f.screen.w>.5;
  let sight=directed && f.screen.w>1.5;
  let r=m.a.w*f.screen.z*select(1.,1.85,sight);
  let uv=abs(i.uv);
  let nodeDistance=select(select(length(uv),uv.x+uv.y,m.b.w>1.5),max(uv.x,uv.y),m.b.w>2.5);
  var d=select(nodeDistance,uv.y,isLine);
  // The arrowhead points from the recorded source to its destination.
  // Use exactly the same contribution tint, alpha and depth test.
  if(directed){
    let along=i.uv.x;
    let a=select(5.5,6.7,sight)*f.screen.z;
    let arrow=max(-along-a, .9*uv.y+.43*(along-a));
    // A stop bar distinguishes a negative term even without colour.
    let stop=max(abs(along)-1.75*f.screen.z,uv.y-5.85*f.screen.z);
    let tip=select(arrow,stop,sight && m.tint.r<m.tint.b);
    d=min(d,r+tip);
  }
  // A constant AA kernel and dark keyline keep marks legible on cloth,
  // bright sky and wood. Neither selection nor elapsed time enters here.
  let core=1.-smoothstep(r-.65,r+.65,d);
  let stroke=f.screen.z*select(1.16,select(.51,.9,sight),isLine);
  let coverage=1.-smoothstep(r+stroke-.55,r+stroke+.55,d);
  let tint=mix(vec3f(.011,.051,.081),m.tint.rgb,core);
  let alpha=m.tint.a*coverage;
  return vec4f(tint*alpha,alpha);
}

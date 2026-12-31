// The first pass solves one displacement per *indexed* cloth point. The
// second pass stitches the running gear and expands positions + normals
// into the same triangle stream used by all Nova views of this ship.
struct Point {
  rest:vec4f,       // local XYZ, fraction across panel
  normal:vec4f,     // resting normal, fraction down panel
  panel:vec4f,      // pressure axis XZ, scale in metres, gust phase
  grid:vec4f,       // row stride, kind, attachment coordinates
}
struct Air { wind:vec4f, gain:f32, stow:f32 }
struct Path { folded:vec4f, arc:vec4f }
@group(0) @binding(0) var<uniform> air:Air; // seconds, m/s, direction XZ, launch blend
@group(0) @binding(1) var<storage,read> points:array<Point>;
@group(0) @binding(2) var<storage,read_write> bent:array<vec4f>;
@group(0) @binding(3) var<storage,read> offsets:array<u32>;
@group(0) @binding(4) var<storage,read_write> stream:array<vec4f>;
@group(0) @binding(5) var<storage,read> paths:array<Path>;
const pi=3.14159265;

fn displacement(p:Point)->vec3f {
  let wind=air.wind;
  let u=p.rest.w;
  let v=p.normal.w;
  let kind=u32(p.grid.y);
  let speed=wind.y;
  let t=wind.x*(.72+.036*speed);
  let strength=clamp(.11+.092*speed,0.,1.65);
  let dir=normalize(wind.zw);
  let phase=p.panel.w;
  let gust=sin(1.91*t-phase)+.42*sin(3.14*t-.6*phase+.8);
  let scale=p.panel.z;

  if(kind==4u){
    // Replace the still sculpted fold with a travelling flag wave. The
    // hoist stays exactly where it was and the gold trim follows the cloth.
    if(u==0.){return vec3f(0.);}
    let wave=9.7*u-6.8*t+.74*phase+.75*v+.31*gust;
    let reach=scale*u;
    let arc=reach*(.046+.056*strength);
    let dz=arc*(1.13*sin(wave)+.31*sin(wave*1.75+1.4))+
      reach*(dir.y*.20+.04*gust);
    let dy=arc*(.46*cos(.73*wave)+.14*sin(1.44*wave)+.19*gust);
    return vec3f(.14*arc*cos(wave),p.panel.x+dy-p.rest.y,p.panel.y+dz-p.rest.z);
  }

  // Yards, tack and clews are constrained. The loose foot and leeches
  // have their own travelling ripples with a shorter wavelength.
  if(v==0. || (v==1. && (kind!=0u || u==0. || u==1.))){return vec3f(0.);}
  let span=sin(pi*u);
  let drop=sin(pi*v);
  let load=strength*(.64+.36*abs(dot(dir,p.panel.xy)));
  let lateral=dot(dir,vec2f(-p.panel.y,p.panel.x));
  let front=2.64*t-phase-4.08*v-3.21*lateral*u;
  let pressure=.11+.31*gust+.22*sin(front)+.11*sin(1.77*front+.5);
  let ripple=sin(13.*u+6.6*v-5.4*t-phase)+.43*sin(19.*u-9.4*v-7.8*t);
  let edge=pow(abs(2.*u-1.),3.);
  var bend=pressure*span*drop;
  var lift=0.;
  if(kind==0u){
    let foot=v*v*v*span;
    bend+=.075*ripple*drop+.19*edge*drop*sin(8.5*v-4.35*t+phase);
    bend+=foot*(.42*sin(front+.55)+.24*ripple+.17);
    lift=foot*(.19*cos(front)+.08*ripple);
  }else if(kind==1u){
    // Triangles taper to a single clew. Reduce high frequencies near it.
    bend+=drop*(.18+.19*u)*sin(front-4.*u)+.078*drop*ripple*(1.-v);
    lift=.11*drop*(1.-u)*cos(front);
  }else if(kind==2u){
    bend+=drop*(.11*ripple+.25*u*u*sin(front+v));
  }else{
    // The first fifth stays at the mast. The bamboo bows in one slow
    // arc across the fan. Only the faster flutter dies at each batten.
    let aft=clamp((u-.2)/.8,0.,1.);
    let arch=4.*aft*(1.-aft);
    let flex=drop*(.68*arch+.46*aft);
    let strip=sin(7.*pi*v);
    bend=flex*(.21+.20*gust+.11*sin(front))+
      strip*strip*arch*(.15*pressure+.055*ripple);
  }
  var travel=bend*scale*load;
  if(travel<0.){
    let clearance=p.grid.z;
    travel=travel*clearance/sqrt(clearance*clearance+travel*travel);
  }else{
    // Rising tension limits the forward throw as the cloth goes taut.
    let tension=1.24*scale;
    travel=travel*tension/sqrt(tension*tension+travel*travel);
  }
  return vec3f(p.panel.x*travel,lift*scale*load,p.panel.y*travel);
}

@compute @workgroup_size(64)
fn billow(@builtin(global_invocation_id) gid:vec3u){
  let i=gid.x;
  if(i>=arrayLength(&bent)){return;}
  let p=points[i];
  var travel=vec3f(0.);
  if(air.gain>0.){travel=air.gain*displacement(p);}
  if(air.stow>0. && p.grid.y!=4.){
    let path=paths[i];
    let t=smoothstep(0.,1.,(air.stow-path.folded.w)*path.arc.w);
    travel=travel*(1.-t)*(1.-t)+path.folded.xyz*t+path.arc.xyz*(4.*t*(1.-t));
  }
  bent[i]=vec4f(travel,0.);
}

fn position(i:u32)->vec3f {
  return points[i].rest.xyz+bent[i].xyz;
}

@compute @workgroup_size(64)
fn stitch(@builtin(global_invocation_id) gid:vec3u){
  let i=gid.x;
  if(i>=arrayLength(&points)){return;}
  let p=points[i];
  let stride=u32(p.grid.x);
  var n=p.normal.xyz;
  var delta:vec3f;
  if(i<arrayLength(&bent)){
    delta=bent[i].xyz;
    let l=i-select(1u,0u,p.rest.w==0.);
    let r=i+select(1u,0u,p.rest.w==1.);
    let a=i-select(stride,0u,p.normal.w==0.);
    let b=i+select(stride,0u,p.normal.w==1.);
    let raw=cross(position(b)-position(a),position(r)-position(l));
    if(dot(raw,raw)>1e-14){
      let normal=normalize(raw);
      n=select(-normal,normal,dot(n,normal)>0.);
    }
  }else{
    // Sample the exact triangulated sheet, including diagonal interpolation.
    let j=u32(p.grid.y);
    let x=p.grid.z;
    let y=p.grid.w;
    let side=bent[j+1u].xyz;
    let lower=bent[j+stride].xyz;
    if(x+y<1.){
      delta=(1.-x-y)*bent[j].xyz+x*side+y*lower;
    }else{
      delta=(x+y-1.)*bent[j+stride+1u].xyz+(1.-y)*side+(1.-x)*lower;
    }
    // Running sheets are pinned at the other end. Mast collars travel
    // vertically with the gaff and follow the rake of this particular mast.
    delta=mix(delta*p.panel.x,vec3f(-p.panel.z*delta.y,delta.y,0.),p.panel.y);
  }
  for(var k=offsets[i];k<offsets[i+1u];k++){
    let dst=offsets[k]*5u;
    stream[dst]=vec4f(p.rest.xyz+delta,stream[dst].w);
    stream[dst+1u]=vec4f(n,stream[dst+1u].w);
  }
}

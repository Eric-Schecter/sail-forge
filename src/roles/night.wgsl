// Sky directions stay in world space when the camera orbits the ship.
fn stars(uv:vec2f, density:f32)->vec3f{
  let p=uv*density;
  let tile=floor(p);
  let id=hash2(tile);
  let position=vec2f(hash2(tile+7.1),hash2(tile-17.2))*.74+.13;
  let d=length(fract(p)-position);
  let size=.039+.065*pow(id,28.);
  let color=mix(vec3f(.38,.62,1.),vec3f(1.,.83,.56),hash2(tile+8.9));
  return color*smoothstep(.78,1.,id)*(1.-smoothstep(.006,size,d))*(.35+1.3*id);
}
fn nightSky(ray:vec3f)->vec3f{
  let moon=normalize(scene.night.yzw);
  let altitude=max(.0,ray.y);
  let d=length(ray-moon);
  let uv=vec2f(atan2(ray.x,ray.z),asin(clamp(ray.y,-1.,1.)));
  let horizon=vec3f(.021,.041,.078);
  var sky=mix(vec3f(.002,.006,.024),horizon,exp(-altitude*9.));
  let halo=vec3f(.37,.65,1.)*(.037*exp(-d*5.)+.14*exp(-d*23.)+.22*exp(-d*69.));
  let sheet=ray.xz/(altitude+.11)*1.47+scene.ship.z*vec2f(.007,.002);
  let n=noise(sheet)*.54+noise(sheet*2.12)*.26+noise(sheet*4.56)*.14+noise(sheet*9.1)*.06;
  let veil=smoothstep(.41,.78,n)*smoothstep(0.,.043,altitude);
  let starlight=stars(uv,64.)+stars(uv+9.2,121.)*.46;
  sky+=starlight*smoothstep(.012,.13,altitude)*(1.-veil)*smoothstep(.029,.094,d);
  sky+=halo+veil*(vec3f(.004,.009,.022)+halo*.37);
  // Soft limb, lunar maria and highlands. The same bearing lights the sea.
  let lunar=(ray.xy-moon.xy)/.018;
  let rock=.53*noise(lunar*3.)+.31*noise(lunar*8.)+.16*noise(lunar*23.);
  let disk=vec3f(.72,.86,1.)*(.77+1.62*smoothstep(.28,.73,rock))*(1.-veil*.38);
  return mix(sky,disk,1.-smoothstep(.017,.0182,d));
}

fn moonSea(sea:vec3f,p:vec3f,ray:vec3f)->vec3f{
  let moon=normalize(scene.night.yzw);
  let line=abs(ray.x*moon.z-ray.z*moon.x);
  let alignment=max(0.,dot(ray.xz,moon.xz));
  let wave=noise(p.xz*vec2f(.91,3.4)+scene.waterPhase[2].xy);
  // Blend fine, world-locked glints into a distant silver path before
  // their wavelength drops below a pixel at the horizon.
  let detail=smoothstep(.016,.135,-ray.y);
  let shimmer=pow(alignment,12.)*exp(-line*15.)*mix(.18,smoothstep(.46,.84,wave),detail);
  let surface=sea*vec3f(.65,.85,1.12)+vec3f(.12,.29,.58)*shimmer;
  let mist=vec3f(.02,.039,.076)+vec3f(.014,.028,.052)*exp(-length(ray-moon)*6.);
  return mix(mist,surface,.2+.8*smoothstep(.0,.063,-ray.y));
}

// Split the lantern light into a small depth-tested glow and narrow broken
// reflections. Test the emitter itself so sails can occlude the halo.
fn lanternLight(world:vec3f,ray:vec3f,water:bool)->vec3f{
  var energy=0.;
  if(water&&length((scene.worldToHull*vec4f(world,1.)).xz)>2.*scene.ship.x){return vec3f(0.);}
  let eye=scene.eye.xyz;
  let distanceToEye=distance(world,eye);
  let dimensions=vec2f(textureDimensions(hullDepth));
  let r=scene.right.xyz;
  let u=scene.up.xyz;
  var scatter=0.;
  if(water){
    scatter=noise(world.xz*vec2f(.97,2.82)+scene.waterPhase[2].zw)*.62+
      noise(world.xz*vec2f(2.1,6.73)+scene.waterPhase[3].xy)*.38;
  }
  for(var i=0;i<9;i++){
    let lamp=scene.lamps[i];
    if(lamp.w==0.){break;}
    let scale=abs(lamp.w);
    let v=lamp.xyz-eye;
    let along=dot(v,ray);
    if(along<=0.){continue;}
    let gap=length(v-along*ray)/scale;
    if(gap<2.4 && distanceToEye>along-.36*scale){
      let z=dot(v,scene.forward.xyz);
      let uv=.5+vec2f(dot(v,r)/dot(r,r),-dot(v,u)/dot(u,u))*.5/max(.01,z);
      let pixel=vec2i(uv*dimensions);
      if(metres(textureLoad(hullDepth,pixel,0).x)>z-.35*scale){
        energy+=.45*exp(-gap*2.4)+.085*exp(-gap*1.45);
      }
    }
    if(water){
      let mirror=v-vec3f(0.,2.*lamp.y,0.);
      let diff=cross(ray,mirror)/scale;
      let width=abs(diff.y+.7*(scatter-.5));
      let fall=length(diff.xz);
      let strand=(1.-smoothstep(.0,1.35,width))*(1.-smoothstep(.12,3.8,fall));
      energy+=strand*smoothstep(.4,.78,scatter)*.57;
    }
  }
  return mix(vec3f(1.,.33,.052),vec3f(.035,.79,.33),scene.ghostTint)*energy;
}

// Preview-only brass lanterns. Eight facets connect the foot, post,
// glass and cap. Use the same 4x depth attachment and pose as the deck.
struct PostVertex {
  @builtin(position) clip:vec4f,
  @location(0) profile:vec3f,
}
@vertex fn lanternPost(@builtin(vertex_index) vertex:u32,@builtin(instance_index) i:u32)->PostVertex{
  let lamp=scene.lamps[i];
  var out:PostVertex;
  if(lamp.w<=0.){
    out.clip=vec4f(0.,0.,-1.,1.);
    out.profile=vec3f(0.);
    return out;
  }
  let rings=array<vec2f,8>(
    vec2f(.055,-1.16),vec2f(.046,-.26),vec2f(.16,-.2),vec2f(.126,-.155),
    vec2f(.153,.16),vec2f(.19,.185),vec2f(.055,.29),vec2f(.001,.33));
  let corner=array<vec2u,6>(vec2u(0,0),vec2u(0,1),vec2u(1,0),vec2u(1,0),vec2u(0,1),vec2u(1,1))[vertex%6u];
  let ring=rings[vertex/48u+corner.y];
  let angle=f32(vertex/6u%8u+corner.x)*.78539816;
  let offset=vec3f(cos(angle)*ring.x,ring.y,sin(angle)*ring.x)*lamp.w;
  let relative=lamp.xyz+(transpose(scene.worldToHull)*vec4f(offset,0.)).xyz-scene.eye.xyz;
  let w=dot(relative,scene.forward.xyz);
  let r=scene.right.xyz;
  let u=scene.up.xyz;
  let n=scene.eye.w;
  let f=scene.right.w;
  out.clip=vec4f(dot(relative,r)/dot(r,r),dot(relative,u)/dot(u,u),f/(f-n)*(w-n),w);
  out.profile=vec3f(ring.y,f32(corner.x),cos(angle+.72));
  return out;
}
@fragment fn lanternGlass(p:PostVertex)->@location(0) vec4f{
  let brass=vec3f(.28,.091,.014)*(.56+.39*p.profile.z);
  let pane=abs(p.profile.x)<.159 && abs(p.profile.y-.5)<.447;
  let glass=mix(vec3f(10.,4.3,.73),vec3f(.168,7.3,2.08),scene.ghostTint);
  return vec4f(mix(brass,select(brass,glass,pane),1.-scene.forward.w),1.);
}

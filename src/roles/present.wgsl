// Nova renders linear RGBA16F samples. Resolve to a premultiplied canvas so
// fine lines keep their MSAA coverage over the shipyard's CSS background.
struct Presentation {
  eye: vec4f,
  right: vec4f,
  up: vec4f,
  forward: vec4f,
  floor: vec4f,
  lightSpace: mat4x4f,
  worldToHull: mat4x4f,
  ship: vec4f,
  sunlight: vec4f,
  bank: vec4f, // oars per side, forward m/s, wake length in metres, smoothed m/s
  strokes: array<vec4f,56>,
  night: vec4f, // enabled, direction towards the moon
  lamps: array<vec4f,9>,
  ghostTint: f32,
  keelOffset: f32,
  waterPhase: array<vec4f,4>,
}
@group(0) @binding(0) var hdr: texture_2d<f32>;
@group(0) @binding(1) var<uniform> scene: Presentation;

@group(0) @binding(2) var depths: texture_depth_multisampled_2d;
@group(0) @binding(3) var sun: texture_depth_2d;
@group(0) @binding(4) var pcf: sampler_comparison;
@group(0) @binding(5) var hullDepth: texture_2d<f32>;
@group(0) @binding(6) var reflected: texture_2d<f32>;
@group(0) @binding(7) var bilinear: sampler;
@group(0) @binding(8) var halfBreadth: texture_2d<f32>;
@group(0) @binding(9) var reflectionZ: texture_depth_multisampled_2d;
@group(0) @binding(10) var beforeWater: texture_2d<f32>;

fn metres(depth:f32)->f32 {
  let n=scene.eye.w;
  let f=scene.right.w;
  return (n*f)/(f-depth*(f-n));
}
fn visibility(world:vec3f)->f32 {
  let light=scene.lightSpace*vec4f(world,1.);
  let uv=light.xy*vec2f(.5,-.5)+vec2f(.5);
  let ds=1./vec2f(textureDimensions(sun));
  let threshold=light.z-.00025;
  let a=textureSampleCompareLevel(sun,pcf,uv,threshold);
  let b=textureSampleCompareLevel(sun,pcf,uv+ds*vec2f(-.9,.45),threshold);
  let c=textureSampleCompareLevel(sun,pcf,uv+ds*vec2f(.9,-.45),threshold);
  let d=textureSampleCompareLevel(sun,pcf,uv+ds*vec2f(.45,.9),threshold);
  let e=textureSampleCompareLevel(sun,pcf,uv+ds*vec2f(-.45,-.9),threshold);
  return (a*2.+b+c+d+e)/6.;
}

fn hash2(p:vec2f)->f32 {
  var k=fract(p.xyx*vec3f(.1031,.103,.0973));
  k+=dot(k,k.yzx+33.33);
  return fract((k.x+k.y)*k.z);
}
fn noise(p:vec2f)->f32{
  let a=floor(p);
  let f=fract(p);
  let t=f*f*(3.-2.*f);
  // Wrap each lattice corner before hashing, including the far side
  // of a cell crossing the 1024-unit seam used by writeWaterPhase.
  let corners=vec4f(a,a+1.);
  let q=corners-1024.*floor(corners/1024.+.5);
  return mix(mix(hash2(q.xy),hash2(q.zy),t.x),mix(hash2(q.xw),hash2(q.zw),t.x),t.y);
}
// Ship-local contact and a rippled reflection. The independent Nova pass
// already handles the sky, sun, crests and shadowing of the water itself.
fn nearShip(world:vec3f,dir:vec3f,ndc:vec2f,depth:f32,sea:vec3f)->vec3f{
  let len=scene.ship.x;
  // The chart is packed in full-beam units. Foam and wake widths use
  // one hull's beam and mirrored distances from the nearest keel.
  let beam=scene.ship.y-2.*scene.keelOffset;
  let p=(scene.worldToHull*vec4f(world,1.)).xyz;
  if(length(p.xz)>len*2.1){return sea;}
  let wind=clamp(scene.ship.w*.05,0.,1.);
  let lookup=p.xy/vec2f(len,scene.ship.y*2.)+.5;
  let breadth=textureSampleLevel(halfBreadth,bilinear,lookup,0.).r*scene.ship.y*.5;
  let across=abs(abs(p.z)-scene.keelOffset);
  let gap=length(max(vec2f(abs(p.x)-len*.5,across-breadth),vec2f(0)));
  let scale=clamp(beam*.088,.4,1.25);
  let local=gap/scale;
  let flow=world.xz/scale;
  let f1=noise(flow*vec2f(.67,1.42)+scene.waterPhase[0].xy);
  let f2=noise(flow*vec2f(1.15,3.7)+scene.waterPhase[0].zw);
  let f3=noise(flow*vec2f(2.48,8.2)+scene.waterPhase[1].xy);
  let ripples=vec2f(f1-.5,(f1-.5)*.38+(f2-.5)*.66+(f3-.5)*.32);
  let width=clamp(local*.12,.03,1.);
  let amplitude=(.027+wind*.124)*width;
  let uv=ndc*.5+.5+ripples*vec2f(.45,1.56)*amplitude;
  let radius=vec2f(.0013,.0023)*(.45+width);
  let sample0=textureSampleLevel(reflected,bilinear,uv,0.);
  let sample1=textureSampleLevel(reflected,bilinear,uv+radius,0.);
  let sample2=textureSampleLevel(reflected,bilinear,uv-radius,0.);
  let reflectedColor=sample0*.46+sample1*.27+sample2*.27;
  let texel=vec2i(uv*vec2f(textureDimensions(reflected)));
  let zMirror=textureLoad(reflectionZ,texel,0);
  let d=metres(zMirror)-metres(depth);
  let overlap=smoothstep(-.7,.25,d)*(1.-smoothstep(len*.65,len*1.45,d));
  let fresnel=pow(1.-clamp(abs(normalize(dir).y),0.,1.),3.);
  let reflectedLight=reflectedColor.rgb/max(.001,reflectedColor.a);
  let strength=(.17+.76*fresnel)*overlap*(1.-.55*wind)*(.78+.36*f3);
  let mirrored=mix(reflectedLight*.56/(1.+reflectedLight),min(reflectedLight*.64,vec3f(1.6)),scene.night.x);
  let gloss=mix(sea,mirrored,strength*reflectedColor.a);
  // Small disturbed patches only where the current blades enter the water.
  // Rows are stored in station order, port then starboard. Check the
  // nearest station and its neighbours instead of searching the entire bank.
  var surface=gloss;
  if(scene.bank.x>0. && abs(p.x)<len*.55 && abs(p.z)<beam*.6+len*.392){
    let n=i32(scene.bank.x);
    let base=select(0,n,p.z>0.);
    let first=scene.strokes[base].x;
    let last=scene.strokes[base+n-1].x;
    let centre=i32(round(f32(n-1)*(p.x-first)/max(.001,last-first)));
    var wash=0.;
    for(var j=max(0,centre-1);j<=min(n-1,centre+1);j++){
      let stroke=scene.strokes[base+j];
      let delta=(p.xz-stroke.xy)/stroke.z;
      let r=length(delta*vec2f(.83,1.15)+ripples*.36);
      let curl=1.-smoothstep(.05,.32,abs(r-.71-.19*delta.x));
      wash=max(wash,stroke.w*(1.-smoothstep(.14,.94,r)+.46*curl));
    }
    if(wash>.001){
      let flecks=noise(flow*11.+scene.waterPhase[1].zw);
      let spray=mix(vec3f(.25,.59,.65),vec3f(.89,.98,1.),smoothstep(.33,.78,flecks));
      surface=mix(gloss,spray,clamp(wash*(.13+.82*flecks)*(.97-.55*wind),0.,.86));
    }
  }
  // The wash stays on the water, while its envelope follows the hull.
  // Leave two broken ridges and a quieter churned channel behind the
  // stern. Grow them only as far as the ship has actually sailed.
  let immersed=1.-smoothstep(.02,.69,scene.forward.w);
  let speed=scene.bank.y;
  let drive=(.82*smoothstep(0.,2.6,speed)+.18*smoothstep(2.,5.7,speed))*immersed;
  let aft=-p.x-.46*len;
  let tint=mix(mix(scene.sunlight.rgb,vec3f(.82,.94,1.),.47),vec3f(.065,.18,.31),scene.night.x);
  if(drive>0. && aft>-.09*len && aft<1.46*len){
    let trail=max(0.,aft);
    let pace=scene.bank.w;
    let end=min(scene.bank.z,len*min(1.46,.52*pace));
    let fade=smoothstep(-.09*len,.07*len,aft)*(1.-smoothstep(end*.54,end+.01,trail));
    let spread=beam*.31+trail*.235;
    let wakeWidth=beam*.13+trail*.072;
    let edge=across-spread+(.64*ripples.x+.3*ripples.y)*wakeWidth;
    let ridge=1.-smoothstep(.03,1.25,abs(edge)/wakeWidth);
    let churn=(1.-smoothstep(.02,1.08,across/spread))*(1.-smoothstep(0.,len*.98,trail));
    let broken=smoothstep(.38,.79,.36*f1+.44*f2+.32*f3);
    let wash=immersed*smoothstep(0.,3.2,pace)*fade*(ridge*.77+churn*.66);
    let bubbles=mix(vec3f(.062,.34,.40)*(1.-.88*scene.night.x),tint,broken);
    surface=mix(surface,bubbles,clamp(wash*(.22+.78*broken),0.,.78));
  }
  // An unbuilt station has no water contact. Keep actual reflections but
  // never leave a line of sheltered water or foam under an empty preview.
  if(breadth<=0. || scene.forward.w>=.69){return surface;}
  // A narrow bow wave peels off the measured waterline on each side.
  // The crest breaks up and fades as it clears the forward shoulder.
  let run=.46*len-p.x;
  if(drive>0. && run>0. && run<.57*len){
    let parting=max(0.,run-.05*len);
    let ridge=across-breadth-parting*.23+scale*ripples.y*.92;
    let wash=1.-smoothstep(.04,.86,abs(ridge)/(scale+parting*.086));
    let fade=smoothstep(0.,.07*len,run)*(1.-smoothstep(.13*len,.57*len,run));
    let froth=smoothstep(.32,.76,.4*f1+.42*f2+.31*f3);
    let crest=mix(vec3f(.08,.43,.49)*(1.-.88*scene.night.x),tint,froth);
    surface=mix(surface,crest,drive*fade*wash*(.32+.59*froth));
  }
  // Water immediately around the planking is sheltered. Break the line
  // into small, wind-dependent flecks rather than drawing a white outline.
  let shelter=exp(-local*.50)*(.70+.16*f1);
  let wet=surface*mix(vec3f(1.),vec3f(.17,.39,.45),shelter);
  let spray=(f1*.45+f2*.36+f3*.35+.27*wind)-local*.29;
  let bow=smoothstep(.10,.39,p.x/len)*drive;
  let foam=smoothstep(.42,.8,spray+.18*bow)*min(.97,.41+.57*wind+.39*bow);
  return mix(surface,mix(wet,tint,foam),smoothstep(0.,beam*.008,breadth)*immersed);
}

@vertex fn fullscreen(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let xy = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return vec4f(xy * 2.0 - vec2f(1.0), 0.0, 1.0);
}
fn srgb(v: vec3f) -> vec3f {
  let x = max(vec3f(0.0), v);
  return select(1.055 * pow(x, vec3f(1.0/2.4)) - 0.055, x * 12.92, x < vec3f(0.0031308));
}
fn film(v: vec3f) -> vec3f {
  let x = max(vec3f(0.0), v);
  return clamp((x*(2.51*x + .03))/(x*(2.43*x + .59) + .14),vec3f(0),vec3f(1));
}
fn ring(r: f32, at: f32, fw: f32) -> f32 {
  return 1.0 - smoothstep(0.0, fw, abs(r-at));
}
// A chart under the keel, anchored in world space. Kept out of exported mesh data.
fn chart(ndc: vec2f) -> vec4f {
  let dir = scene.forward.xyz + ndc.x * scene.right.xyz + ndc.y * scene.up.xyz;
  let ground = scene.eye.xyz + dir * ((scene.floor.x-scene.eye.y)/min(dir.y,-.0001));
  let p = ground.xz / scene.floor.y;
  let r = length(p);
  let fw = max(fwidth(r)*.75,.0012);
  let lines = .21*ring(r,.892,fw) + .14*ring(r,.825,fw) + .08*ring(r,.754,fw) + .065*ring(r,.587,fw);
  let tick = atan2(p.y, p.x)*57.2957795;
  let ticks = (.085*(1.0-smoothstep(.1,.34,abs(fract(tick+.5)-.5)))*smoothstep(.861,.867,r)
          + .12*(1.0-smoothstep(.02,.06,abs(fract(tick*.2+.5)-.5)))*smoothstep(.841,.847,r))
          * (1.0-smoothstep(.874,.882,r));
  let visibility = smoothstep(.014,.16,-dir.y) * smoothstep(0.,.12,(scene.eye.y-scene.floor.x)/scene.floor.y);
  let sun = (.094*(1.0-smoothstep(.09,1.0,r)) + lines + ticks)*visibility;
  let shadow = .88*exp(-dot(p*vec2f(2.55,6.7),p*vec2f(2.55,6.7)))*visibility;
  return vec4f(mix(sun*vec3f(.48,.74,.80),vec3f(.009,.034,.066),shadow),sun*(1.-shadow)+shadow);
}
@fragment fn display(@builtin(position) coord: vec4f) -> @location(0) vec4f {
  let pixel = textureLoad(hdr, vec2i(coord.xy), 0);
  let a = clamp(pixel.a,0.,1.);
  var linear = pixel.rgb/max(a,.0001);
  let ndc = coord.xy / vec2f(textureDimensions(hdr)) * vec2f(2.,-2.) + vec2f(-1.,1.);
  if(scene.floor.w > .5 && a > .0){
    let q=vec2i(coord.xy);
    let depth=min(min(textureLoad(depths,q,0),textureLoad(depths,q,1)),
                  min(textureLoad(depths,q,2),textureLoad(depths,q,3)));
    let dir=scene.forward.xyz+ndc.x*scene.right.xyz+ndc.y*scene.up.xyz;
    let world=scene.eye.xyz+dir*metres(depth);
    let water=scene.up.w>.5 && depth<textureLoad(hullDepth,q,0).r;
    if(depth<1.){
      if(water){
        if(scene.night.x>0.){linear=moonSea(linear,world,normalize(dir));}
        linear=nearShip(world,dir,ndc,depth,linear);
      }else{
        linear*=mix(vec3f(.45,.53,.65),vec3f(1.),visibility(world));
      }
    }else if(scene.night.x>0.){
      linear=nightSky(normalize(dir));
    }
    if(scene.night.x>0.){
      linear+=lanternLight(world,normalize(dir),water)*(1.-scene.forward.w);
    }
  }
  let mat = srgb(film(linear*scene.floor.z));
  var behind = vec4f(0.);
  if(scene.floor.y > .0){
    behind = chart(ndc);
    if(scene.up.w>.5){
      // Both resolves contain the very same sail, mast and rigging poses.
      // Allow the hull below the waterline to disappear with the chart.
      let q=vec2i(coord.xy);
      let hull=textureLoad(beforeWater,q,0);
      let coverage=clamp(hull.a,0.,1.);
      var shade=hull.rgb/max(coverage,.0001);
      if(coverage>.0){
        let dir=scene.forward.xyz+ndc.x*scene.right.xyz+ndc.y*scene.up.xyz;
        let p=scene.eye.xyz+dir*metres(textureLoad(hullDepth,q,0).r);
        shade*=mix(vec3f(.45,.53,.65),vec3f(1.),visibility(p));
      }
      let rgb=srgb(film(shade*scene.floor.z));
      let dock=vec4f(rgb*coverage,coverage)+behind*(1.-coverage);
      let t=1.-scene.forward.w;
      let mixSea=t-.78*ndc.y*t*(1.-t);
      return mix(dock,vec4f(mat*a,a),mixSea);
    }
    // Soft sky bounce behind the dry dock only. The moving directional
    // light and its real shadow projection do the work on the timbers.
    if(scene.ship.x>0.){
      let night=scene.ship.z;
      let horizon=scene.ship.y;
      let sun=vec2f(.67*scene.ship.w,.24);
      let delta=(ndc-sun)*vec2f(1.31,1.);
      let haze=exp(-dot(delta,delta)*1.24);
      let daylight=mix(vec3f(.081,.148,.195),vec3f(.185,.284,.331),haze);
      let sky=mix(daylight,vec3f(.027,.056,.131)+haze*vec3f(.042,.086,.155),night);
      let color=mix(sky,vec3f(.801,.423,.203),horizon*haze*.63);
      let strength=scene.ship.x*(.49+.33*max(night,horizon));
      behind+=vec4f(color,1.)*strength*(1.-behind.a);
    }
  }
  return vec4f(mat*a,a) + behind*(1.-a);
}

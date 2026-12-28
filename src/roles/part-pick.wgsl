// Rasterise only the cursor neighbourhood from the posed Nova stream.
// The camera basis and near/far planes are the ones used to present this frame.
struct Selection {
  eye:vec4f,
  right:vec4f,
  up:vec4f,
  forward:vec4f,
  world:mat4x4f,
  crop:vec4f,      // centre in NDC, scale from main buffer to tile
  origin:vec4f,    // pixel address of tile origin
}
@group(0) @binding(0) var<uniform> view:Selection;
@group(0) @binding(1) var<storage,read> stream:array<vec4f>;
@group(0) @binding(2) var visible:texture_depth_multisampled_2d;

struct Sample {
  @builtin(position) pos:vec4f,
  @location(0) @interpolate(flat) face:u32,
  @location(1) localX:f32,
}
@vertex fn project(@builtin(vertex_index) i:u32)->Sample {
  let p=stream[i*5u].xyz;
  let q=(view.world*vec4f(p,1.)).xyz-view.eye.xyz;
  let r=view.right.xyz;
  let u=view.up.xyz;
  let xy=vec2f(dot(q,r)/dot(r,r),dot(q,u)/dot(u,u));
  let w=dot(q,view.forward.xyz);
  let n=view.eye.w;
  let f=view.right.w;
  let z=f/(f-n)*(w-n);
  var o:Sample;
  o.pos=vec4f((xy-view.crop.xy*w)*view.crop.zw,z,w);
  o.face=1u+i/3u;
  o.localX=p.x;
  return o;
}
@fragment fn identify(s:Sample)->@location(0) vec2u {
  let at=vec2i(floor(s.pos.xy)+view.origin.xy);
  if(any(at<vec2i(0))||any(at>=vec2i(textureDimensions(visible)))){discard;}
  // The actual scene depth also contains the waves. Allow the farthest
  // covered MSAA sample at silhouettes so a slender spar stays clickable.
  let back=max(max(textureLoad(visible,at,0),textureLoad(visible,at,1)),
               max(textureLoad(visible,at,2),textureLoad(visible,at,3)));
  if(s.pos.z>back+.000002){discard;}
  return vec2u(s.face,bitcast<u32>(s.localX));
}

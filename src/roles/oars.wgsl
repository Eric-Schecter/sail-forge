struct Corner {
  position: vec3f, outputIndex: u32,
  normal: vec3f, pin: u32,
}
@group(0) @binding(0) var<storage,read> corners: array<Corner>;
@group(0) @binding(1) var<storage,read> frames: array<mat4x4f>;
@group(0) @binding(2) var<storage,read_write> ship: array<f32>;

@compute @workgroup_size(64)
fn row(@builtin(global_invocation_id) id: vec3u){
  if(id.x>=arrayLength(&corners)){return;}
  let src=corners[id.x];
  let basis=frames[src.pin];
  let p=basis*vec4f(src.position,1.);
  let n=basis*vec4f(src.normal,0.);
  let k=src.outputIndex*20u;
  ship[k]=p.x;ship[k+1u]=p.y;ship[k+2u]=p.z;
  ship[k+4u]=n.x;ship[k+5u]=n.y;ship[k+6u]=n.z;
}

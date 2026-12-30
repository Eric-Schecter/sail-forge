import weights from './weights.js'
import v2Weights from './weights-v2.js'
import {features,hullConditions} from './conditions.js'

const v1={weights,inputs:11,width:40}
const v2={weights:v2Weights,inputs:features.length+6,width:56}
const modelFor=options=>options.loftVersion===2?v2:v1
// The viewer also opens saved activations. Match the complete trace shape
// before reading any rows so a different decoder cannot yield bogus edges.
export function decoderWeights({input,hidden,output}){
  const model=[v1,v2].find(m=>m.inputs===input.length&&hidden.length===2&&
    hidden.every(layer=>layer.length===m.width)&&output.length===55)
  if(!model)throw Error('船体网络记录维度不匹配')
  return model.weights
}
for(const model of [v1,v2]){
  const {inputs,width}=model
  if(model.weights.length!==(inputs+1)*width+(width+1)*(width+55)||!model.weights.every(Number.isFinite))
    throw Error('船体网络权重无效')
}

// CVAE conditional decoder. The encoder is only used for training.
const types = ['caravel', 'galleon', 'fluyt']
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))

function condition(options) {
  const {type,length,beam,seed,hullMix}=options
  if (!types.includes(type) || !Number.isFinite(length) || !Number.isFinite(beam) ||
      length <= 0 || beam <= 0 || !Number.isFinite(seed)) {
    throw new TypeError('Expected a known ship type, positive dimensions and a numeric seed')
  }
  const model=modelFor(options)
  const x = new Float32Array(model.inputs)
  if (Array.isArray(hullMix) && hullMix.length === 3 && hullMix.every(n => Number.isInteger(n) && n >= 0) &&
      hullMix[0] + hullMix[1] + hullMix[2] === 1000) {
    for (let i=0;i<3;i++) x[i]=hullMix[i]/1000
  } else x[types.indexOf(type)] = 1
  if(model===v2)x.set(hullConditions(options,x.subarray(0,3)))
  else{
    x[3] = clamp((length / beam - 3.8) / 1.5, -1, 1)
    x[4] = clamp((length - 35) / 17, -1, 1)
  }
  let state = seed >>> 0
  const uniform = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296
  }
  for (let i = x.length-6; i < x.length; i += 2) {
    const r = Math.sqrt(-2 * Math.log(uniform()))
    const angle = 2 * Math.PI * uniform()
    x[i] = clamp(r * Math.cos(angle), -2.15, 2.15)
    x[i + 1] = clamp(r * Math.sin(angle), -2.15, 2.15)
  }
  return x
}

function decodeCPU(x,hidden,{width,weights}) {
  let offset = 0
  for (const size of [width, width, 55]) {
    const y = new Float32Array(size)
    for (let i = 0; i < size; i++) {
      let sum = 0
      for (let j = 0; j < x.length; j++) sum += x[j] * weights[offset++]
      sum += weights[offset++]
      y[i] = size === 55 ? sum : Math.tanh(sum)
    }
    if(size===width)hidden.push(Array.from(y))
    x = y
  }
  return x
}

// Cross-check exported decoder values against NumPy before spline fairing.
export function decodeControls(inputs,version){
  const model=version===2?v2:v1
  if(inputs.length!==model.inputs||!inputs.every(Number.isFinite))throw Error('船体网络输入无效')
  return decodeCPU(inputs,[],model)
}

// One workgroup handles all layers. Each invocation computes one neuron.
// After each barrier, the entire preceding layer is available to every lane.
function kernel({width,inputs}){
  const second=(inputs+1)*width,output=second+(width+1)*width
  return `
@group(0) @binding(0) var<storage, read> w: array<f32>;
@group(0) @binding(1) var<storage, read> x: array<f32>;
@group(0) @binding(2) var<storage, read_write> y: array<f32>;
var<workgroup> a: array<f32, ${width}>;
var<workgroup> b: array<f32, ${width}>;

@compute @workgroup_size(64)
fn main(@builtin(local_invocation_index) i: u32) {
  if (i < ${width}u) {
    let offset = i * ${inputs+1}u;
    var sum = 0.0;
    for (var j = 0u; j < ${inputs}u; j++) { sum += x[j] * w[offset + j]; }
    a[i] = tanh(sum + w[offset + ${inputs}u]);
  }
  workgroupBarrier();
  if (i < ${width}u) {
    let offset = ${second}u + i * ${width+1}u;
    var sum = 0.0;
    for (var j = 0u; j < ${width}u; j++) { sum += a[j] * w[offset + j]; }
    b[i] = tanh(sum + w[offset + ${width}u]);
  }
  workgroupBarrier();
  if (i < 55u) {
    let offset = ${output}u + i * ${width+1}u;
    var sum = 0.0;
    for (var j = 0u; j < ${width}u; j++) { sum += b[j] * w[offset + j]; }
    y[i] = sum + w[offset + ${width}u];
  }
  // Read back the two real workgroup layers alongside the 55 control values.
  // No second CPU pass or reconstructed neural activations for the viewer.
  if (i < ${width}u) {
    y[55u + i] = a[i];
    y[${55+width}u + i] = b[i];
  }
}`
}

let gpuDevice
async function createDevice() {
  const adapter = await globalThis.navigator?.gpu?.requestAdapter()
  if (!adapter) return null
  const device = await adapter.requestDevice()
  device.lost.then(() => { gpuDevice=v1.gpu=v2.gpu=undefined })
  return device
}
async function prepareGPU(model) {
  const {inputs,width,weights}=model
  const device=await (gpuDevice??=createDevice())
  if(!device)return null
  const pipeline = await device.createComputePipelineAsync({
    layout: 'auto',
    compute: { module: device.createShaderModule({ code: kernel(model) }), entryPoint: 'main' }
  })
  const make = (size, usage) => device.createBuffer({ size, usage })
  const u = GPUBufferUsage
  const params = make(weights.byteLength, u.STORAGE | u.COPY_DST)
  device.queue.writeBuffer(params, 0, weights)
  const input = make(inputs * 4, u.STORAGE | u.COPY_DST)
  const output = make((55 + 2*width) * 4, u.STORAGE | u.COPY_SRC)
  const group = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [params, input, output].map((buffer, binding) => ({ binding, resource: { buffer } }))
  })
  return async x => {
    // Writes and submissions are ordered. Give concurrent calls separate readbacks.
    const read = make(output.size, u.COPY_DST | u.MAP_READ)
    try {
      device.queue.writeBuffer(input, 0, x)
      const cmd = device.createCommandEncoder()
      const pass = cmd.beginComputePass()
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, group)
      pass.dispatchWorkgroups(1)
      pass.end()
      cmd.copyBufferToBuffer(output, 0, read, 0, output.size)
      device.queue.submit([cmd.finish()])
      await read.mapAsync(GPUMapMode.READ)
      const result = new Float32Array(read.getMappedRange()).slice()
      if (!result.every(Number.isFinite) || result[38] < 0.5) throw new Error('Invalid hull inference')
      return result
    } finally {
      read.destroy()
    }
  }
}

// Open cubic B-spline basis for 11 control points, clamped at stem and stern.
const knots = [0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 8, 8, 8]
const basis = Array.from({ length: 65 }, (_, station) => {
  const u = station / 8
  const v = new Float64Array(14)
  v[Math.min(10, Math.floor(u) + 3)] = 1
  for (let p = 1; p <= 3; p++) {
    for (let i = 0; i < 14 - p; i++) {
      const left = knots[i + p] - knots[i]
      const right = knots[i + p + 1] - knots[i + 1]
      v[i] = (left ? (u - knots[i]) / left * v[i] : 0)
           + (right ? (knots[i + p + 1] - u) / right * v[i + 1] : 0)
    }
  }
  return v.subarray(0, 11)
})

// Contribution of a control column to a fractional section before fairing.
// Kept here so inspection always uses the kernel's own spline basis.
export function controlBasis(column,station) {
  const i = Math.max(0, Math.min(63, Math.floor(station)))
  return basis[i][column] + (station - i) * (basis[i + 1][column] - basis[i][column])
}

export function sectionsFrom(points) {
  // Fair the curves together. Bound the few extreme latent samples that
  // would extend the deck past the widest section or close the stem.
  for (let i = 0; i < 11; i++) {
    points[i] = Math.min(points[i], points[33 + i])
  }
  points[10] = points[43] = .01
  const sections = basis.map(row => {
    const at = offset => {
      let y = 0
      for (let i = 0; i < 11; i++) y += points[offset + i] * row[i]
      return y
    }
    return {
      width: at(0), rise: at(11), keel: at(22),
      belly: at(33), fullness: clamp(at(44), .45, .85)
    }
  })
  const max = Math.max(...sections.map(s => s.belly))
  for (const s of sections) {
    s.width /= max
    s.belly /= max
  }
  return sections
}

// A fresh provisional loft during design. The CPU path uses the very same
// weights, but does not queue work on the busy text model's WebGPU device.
export function draftSections(options) {
  return sectionsFrom(decodeCPU(condition(options), [],modelFor(options)))
}

/** t=0 is the stern. Widths use half-beam, heights use full beam. */
export async function inferHull(options) {
  const start = performance.now()
  const model=modelFor(options)
  const x = condition(options)
  let points
  try {
    const gpu = await (model.gpu ??= prepareGPU(model))
    if (gpu) points = await gpu(x)
  } catch (error) {
    model.gpu = Promise.resolve(null)
    console.warn('WebGPU inference unavailable. Running the hull decoder on CPU.', error)
  }
  const cut=55+model.width
  const hidden=points?[Array.from(points.subarray(55,cut)),Array.from(points.subarray(cut))]:[]
  const decoded=points?points.subarray(0,55):decodeCPU(x,hidden,model)
  // Capture the actual decoder vectors before the end-station clamps.
  const vectors={input:Array.from(x),hidden,output:Array.from(decoded)}
  const sections = sectionsFrom(decoded)
  return { backend: points ? 'WebGPU' : 'CPU', ms: performance.now() - start, sections, vectors }
}

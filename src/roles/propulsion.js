import {strokePhase} from './oar-drive.js'

// All distances are in metres. Keep the ocean clock when changing ships,
// but never give a new hull the previous ship's momentum or wake.
export function resetPassage(sea,at=sea.time){
  sea.advanced=at
  sea.distance=sea.speed=sea.pace=sea.wake=0
  sea.stow=undefined
}

// Add the ship's eastward travel to the water textures, never the model
// matrix. Fold each layer after scaling so non-integer frequencies stay
// continuous when the noise lattice wraps (see noise in present.wgsl).
export function writeWaterPhase(out,offset,{time,distance=0,plan}){
  const beam=plan.beam-2*(plan.keelOffset??0)
  const flow=distance/Math.max(.4,Math.min(1.25,beam*.088))
  const phase=x=>x-1024*Math.floor(x/1024+.5)
  const put=(x,z)=>{out[offset++]=phase(x);out[offset++]=phase(z)}
  put(.67*flow-.48*time,-.28*time)
  put(1.15*flow+.23*time,-.88*time)
  put(2.48*flow-1.1*time,-.46*time)
  put(11*flow-1.72*time,-.95*time)
  put(.91*distance-.37*time,.41*time)
  put(.97*(distance-.39*time),2.82*.26*time)
  put(2.1*(distance-.39*time),6.73*.26*time)
}

// A preview model for a fixed heading. Longer hulls have a higher speed
// ceiling, and stronger winds give diminishing returns as we approach it.
// Use the running gear's actual travel, including mid-hoist reversals.
export function advancePassage(sea,{length,rigged,pairs=0},wind,stow){
  const t=sea.time
  if(sea.advanced===undefined||t<sea.advanced)resetPassage(sea,0)
  const start=sea.advanced,dt=t-start,from=sea.stow??stow
  sea.stow=stow
  sea.advanced=t
  if(!dt)return
  const limit=.84*Math.sqrt(length)
  const full=rigged?limit*Math.tanh(.82*wind/limit):0
  const rowing=Math.min(2.05,1.78*Math.sqrt(2.5*pairs/length))
  const inertia=rowing?2.35:1.38
  // Subdivide to keep the loaded half of each stroke and the tracking
  // response consistent even across low frame rates and capture seeks.
  const steps=Math.ceil(dt*60),h=dt/steps
  const blend=-Math.expm1(-h/inertia),track=-Math.expm1(-h)
  for(let i=0;i<steps;i++){
    const furled=from+(stow-from)*((i+.5)/steps)
    const sail=full*(1-furled)**2*(1+2*furled)
    let target=sail
    if(rowing){
      // Positive half-sine with mean one. The oars add less thrust at
      // full sail, yet supply the entire drive with the canvas stowed.
      const pull=Math.PI*Math.max(0,Math.sin(strokePhase(start+(i+.5)*h)))
      target+=pull*(Math.hypot(sail,rowing)-sail)
    }
    const dv=(target-sea.speed)*blend
    const dx=target*h-inertia*dv
    sea.speed+=dv
    sea.distance+=dx
    // Only the CPU ocean sampler needs total distance. Both backends
    // consume at most a ship and a half of freshly disturbed water.
    sea.wake=Math.min(sea.wake+dx,1.5*length)
    // One second of smoothing for camera lag and the trailing foam.
    // The bow, oars and waterline still use the instantaneous motion.
    sea.pace+=(dx/h-sea.pace)*track
    // Settle completely below 2 cm/s. Keep the waves and flags running.
    if(!rowing&&!sail&&sea.speed<.02)sea.speed=sea.wake=0
  }
}

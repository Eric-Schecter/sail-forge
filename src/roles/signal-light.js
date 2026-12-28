// The same transfer curves are used by the ship-local WebGPU pass, the
// compact inspector and the optional 2D decoder. Nothing reads the timer,
// selected candidate, visible subset or the largest activation in a frame.
export const activationLight=x=>Math.sqrt(Math.min(1,Math.abs(x)))
export const scoreLight=x=>Math.sqrt(Math.abs(x)/(1+Math.abs(x)))
export const contributionLight=(x,scale)=>Math.abs(x)/(Math.abs(x)+scale)

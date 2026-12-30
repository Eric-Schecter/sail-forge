// These are construction variables, never a ship ID or a predicted role.
// The same numeric convention is used by the training data generator.
export const axes=['peak','stern','entry','waist','mid','bow','tail','draft','round','tuck','rake','rocker']
export const features=['caravel','galleon','fluyt','aspect','length',...axes]
const bound=v=>Math.max(-1,Math.min(1,v))
export function hullConditions({hull={},length,beam},mix){
  const out=Float32Array.from([...mix,bound((length/beam-4.51)/2.09),bound((length-40)/28),
    ...axes.map(k=>k==='peak'?bound(((hull.peak??47)-47)/18):bound((hull[k]??0)/100))])
  if(out.length!==features.length||!out.every(Number.isFinite))throw Error('船体造型参数无效')
  return out
}

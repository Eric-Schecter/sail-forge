// Material decisions see the same masked phrases in training and in the
// shipyard. A retrieved card contributes physical properties, never its ID.
export const styleRevision='finish-clause-1'
export const styleInputs=520
export function styleContext(p){
  if(!p)return Array(8).fill(0)
  const d=p.deck
  return [p.length/65,p.beam/p.length*3,d.guns/2,d.oars/28,d.decor/2,
    d.raised/48,p.rig.masts.length/5,(d.ram||0)/60]
}
export function stylePhrases(sentence){
  // The edit placeholders are 甲船 and 乙船. Keep the 甲 in 铁甲船 or 装甲船.
  const parts=sentence.normalize('NFKC').toLowerCase().replace(/(?<![铁鐵鉄装裝钢鋼护護铠鎧])甲船|乙船/g,' ')
    .split(/[,。;!?、\n]+|但是|同时|并且|不过/).map(s=>s.trim()).filter(Boolean)
  // Bound the extra encoder calls on long pasted briefs.
  return [...new Set(parts.length>6?[...parts.slice(0,5),parts.slice(5).join(',')]:parts)]
}

// Keep original deck origins separate from the editable design. Only
// bounded station positions and one optional telescope placement persist.
export function verifiedLayout(data){
  const list=data?.stations
  if(!Array.isArray(list)||list.length>5||
    !list.every((x,i)=>Number.isInteger(x)&&x>=9&&x<=90&&(!i||x-list[i-1]>=14)))return
  const layout={stations:list.slice()}
  const pos=data.scope
  if(Array.isArray(pos)&&pos.length===3&&Number.isInteger(pos[0])&&pos[0]>=0&&pos[0]<=15&&
      [-1,1].includes(pos[1])&&[.61,.47,.72].includes(pos[2]))layout.scope=pos.slice()
  return layout
}
export function deckPlan(plan,layout){
  if(!layout)return plan
  return {...plan,rig:{...plan.rig,masts:layout.stations.map(x=>({x}))}}
}
export function refitContext(ship){
  const program=ship.construction?.surface?.program
  return {layout:ship.layout??verifiedLayout({stations:ship.plan.rig.masts.map(m=>m.x),scope:program?.scopePlacement}),
    keepClear:program?.keepClear??[]}
}

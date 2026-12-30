import {Box3,Group,Mesh} from 'three'
import {vec,workshop} from '../mesh.js'
import {draftSections} from '../loft/index.js'
import {reshape} from '../design/shape.js'
import {shipwright,X} from '../design/hull.js'
import {rig} from '../design/rig.js'
import {drawingMaterials} from './draft-paint.js'
import {sailKinds} from './sail-workshop.js'
import {breadthChart} from './contact.js'

const sailParts=new Set(['Square sails','Lateen','Gaff sails','Battened sails','Headsails','Spritsail'])
const hullParts=new Set(['Hull','Hull relief','Broadside','Beakhead','Figurehead','Carved serpent','Sterncastle','Sun canopy','Stern gallery','Stern rail',
  'Quarterdeck','Forecastle','Deck stairs','Working deck','Thwarts'])
const goldTrim=new Set(['gold','brass','hemp','oak','red'])
const rear=new Set(['lights','walk','crest','wings'])
const point=a=>Array.isArray(a)?a[0]:a
const sample=(pts,n)=>pts.length<=n?pts:Array.from({length:n},(_,i)=>pts[Math.round(i*(pts.length-1)/(n-1))])

// Reuse the production hull, gun layout, afterhouse, sail surfaces and
// clearance rules. A reduced workshop skips tiny fittings, resamples the
// same parametric patches and emits a separate, disposable indexed mesh.
export function makeDraft(draft){
  const {key,plan,fields,final,manual,keelOnly,stationsOnly}=draft
  const {materials,material}=drawingMaterials(draft)
  const mesh=workshop(materials)
  const {masts}=plan.rig
  const main=masts.reduce((a,b)=>a&&a.h>=b.h?a:b,null)
  const detail=final||manual,hasJib=detail||!!fields.jib,hasBeak=detail||!!fields.beak
  const sternView=rear.has(key)
  let part='Hull',note='',mast=-1
  const anchors={},guides=[],ranges=[]
  let panelId=0,mainEdge=false
  const mark=(key,p)=>{anchors[key]=p.clone()}
  const accepts=()=>{
    if(part==='Hull')return draft.scene||!note.includes('栏杆')&&!note.includes('舷侧护条')
    if(part==='Beakhead')return hasJib||hasBeak
    if(part==='Stern rail')return detail||!!fields.stern
    if(part==='Stays')return hasJib
    if(part==='Standing rigging'||part==='Pennants')return false
    return hullParts.has(part)||part==='Masts'||part==='Yards'||sailParts.has(part)
  }
  function inspected(name){
    const k=draft.via.key
    if(part==='Masts')return k==='count'||k==='height'
    if(part==='Hull relief')return k==='detail'
    if(part==='Broadside')return k==='guns'&&name!=='black'||k==='detail'&&name==='brass'
    if(part==='Hull'){
      if(k==='stern'||k==='aft')return note.includes('艉楼')
      if(k==='fore')return note.includes('艏楼')
      if(k==='stem')return note.includes('龙骨')
      if(k==='paint')return name==='paint'
      if(k==='free')return note.includes('舷侧护条')
      return (k==='size'||k==='beam')&&name==='hull'
    }
    if(part==='Sterncastle'||part==='Sun canopy')return k==='house'
    if(part==='Stern gallery')return k==='lights'&&name==='window'||k==='walk'&&name==='walnut'||
      (k==='crest'||k==='wings')&&goldTrim.has(name)
    if(part==='Beakhead'||part==='Figurehead'||part==='Carved serpent')return k==='beak'
    if(part==='Headsails'||part==='Spritsail')return k==='jib'||k==='cloth'&&name==='canvas'
    if(sailParts.has(part)||part==='Yards')return k==='s'+mast||k==='span'||k==='cloth'&&name==='canvas'||
      k==='symbol'&&name==='rose'||k==='edge'&&goldTrim.has(name)
    return false
  }
  function slot(name){
    if(draft.via&&inspected(name))return material('via')
    if(part==='Masts'&&(['count','height'].includes(key)||draft.scene&&key==='s'+mast&&masts[mast]?.sail==='bare'))return material('hot')
    if((part==='Sterncastle'||part==='Sun canopy')&&key==='house'&&name!=='window'&&name!=='brass')return material('hot')
    if(part==='Hull'&&((key==='fore'&&note.includes('艏楼'))||
       ((key==='aft'||key==='stern')&&note.includes('艉楼'))))return material('hot')
    if(part==='Broadside'&&key==='guns'&&name!=='black')return material('hot')
    if(part==='Stern gallery'&&sternView){
      if((key==='lights'&&name==='window')||(key==='walk'&&name==='walnut')||
          ((key==='crest'||key==='wings')&&goldTrim.has(name)))return material('hot')
    }
    if((sailParts.has(part)||part==='Yards')&&goldTrim.has(name)){
      if(part==='Headsails'||part==='Spritsail')return material(key==='jib'?'hot':'wire')
      return material(['s'+mast,'sails','span'].includes(key)?'hot':'wire')
    }
    if(part==='Beakhead'&&key==='jib'&&name==='spar')return material('hot')
    if(['Figurehead','Carved serpent','Beakhead'].includes(part)&&key==='beak')return material('hot')
    if(name==='canvas'&&plan.paint.border&&part==='Square sails')name='edged'
    return material(name)
  }
  const shop={
    flyingJibs:true,
    part(value){
      part=value;note=''
      if(value==='Masts')mast++
      // Keep the gallery batches independent for the detail viewport.
      mesh.part(value==='Stern gallery'?value:'Draft')
    },
    note(text){note=text},
    grid(name,nx,ny,fn,flip,cut){
      if(!accepts())return
      const panel=sailParts.has(part)
      if(panel){
        const center=point(fn(.5,.5))
        if(name==='rose')mark('symbol',point(fn(.76,.51)))
        const target=part==='Headsails'||part==='Spritsail'?'jib':'s'+mast
        if(!anchors[target])mark(target,center)
        if(!anchors.cloth)mark('cloth',center)
        // A gaff, lateen or battened main has an edge too. Prefer the
        // decorated panel, then the lower panel on the tallest mast.
        if(target!=='jib'&&(!anchors.edge||name==='rose'||masts[mast]===main&&!mainEdge)){
          mark('edge',point(fn(.5,.95)))
          if(masts[mast]===main)mainEdge=true
        }
        if(key===target||key==='sails')for(const side of [0,1]){
          const seam=Array.from({length:11},(_,i)=>point(fn(side,i/10)))
          const range=mesh.tube(material('hot'),seam,.07,5)
          if(draft.scene)ranges.push({...range,parent:panelId,uv:[side,0,side,1]})
        }
      }
      const skin=name==='hull'&&part==='Hull'
      // Match the skin and paint patches at the bow. Coarser, unmatched
      // grids intersect where the curved stem meets the painted strake.
      // Keep the plate returns and ribs on the same stations as the
      // plating, even when the rest of the orthographic draft is coarse.
      const full=!!cut||draft.scene&&part==='Hull'||name==='armor'||name==='steel'||
        skin&&plan.armor==='copper'&&plan.finish?.coverage!==0
      const width=full?nx:skin?40:panel?16:Math.min(nx,20)
      const height=full?ny:skin?12:panel?part==='Battened sails'?21:10:Math.min(ny,4)
      const target=part==='Headsails'||part==='Spritsail'?'jib':'s'+mast
      const focus=draft.scene&&panel&&!draft.colors.sail&&(key===target||key==='sails')
      const range=mesh.grid(focus?material('focused'):slot(name),width,height,skin?(u,v)=>[point(fn(u,v)),u,v]:fn,flip,cut)
      if(draft.scene&&panel)ranges.push({...range,id:panelId++,kind:sailKinds[part]})
    },
    endCap(name,rows,flip,spans,camber){
      if(spans)return mesh.endCap(slot('paint'),rows,flip,spans,camber)
      mesh.endCap(slot('paint'),sample(rows,15),flip)
    },
    box(name,p,w,h,d,ry,rz){
      if(!accepts()||!draft.scene&&part==='Broadside'&&name==='walnut')return
      if(part==='Broadside'&&p.z>0&&Math.abs(p.x)<2)mark('guns',p)
      mesh.box(slot(name),p,w,h,d,ry,rz)
    },
    rod(name,a,b,r,n,end=r){
      if(!accepts())return
      if(part==='Beakhead'&&name!=='spar')return
      if(part==='Broadside'&&(name!=='cannon'||a.distanceTo(b)<.18))return
      if(part==='Masts'&&name!=='spar'&&name!=='oak'&&name!=='paint')return
      if(part==='Yards'&&name!=='spar')return
      if(part==='Stern gallery'&&r<.035)return
      if(r<.022)return
      mesh.rod(slot(name),a,b,r,r<.095?4:Math.min(n||6,6),end)
    },
    tube(name,pts,r,n,end=r){
      // In the ornament comparison show the same scrolls that shipwright
      // actually writes onto the bulwarks, without adding wheel/hatch parts.
      if((draft.comparison||draft.scene)&&key==='detail'&&part==='Deck fittings'&&(name==='gold'||name==='brass'))
        return mesh.tube(material('hot'),pts,r,5,end)
      if(!accepts()||r<.043)return
      if(part==='Beakhead'&&!hasBeak)return
      if(part==='Hull'&&note.includes('龙骨')&&name==='brass')return
      if(part==='Hull'&&note.includes('龙骨')&&pts[0].x>0&&key==='stem')name='hot'
      if(part==='Hull'&&note.includes('平台')&&name==='brass')return
      const limit=part==='Hull'?draft.scene?65:note.includes('平台')?10:24:part==='Stern gallery'?19:11
      mesh.tube(slot(name),sample(pts,limit),r,4,end)
    },
    bead(name,p,r,h=r,d=r){
      if(!accepts())return
      if(part==='Broadside'){
        if(!draft.comparison&&fields.detail==='雅'&&Math.round((p.x+16)/1.05)%2)return
        return mesh.box(slot(key==='detail'?'hot':'brass'),p,r*2,h*2,d*2)
      }
      if(r<.12||part==='Beakhead'&&!hasBeak)return
      mesh.bead(slot(name),p,r,h,d)
    },
    rope(a,b,r,sag){
      if(draft.scene){
        if(part==='Standing rigging'&&r>=.028||part==='Stays'&&hasJib||
          r>=.026&&(part==='Yards'||sailParts.has(part))||part==='Beakhead'&&hasJib)
          mesh.rope(a,b,r,sag,material('cord'))
        return
      }
      if(part==='Stays'&&hasJib||part==='Yards'&&r>=.026)mesh.rod(material('cord'),a,b,.026,4)
    }
  }
  if(keelOnly){
    // Only a size class is known. No width or bow shape yet.
    const y=draft.scene?1.65:0
    mesh.rod(material('hot'),vec(-16,y),vec(16,y),.095,6)
    for(let i=-16;i<=16;i+=2){
      const h=i%8===0?.94:.44
      mesh.rod(material('wire'),vec(i,y-h),vec(i,y+h),.043,4)
    }
    mark('size',vec(0,y))
  }else{
    const shape=reshape(draftSections(plan),plan)
    const body=shipwright(shop,plan,shape)
    const {floor,width,deck}=body
    const at=(t,dy=0,w=0)=>vec(X(t),floor(t)+dy,width(t)*w)
    const line=(a,b)=>guides.push([a,b])
    const hot=material('hot')
    for(const sign of [-1,1]){
      const path=Array.from({length:65},(_,i)=>at(i/64,0,sign).setY(deck(i/64)))
      mesh.tube(key==='free'?hot:material('wire'),sample(path,41),.065,4)
    }
    if(key==='beam'){
      const t=.45
      for(const s of [-1,1])mesh.rod(hot,at(t,.17),at(t,.17,s),.09,6)
    }
    mark('beam',at(.45,.2,1));mark('stem',at(1,-.6))
    mark('free',at(.64,.03,1));mark('paint',at(.67,-.45,1))
    mark('fore',at(.92));mark('aft',at(body.aft-.002,0,.7))
    mark('stern',at(.05,0,1));mark('house',at(.073,1.25,.62))
    mark('beak',at(1,.36+plan.deck.beak*.27).add(vec(.57+plan.deck.beak*.69)))
    mark('detail',at(.81,-.52,1));mark('walk',at(0,-1.25,.24).add(vec(-.61-plan.deck.walk*.011)))
    mark('lights',at(0,-.62,.67));mark('crest',at(0,.75+plan.deck.crest*.013))
    mark('wings',at(0,.3+plan.deck.wings*.016,.71))
    if(masts.length){
      for(const [i,m] of masts.entries()){
        const t=m.x/100,bottom=at(t),height=m.h*.32
        const mid=at(t,height*.81).add(vec(-height*.81*Math.tan(m.rake*Math.PI/180)))
        if(m===main){mark('height',at(t,height));mark('span',mid);mark('count',bottom)}
        if(stationsOnly){
          mesh.rod(hot,bottom,at(t,.4),.37,10,.28)
          line(at(t,.4),at(t,4.2))
        }
        if(draft.guides.includes(i)){
          const theta=plan.rig.yaw*Math.PI/180
          const span=vec(-Math.sin(theta),0,Math.cos(theta)).multiplyScalar(m.w*.16)
          line(mid.clone().sub(span),mid.clone().add(span))
          mark('s'+i,mid)
        }else mark('s'+i,mid)
      }
      if(!stationsOnly){
        for(const i of masts.keys())if(masts[i].sail!=='bare')delete anchors['s'+i]
        rig(shop,body,plan)
      }
    }
    if(hasJib&&!anchors.jib)mark('jib',body.bow)
    if(!anchors.guns)mark('guns',at(.5,-1,1))
    if(!anchors.symbol)anchors.symbol=anchors.cloth
    if(!anchors.sails)anchors.sails=anchors.cloth||anchors['s0']
  }
  // Scene studies use the same metre scale as the main ship and ocean.
  // Unresolved yards and mast axes are dashed guides, never inferred sails.
  if(draft.scene)for(const [a,b] of guides){
    const n=Math.max(3,Math.round(a.distanceTo(b)/.7))
    for(let i=0;i<n;i++)mesh.rod(material('hot'),a.clone().lerp(b,i/n),a.clone().lerp(b,(i+.62)/n),.075,5)
  }
  const scale=draft.scene?plan.length/32:1
  const group=mesh.finish(scale)
  let chart
  if(draft.scene){
    // Some semantic keys share the same Vector3. Scale each point once.
    for(const anchor of new Set(Object.values(anchors)))anchor?.multiplyScalar(scale)
    for(const line of guides)for(const v of line)v.multiplyScalar(scale)
    for(const {mesh,...range} of ranges){
      const node=group.getObjectByName(mesh)
      ;(node.userData.sailRanges??=[]).push(range)
    }
    chart=breadthChart({skin:group.getObjectByName('Draft / hull')?.geometry,length:plan.length,beam:plan.beam})
  }
  const box=new Box3().setFromObject(group)
  for(const segment of guides)for(const v of segment)box.expandByPoint(v)
  const triangles=group.children.reduce((n,m)=>n+m.geometry.index.count/3,0)
  let inset
  if(sternView&&!draft.scene){
    const gallery=new Group()
    for(const piece of group.children)if(piece.name.startsWith('Stern gallery / ')){
      const copy=new Mesh(piece.geometry,piece.material)
      copy.name=piece.name;gallery.add(copy)
    }
    if(gallery.children.length)inset={group:gallery,box:new Box3().setFromObject(gallery),
      triangles:gallery.children.reduce((n,m)=>n+m.geometry.index.count/3,0)}
  }
  return {group,box,triangles,inset,anchor:anchors[key],anchors:draft.scene?anchors:null,guides,sternView,keelOnly,key,chart,
    rigged:!!masts.length&&!stationsOnly,
    free(){
      for(const m of group.children)m.geometry.dispose()
      for(const mat of Object.values(materials)){mat.map?.dispose();mat.dispose()}
    }}
}

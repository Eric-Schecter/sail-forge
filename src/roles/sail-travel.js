import {Vector3} from 'three'

const {sin,cos,PI,min,max,abs}=Math
const clamp=x=>min(1,max(0,x))

// 0 = set, 1 = stowed. One clock for every panel and its running gear.
// A second command just reverses this same path, including partway through.
export const hoistSeconds=3.2
export function sailDrive(wake,reduced){
  let value=0,target=0,last
  return {
    get value(){return value},get target(){return target},get moving(){return value!==target},
    reset(){value=target=0;last=undefined;this.changed?.()},
    toggle(){
      target=1-target
      last=performance.now()
      this.changed?.()
      wake()
    },
    tick(now){
      if(value===target)return
      const step=reduced()?1:clamp((now-last)/(1000*hoistSeconds))
      value=target?min(value+step,1):max(value-step,0)
      last=now
    }
  }
}

export const rangeSize=r=>r.count??(r.sides?(r.steps+3)*r.sides:(r.nx+1)*(r.ny+1))

// The grid field of each attachment addresses an actual triangle of cloth.
// A running line tapers to zero travel at the deck, a parrel slides along
// the raked mast, a block moves as a unit and a spar follows the whole edge.
export function linkPoint(r,i,p){
  let u=0,v=0
  if(r.sides){
    const ring=Math.floor(i/r.sides)
    u=v=ring===r.steps+1?0:min(1,ring/r.steps)
  }else if(r.nx){
    u=i%(r.nx+1)/r.nx
    v=Math.floor(i/(r.nx+1))/r.ny
  }
  const [u0,v0,u1,v1]=r.uv
  const x=(u0+(u1-u0)*u)*p.nx,y=(v0+(v1-v0)*v)*p.ny
  const ix=min(p.nx-1,Math.floor(x)),iy=min(p.ny-1,Math.floor(y))
  const w=p.nx+1,weight=r.mode==='sheet'?1-u:1,slide=r.mode==='collar'?u:0
  return [w,p.base+iy*w+ix,x-ix,y-iy,weight,slide,r.rake||0]
}

// Two vectors per indexed vertex: displacement at rest in the bunt, then
// the extra curvature at half travel. Compute once from THIS vessel's cut,
// spar lengths and mast angles. Nova interpolates them in the wind pass.
export function sailPaths(panels,count,point){
  const paths=new Float32Array(count*8)
  let first=Infinity,last=0
  const scale=max(1,...panels.map(r=>max(point(r,0).y,point(r,r.nx).y,point(r,(r.nx+1)*r.ny).y)))
  for(const r of panels){
    const {kind,nx,ny,base}=r
    if(kind==='flag')continue
    const row=nx+1,a=point(r,0),b=point(r,nx),c=point(r,row*ny+(nx>>1))
    const span=b.clone().sub(a),length=span.length(),mid=a.clone().lerp(b,.5)
    const drop=c.distanceTo(mid),normal=new Vector3(span.z,0,-span.x).normalize()
    const jib=r.name.startsWith('Headsails')
    const square=kind==='square',batten=kind==='batten'
    // On a nearly vertical lateen spar a world-Y roll disappears inside
    // the wood. Gather across the spar towards its own clew instead.
    const across=new Vector3(span.y,-span.x,0).normalize()
    if(across.dot(c.clone().sub(mid))<0)across.negate()
    // Strike the highest canvas first. Delay the courses and the headsails.
    // Raising in reverse order fills the courses before the topgallants.
    const level=clamp(max(a.y,b.y,c.y)/scale)
    const bay=clamp(.5+mid.x/scale)
    const delay=jib?.26+.09*level:.28*(1-level)+.098*bay
    const radius=min(length*.041,drop*.089,scale*.012)
    const bays=max(4,min(10,Math.round(length/scale*14)))
    for(let x=0;x<=nx;x++){
      const u=x/nx,root=point(r,x)
      const belly=sin(PI*u),scallop=sin(PI*u*bays)**2
      for(let y=0;y<=ny;y++){
        const v=y/ny,i=y*row+x,k=(base+i)*8
        if(y===0&&!jib)continue
        const rest=point(r,i),fold=root.clone(),arc=new Vector3()
        let start=delay
        if(square){
          // Clew up the two corners first, then gather the slack middle
          // into short hanging bundles between the stops along the yard.
          start+=.142*belly*belly
          const turn=5.1*v,roll=radius*(.58+.42*scallop)*(.83+.17*belly)
          fold.y-=roll*(1-cos(turn))+.4*radius*v
          fold.addScaledVector(normal,roll*(sin(turn)+.55*v))
          const ridge=sin(4.8*PI*v+1.5*belly+.7*sin(8*level+3*u))
          const flake=sin(PI*v)*(ridge+.21*sin(12*PI*u+1.4*v))
          arc.addScaledVector(normal,radius*(.81*flake-.74*belly*sin(PI*v)))
          arc.y-=radius*(.5+1.32*belly)*v
        }else if(jib){
          // The head runs down the stay towards the fixed tack. The loose
          // canvas piles along the foot, not up in the air at the mast.
          fold.copy(a).lerp(c,v).addScaledVector(span,.048*u*(1-v))
          fold.y+=radius*(.7+.28*sin(9*PI*u))*sin(PI*v)
          fold.z+=radius*sin(8*PI*u)*2.4*v*(1-v)
          arc.z=radius*1.65*sin(PI*v)*sin(6*PI*u)
          arc.y=-radius*.72*u*(1-v)
        }else if(kind==='triangle'){
          // The head stays laced to the inclined lateen yard. Gather both
          // free edges towards the same point so the clew remains a fan.
          const along=u*(1-v)+.54*v
          fold.copy(a).lerp(b,along)
          const radiusHere=radius*(.72+.47*sin(PI*along*bays)**2)
          fold.addScaledVector(across,radiusHere*(1-cos(4.8*v))+.39*radius*v)
          const side=a.z+b.z<0?-1:1
          fold.z+=side*radiusHere*(1.1+sin(4.8*v))*sin(.82*PI*v)
          arc.y=-radius*1.6*v
          arc.z=side*radius*sin(PI*v)*(.96*sin(4*PI*v)+.37*sin(10*PI*u)*(1-v))
        }else{
          // Drop the gaff onto the boom. Lug battens nest one above the
          // other, with each strip of sailcloth folding out between them.
          const folds=batten?7:5,stack=min(drop*.22,scale*(batten?.052:.025))
          const pleat=abs(sin(folds*PI*v))
          // The back half of a fold turns under its front half, hiding
          // parts of the emblem rather than shrinking the whole drawing.
          const tuck=sin(2*folds*PI*v)*(.47+.08*scallop)/folds
          fold.y+=stack*(v+tuck)+radius*.2*scallop*pleat
          fold.z+=radius*(1.35*pleat+.3*v)
          arc.z=radius*(1.25*pleat-.47*sin(PI*v))
          arc.y=radius*(.9*u*v-.37*pleat)
        }
        // Retain the narrow fan at the clew, including at full stow.
        // Collapsing the final row to one point creates zero-area faces.
        if(kind==='triangle')fold.addScaledVector(span,(u-.5)*v*.002)
        fold.sub(rest)
        const duration=.695-.12*start
        first=min(first,start)
        last=max(last,start+duration)
        paths.set([fold.x,fold.y,fold.z,start,arc.x,arc.y,arc.z,1/duration],k)
      }
    }
  }
  // Fill the same clock interval even on a one-panel rig or a jib alone.
  for(let k=0;k<paths.length;k+=8)if(paths[k+7]){
    paths[k+3]=(paths[k+3]-first)/(last-first)
    paths[k+7]*=last-first
  }
  return paths
}

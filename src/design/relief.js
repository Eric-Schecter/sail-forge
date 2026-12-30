import {PI,cos,sin,sample} from '../mesh.js'

// A convex, repoussé escutcheon. The local frame is shared by the figure,
// quarter panels and counter. Depth is measured outwards from the mounting.
// The very bottom has a small flat return, avoiding collapsed face triangles.
export function shield(shop,frame,r,emblem,flip=false){
  const {grid,rod,tube,bead}=shop
  const pos=(x,h,d)=>frame(r*x,r*h,r*d)
  const edge=(q,v,k,d)=>{
    const x=q*(.039+.86*sin(PI*.63*v)**.68)*k
    return pos(x,(2*v-1+.154*q*q*v**4)*k,d+.105*(1-q*q)*sin(v*PI))
  }
  for(const [metal,k,d] of [['brass',1,.055],['gold',.935,.106],['paint',.803,.137]]){
    grid(metal,10,10,(u,v)=>edge(2*u-1,v,k,d),flip)
    if(metal==='brass'){
      for(const q of [-1,1])grid('brass',10,1,(u,v)=>edge(q,u,k,d-.15*v),(q>0)!==flip)
      for(const v of [0,1])grid('brass',10,1,(u,t)=>edge(2*u-1,v,k,d-.15*t),!!v!==flip)
    }
  }
  const at=(x,h)=>pos(x,h,.175+.076*(1-(x/.74)**2)*cos(h*1.6))
  const bar=(a,b,w,t=w)=>rod('gold',at(...a),at(...b),w*r,6,t*r)
  const stroke=(curve,w,t=w)=>tube('gold',sample(10,u=>at(...curve(u))),w*r,6,t*r)
  if(emblem===7){
    // Pick up the cross and two lower stars already woven into this
    // sail design. Curve the arms over the shield's convex field.
    stroke(u=>[0,-.708+1.453*u],.098)
    stroke(u=>[-.59+1.18*u,.265],.087)
    for(const s of [-1,1])for(let j=0;j<4;j++){
      const a=j*PI/2
      bar([s*.32,-.159],[s*.32+.136*cos(a),-.159+.17*sin(a)],.076,.008)
    }
  }else if(emblem===6||emblem===8){
    bar([0,-.54],[0,.46],.047,.1)
    bar([0,.42],[0,.702],.117,.012)
    for(const s of [-1,1]){
      stroke(u=>[s*(.074+.365*sin(u*PI*.79)),-.059+.433*sin(PI*u)+.116*u],.081,.037)
      stroke(u=>[s*(.046+.232*u),-.133-.151*sin(PI*.74*u)],.069,.022)
    }
    bar([-.28,-.059],[.28,-.059],.063)
  }else if(emblem===3){
    stroke(u=>[.125*sin(2*PI*u),.499+.125*cos(2*PI*u)],.05)
    bar([0,.387],[0,-.401],.065)
    bar([-.301,.219],[.301,.219],.053)
    for(const s of [-1,1]){
      stroke(u=>[s*.453*u,-.401+.291*u*u],.061)
      bar([s*.369,-.18],[s*.467,.013],.104,.012)
    }
  }else{
    for(let i=0;i<8;i++){
      const a=i*PI/4,l=i%2?.397:i%4?.48:.604
      bar([.083*sin(a),.088+.083*cos(a)],[l*sin(a),.088+l*cos(a)],.123,.012)
    }
    bead('brass',pos(0,.088,.276),r*.145)
  }
}

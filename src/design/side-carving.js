import {vec,PI,sin,cos,mix,min,max,sample} from '../mesh.js'
import {shield} from './relief.js'
import {leaf} from './carving.js'

// Ride the same station map as the planks. The lower limit clears the
// upper gun lids, the upper limit sits below the brass sheer strake.
// In shallow sections reduce the relief instead of scaling its height
// independently of the band. A narrow triangular rib catches raking light.
export function sideRelief(shop,{deck:d,rig,paint},{skin,section,aft,forecastle,facade,start,raised,width,deck,castle,levels}){
  const {grid,rod,tube,bead}=shop
  const east=d.lattice||rig.masts.some(m=>m.sail==='lug')
  const knot=d.shields&&!east
  const rich=d.decor===2
  const amount=(d.relief??(rich?64:24))*.01
  const cells=Math.round(7+amount*5+(east?3:0))
  const low=d.guns===3?.916:d.guns&&!d.bulwark?(d.guns===2?.858:.867):.858
  const high=.963
  shop.part('Hull relief')
  for(const s of [-1,1]){
    shop.note?.('舷饰 · '+(knot?'交织带':east?'海水纹':rich?'卷叶与菱花':'蔓纹'))
    const band=(t,v,r)=>skin(t,mix(low,high,v),s,r)
    // Keep midships clear of the shield bosses and the external oar bank.
    const split=d.shields||d.bulwark&&d.oars
    const from=.033,until=.966
    const intervals=split?[[from,max(.146,aft+.018)],[min(.845,forecastle-.015),until]]:[[from,until]]
    for(const [a,b] of intervals){
      const n=max(1,Math.round(cells*(b-a)))
      const step=(b-a)/n
      for(let i=0;i<n;i++){
        const left=a+step*i
        const at=(u,v,r=.058)=>band(left+step*u,v,r)
        const [,free,draft]=section(left+.5*step)
        const scale=min(1,(free+draft)*.226)
        const rib=(material,path,steps,half=.083,height=.075)=>{
          grid(material,steps,4,(u,v)=>{
            const [x,y,f=1,z=0]=path(u)
            const q=2*v-1
            return [at(x,y+q*f*half,.017+(z+scale*height*f)*(1-q*q)),u,v,.61+.39*(1-q*q)]
          },s<0)
        }
        if(east){
          for(let j=0;j<2;j++)rib(j?'brass':'gold',u=>[u,.173+.201*j+.489*sin(PI*u)**1.21],14,.083)
          rib('brass',u=>[.12+.76*u,.162+.338*sin(PI*u),.128+.872*sin(PI*u)],10,.074)
        }else{
          for(const k of knot||rich?[-1,1]:[1]){
            const wave=knot?2*PI:PI
            rib(k===1?'gold':'brass',u=>[u,.5+k*.309*sin(wave*u),.881+.166*k*cos(wave*u),k*.017*cos(wave*u)+.017],knot?24:13,.107)
            if(knot)continue
            if(rich||i%2===0)rib(k===1?'brass':'gold',u=>
              [.153+.691*u,.5+k*(.179*sin(PI*u)-.119*sin(2*PI*u)),.056+.944*sin(PI*u),.026],10,.124,.097)
          }
          if(!knot&&rich&&i%2===0){
            const center=at(.489,.5,.084)
            rod('gold',at(.489,.5,.016),center,.099*scale,8)
            bead('paint',at(.489,.5,.097),.077*scale,.077*scale,.059*scale)
          }
        }
        if(!knot&&(rich||i%2===0)){
          const r=.081*scale
          const diamond=[[.001,.176],[.069,.5],[.001,.824],[-.067,.5],[.001,.176]]
          for(let k=0;k<4;k++)rod('gold',at(...diamond[k],r),at(...diamond[k+1],r),.034*scale,5)
          bead('brass',at(0,.501,r),r,r*1.286,r*.786)
        }
        if(knot&&i===0)bead('gold',at(0,.5),.091*scale,.124*scale,.069*scale)
        if(i===n-1)bead('gold',at(1,east?.264:.5),.091*scale,.124*scale,.069*scale)
      }
    }
    // The quarter relief fits between the last window jamb and the actual
    // end of the lower deck, under the moulding of the upper storey.
    const left=max(start,levels?facade*.524:.016)
    const length=32*(aft-left)
    if(raised<.51||length<.95||castle)continue
    shop.note?.('舷饰 · 艉楼侧板')
    const point=(u,h,r=.062)=>{
      const t=mix(left,aft,.061+.878*u)
      return vec(32*t-16,deck(t)+raised*h,s*(width(t)+r))
    }
    const size=min(.347*raised,.156*length,.669)
    for(const u of [0,1])rod('brass',point(u,.047),point(u,.938),.058,7)
    for(const v of [.083,.915])tube('brass',sample(12,u=>point(u,v)),.042,6)
    const face=(x,y,z)=>point(.5+x/(length*.878),.48+y/raised,.128+z)
    if(rich&&!east){
      rod('walnut',face(0,0,-.14),face(0,0,.012),size*.682,14)
      shield(shop,face,size,paint.emblem,s<0)
    }else{
      rod('gold',face(0,0,-.128),face(0,0,.021),.61*size,18)
      rod('red',face(0,0,.017),face(0,0,.058),.46*size,18)
      bead('brass',face(0,0,.058),.18*size,.18*size,.12*size)
    }
    const border=.5-size*(rich?.84:.54)/(length*.878)
    for(const k of [-1,1]){
      const p=(u,v,r)=>point(.5+k*(.5-border+(.935*border)*u),v,r)
      const curve=(u,r)=>{
        const a=u*PI*2.27
        return p(.531-(.531-.412*u)*cos(a),.528+.301*(1-.8*u)*sin(a),r)
      }
      const thickness=min(.069,size*.159)
      tube('gold',sample(24,u=>curve(u,.094)),thickness,7,thickness*.393)
      bead('brass',curve(1,.094),thickness*.922)
      for(let j=0;j<(rich?4:2);j++){
        const axis=u=>p(.925*u,.418+.104*j-(.213+.019*j)*sin(u*PI)+.088*u,.081+.023*j)
        leaf(shop,axis,vec(0,1,0),vec(0,0,s),thickness*1.083,thickness*.723,j%2?'brass':'gold')
      }
    }
  }
}

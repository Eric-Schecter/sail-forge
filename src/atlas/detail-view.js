import {Box3,Vector3} from 'three'
import {endForm} from '../design/ends.js'

// Read the sheer from the same planking at both ornament settings. A
// double-ended boat may have no gallery, and a plain bow no figurehead.
function gunwale(ship,x){
  const mesh=ship.getObjectByName('Hull / deck')
  const p=mesh.geometry.attributes.position
  const point=new Vector3(x,-Infinity,0)
  const tolerance=ship.userData.pelagos.length/128
  for(let i=0;i<p.count;i++){
    if(Math.abs(p.getX(i)-x)<=tolerance&&p.getY(i)>point.y)point.y=p.getY(i)
  }
  return point
}

function detail(ship,focus){
  const plan=ship.userData.pelagos
  const {length:L,beam:B}=plan
  if(focus==='side'){
    const target=gunwale(ship,-L*.25)
    const rise=plan.deck.raised*.01
    target.y+=(.5*rise-.02)*B
    target.z=B*.42
    return {target,direction:[-.16,.09,1],width:L*.70,height:B*(.92+rise)}
  }
  const bow=focus==='bow'
  const pointed=!bow&&plan.endVersion===2&&endForm(plan).point>.82
  const parts=bow?['Figurehead','Carved serpent']:['Stern gallery']
  const box=new Box3()
  for(const child of ship.children){
    if(parts.includes(child.name.split(' / ')[0]))box.expandByObject(child)
  }
  const size=box.getSize(new Vector3())
  if(bow){
    const target=box.isEmpty()?gunwale(ship,.5*L):box.getCenter(new Vector3())
    if(box.isEmpty()){target.x+=.025*L;target.y+=plan.deck.forward*.01*B}
    return {target,direction:[.45,.1,1],width:Math.max(.24*L,size.x*1.38),height:Math.max(.145*L,size.y*1.55)}
  }
  if(pointed){
    const target=gunwale(ship,-.5*L)
    target.y+=L*.025
    return {target,direction:[-.45,.13,1],width:L*.26,height:L*.19}
  }
  const target=box.isEmpty()?gunwale(ship,-.5*L):box.getCenter(new Vector3())
  target.x=-.51*L
  return {target,direction:[-1,.09,.26],width:Math.max(B*1.18,size.z*1.25),height:Math.max(B*.82,size.y*1.26)}
}

// Use the clear region between the toolbar and caption. Only the preview
// camera moves; the mesh, the export hierarchy and animation stay untouched.
export function focusShip(view,focus,framing){
  const {target,direction,width,height}=detail(view.object,focus)
  const rect=framing.getBoundingClientRect()
  const {cam,orbit}=view
  const slope=2*Math.tan(cam.fov*Math.PI/360)/orbit.domElement.clientHeight
  const distance=Math.max(width/Math.max(1,rect.width),height/Math.max(1,rect.height))/slope
  orbit.target.copy(target)
  cam.position.set(...direction).setLength(distance).add(target)
  orbit.update()
  return view.render()
}

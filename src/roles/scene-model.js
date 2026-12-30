import {Box3,MeshStandardMaterial} from 'three'
import {vec,workshop} from '../mesh.js'
import {partNames,prefixes} from './construction-log.js'
import {nodeName,layerNames} from './decoder-view.js'
import {numeric} from './trace-data.js'
import {controlBasis,sectionsFrom} from '../loft/index.js'
import {stationMap} from '../design/shape.js'
import {decoderField} from './spatial-field.js'

// Dimensions for the temporary visualisations. No part of these objects is
// attached to the editable/exportable group, even for the duration of a draw.
function diagram(){
  const materials={}
  for(const [name,color,strength] of [
    ['gold','#ffb452',.65],['ice','#53e4eb',.6],['focus','#fff7c5',1],
    ['line','#508798',.13],['zero','#526673',.1]
  ]){
    const m=materials[name]=new MeshStandardMaterial({name,color,roughness:.51,metalness:.25})
    m.emissive.copy(m.color).multiplyScalar(strength)
  }
  const shop=workshop(materials)
  const complete=()=>{
    const group=shop.finish(1),box=new Box3().setFromObject(group)
    return {group,box,free(){
      for(const child of group.children)child.geometry.dispose()
      for(const m of Object.values(materials))m.dispose()
    }}
  }
  return {shop,complete}
}
const emptyWater=({length,beam})=>({length,beam,trim:0})
export function draftFrame(model,input){
  const {length,beam,rig}=input.plan
  const axis=model.keelOnly?64:length
  const tall=model.rigged?Math.max(.69,...rig.masts.map(m=>m.h*.01))+.27:0
  const aim=vec(.03*length,model.keelOnly?length*.05:tall?length*(tall*.5-.09):beam*.16)
  const extent={width:axis*(tall?1.535:1.48),height:tall?length*tall*1.065:axis*.54,depth:length*.12}
  return {...model,aim,extent,water:{length,beam,chart:model.chart,trim:input.plan.deck.guns===2?beam*.058:0}}
}

// These lines pass through the actual 2 × 65 × 33 samples of the finished
// surface, after fairing and stem rake. Their reveal order is a reading aid.
export function loftFrame(ship,n,control){
  const {length,beam}=ship.plan
  const {shop,complete}=diagram()
  const pos=ship.group.getObjectByName('Hull / hull').geometry.attributes.position
  const at=(i,j,s=1)=>vec().fromBufferAttribute(pos,s*65*33+j*65+i)
  const path=(count,fn)=>Array.from({length:count},(_,i)=>fn(i))
  const r=length*.00115
  for(let i=0;i<n;i++){
    const rib=[...path(33,j=>at(i,32-j,0)),...path(32,j=>at(i,j+1))]
    const last=control?i===control.peak:i+1===n
    const band=control?control.support[i]>.16:i%8===0
    const width=last?2.1:band?1.24:control?.48:.62
    shop.tube(last?'gold':band?'ice':'line',rib,r*width,5)
    if(last)shop.rod('gold',rib[0],rib.at(-1),r,5)
  }
  if(n>1)for(const [j,side] of [[0,1],[18,0],[18,1],[32,0],[32,1]])
    shop.tube(j===18?'line':'ice',path(n,i=>at(i,j,side)),r*.88,5)
  const station=control?.peak>=0?control.peak:n-1
  const port=at(station,32),belly=at(station,18),keel=at(station,0)
  return {...complete(),water:emptyWater(ship.plan),anchor:port,aim:vec(0,0,0),
    extent:{width:length*1.47,height:beam*1.76,depth:length*.12},
    title:'第 '+n+' 条剖面',caption:'甲板宽 '+(port.z*2).toFixed(2)+' m',
    details:['甲板宽 '+(port.z*2).toFixed(2)+' m','腹宽 '+(belly.z*2).toFixed(2)+' m','龙骨深 '+(-keel.y).toFixed(2)+' m']}
}

// Map an output column through the same cubic basis and longitudinal
// reparameterisation used by the hull. This is a region of support,
// not a derivative of the finished (clamped and normalised) hull.
export function controlRegion(ship,index){
  const support=new Array(65).fill(0)
  const row=Math.floor(index/11),column=index%11
  if(index<0)return {peak:-1,support}
  const y=ship.construction.vectors.output
  if(index===10||index===43||row===0&&y[index]>y[index+33])
    return {peak:-1,support,row,clamped:true}
  const idx=stationMap(sectionsFrom(Float32Array.from(y)),ship.plan)
  for(let i=0;i<=64;i++)support[i]=controlBasis(column,idx(i/64)*64)
  return {peak:support.indexOf(Math.max(...support)),support,row}
}

export function decoderFrame(ship,net,n){
  const {length}=ship.plan
  const index=n-1-net.layers.slice(0,-1).reduce((a,b)=>a+b.length,0)
  const region=controlRegion(ship,index)
  const frame=loftFrame(ship,65,region)
  const field=decoderField(net,n,length,region)
  for(const node of field.nodes)node.name=nodeName(node.layer,node.index,net.layers[0].length)
  const focus=field.focus
  return {...frame,field,region,nodes:field.nodes,anchor:focus.p,aim:vec(.01*length,.256*length,0),
    extent:{width:length*1.43,height:length*.89,depth:length*.106},
    title:focus.name,caption:focus.value.toFixed(5),layer:focus.layer,
    inputs:net.links[focus.layer].filter(l=>l.to===focus.index&&l.value!==0).slice(0,2)}
}

// A spatial plot of an actual forward pass. Layer positions are a layout,
// not coordinates predicted by the network. Display at most the two largest
// absolute incoming products per neuron, excluding the bias.
export function networkFrame(ship,net,n){
  const {layers,links}=net
  const {length}=ship.plan
  const {shop,complete}=diagram()
  const nodes=[],points=[]
  const r=length*.009
  const tone=value=>value===0?'zero':value>0?'gold':'ice'
  let focus,offset=0
  for(const [k,layer] of layers.entries()){
    const rows=k===0?11:k===3?11:10
    const cols=Math.ceil(layer.length/rows)
    const max=Math.max(.0001,...layer.map(Math.abs))
    const plane=points[k]=[]
    for(const [i,value] of layer.entries()){
      const u=Math.floor(i/rows)-(cols-1)*.5,v=i%rows-(rows-1)*.5
      const p=vec((k-1.5)*.293-.012*u,.36-v*.052,.055*u).multiplyScalar(length)
      const node={number:++offset,p,value,layer:k,index:i,name:nodeName(k,i,layers[0].length)}
      nodes.push(node);plane.push(p)
      if(offset===n)focus=node
      const size=r*(.47+.75*Math.sqrt(Math.abs(value)/max))
      shop.bead(offset===n?'focus':tone(value),p,offset===n?r*1.75:size)
    }
  }
  for(let k=1;k<layers.length;k++){
    for(const {from,to,value} of links[k]){
      if(!value)continue
      const hot=k===focus.layer&&to===focus.index
      shop.rod(hot?tone(value):'line',points[k-1][from],points[k][to],r*(hot?.37:.064),4)
    }
  }
  const inputs=links[focus.layer].filter(l=>l.to===focus.index&&l.value!==0).slice(0,2)
  return {...complete(),water:emptyWater(ship.plan),aim:vec(0,length*.36,0),nodes,anchor:focus.p,
    extent:{width:length*1.04,height:length*.63,depth:length*.11},
    title:focus.name,caption:focus.value.toFixed(5),layer:focus.layer,
    description:layerNames[focus.layer]+' · '+layers[focus.layer].length+' 维',inputs}
}

export function buildFrame(ship,n,water){
  const {byMesh,index}=prefixes(ship.construction,n)
  const span=ship.construction.spans[index]
  const geometry=ship.group.getObjectByName(span.name).geometry
  const anchor=vec(),v=vec(),start=byMesh.get(span.name)-3
  for(let i=0;i<3;i++)anchor.add(v.fromBufferAttribute(geometry.attributes.position,geometry.index.getX(start+i)))
  anchor.divideScalar(3)
  const skinCount=byMesh.get('Hull / hull')||0
  const {length}=water
  const hullOnly=n<=ship.construction.cuts.rig
  // Rig frames use the regular camera and have no study bounding box.
  // Compute the highest *written* vertex, never a future flag or sail.
  let visibleHeight=0
  for(const mesh of ship.group.children){
    const end=byMesh.get(mesh.name)
    if(!end)continue
    const ids=mesh.geometry.index.array,positions=mesh.geometry.attributes.position
    for(let i=0;i<end;i++)visibleHeight=Math.max(visibleHeight,positions.getY(ids[i]))
  }
  // Even the water-contact chart must not see faces that do not exist yet.
  return {group:ship.group,prefix:byMesh,water:skinCount===water.skin.index.count?water:{...water,skinCount},
    ...(hullOnly?{box:new Box3().setFromObject(ship.group.getObjectByName('Hull / hull')),
      aim:vec(.04*length,length*.067),extent:{width:length*1.49,height:length*.56,depth:length*.12}}:{}),
    visibleHeight,anchor,title:span.detail||partNames[span.part]||span.part,caption:'第 '+numeric(n)+' 面',span,index}
}

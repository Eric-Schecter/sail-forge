// Record construction coordinates before material batching loses the identity
// of each sheet. Only ranges and attachment coordinates go into glTF extras.
// The exported positions, UVs, normals and textures always stay at rest.
export const sailKinds={
  'Square sails':'square',Spritsail:'square',Lateen:'triangle',Headsails:'triangle',
  'Gaff sails':'gaff','Battened sails':'batten',Pennants:'flag','Naval ensign':'flag'
}
// These bindings describe running rigging, not design parameters. Keep
// them private to the preview, outside the glTF extras and the undo log.
const running=new WeakMap()
export function sailGear(node){return running.get(node)}
export function sailBindings(){
  let part,panel,id=0
  const ranges=[]
  function register(material,range){
    if(!Object.hasOwn(sailKinds,part))return
    if(part==='Pennants'&&material==='gold'){
      // The stripe is inset between two rows of the same moving pennant.
      ranges.push({...range,parent:panel.id,uv:[0,.42,1,.58]})
    }else{
      panel={...range,id:id++,kind:sailKinds[part]}
      ranges.push(panel)
    }
  }
  return {
    part(name){part=name;panel=null},
    register,
    seam(range,u0,v0,u1,v1){
      ranges.push({...range,parent:panel.id,uv:[u0,v0,u1,v1]})
    },
    haul(range,u,v,mode='block',end=u,rake=0){
      ranges.push({...range,parent:panel.id,uv:[u,v,end,v],mode,rake})
    },
    attach(group){
      for(const {mesh,...range} of ranges){
        const node=group.getObjectByName(mesh)
        if(range.mode){
          if(!running.has(node))running.set(node,[])
          running.get(node).push(range)
        }else (node.userData.sailRanges??=[]).push(range)
      }
      return group
    }
  }
}
export function sailWorkshop(shop){
  const bindings=sailBindings()
  const {register}=bindings
  return {...shop,
    flyingJibs:true,
    part(name){bindings.part(name);shop.part(name)},
    grid(material,...args){
      const range=shop.grid(material,...args)
      register(material,range)
    },
    openGrid(material,...args){
      const row=shop.openGrid(material,...args)
      register(material,row.range)
      return row
    },
    seam:bindings.seam,
    haul:bindings.haul,
    finish(scale){return bindings.attach(shop.finish(scale))}
  }
}

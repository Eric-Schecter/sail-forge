// A primitive appends indices to one material batch. Remember the append
// ranges *before* grouping by material would lose the order of construction.
// This is runtime metadata only, never mesh.userData or a second set of buffers.
export const partNames={
  Hull:'船壳与甲板',Broadside:'舷侧炮列',Beakhead:'艏斜桅与锚',Figurehead:'船首雕像',
  'Hull relief':'舷侧浮雕',Carapace:'龟背拱甲',
  'Carved serpent':'龙首雕刻','Stern gallery':'尾廊与雕花','Stern rail':'艉栏',
  'Sun canopy':'遮阳篷',Sterncastle:'尾楼',Sweeps:'划桨',Oarlocks:'桨座','Rail shields':'舷盾',
  'Deck fittings':'甲板设施','Gun carriages':'甲板炮车','Naval ensign':'艉旗',
  'Lashings and hold cargo':'货舱与捆扎','Cargo derrick':'吊货杆','Survey launch':'勘探艇',
  'Survey telescope':'观测镜',Masts:'桅杆与桅盘',Pennants:'桅顶旗',
  'Standing rigging':'支索与绳梯',Yards:'横桁','Square sails':'横帆',Lateen:'三角帆',
  'Gaff sails':'斜桁纵帆','Battened sails':'硬帆',Stays:'前后支索',Spritsail:'斜桅下帆',Headsails:'艏帆'
}
export function constructionLog(){
  const spans=[],cuts={},times={},started=performance.now()
  let name,buffer,detail,start,total=0
  function append(name,first,count,detail){
    if(!Number.isInteger(count)||!Number.isInteger(first))throw Error('未完成的三角面')
    const part=name.split(' / ')[0]
    const boundary=name==='Hull / deck'?'deck':part==='Masts'||part==='Stays'||part==='Headsails'||part==='Spritsail'?'rig':part!=='Hull'?'detail':null
    if(boundary&&cuts[boundary]==null){
      cuts[boundary]=total;times[boundary]=performance.now()-started
    }
    spans.push({name,part,detail,first,count,at:total})
    total+=count
  }
  function record(next,indices,note){
    if(buffer&&buffer.length>start)append(name,start/3,(buffer.length-start)/3,detail)
    name=next;buffer=indices;start=indices?.length;detail=note
  }
  function finish(group,vectors){
    const ends=new Map()
    for(const s of spans){
      if((ends.get(s.name)||0)!==s.first)throw Error('建造记录索引不连续')
      ends.set(s.name,s.first+s.count)
    }
    for(const mesh of group.children){
      if(ends.get(mesh.name)*3!==mesh.geometry.index.count)throw Error('建造记录与网格不一致')
    }
    cuts.final=total;cuts.rig??=total
    times.final=performance.now()-started
    return {spans,cuts,times,total,vectors}
  }
  return {record,append,finish}
}

// Each material receives a prefix of its own index buffer. The union of
// those prefixes is exactly the first n original triangles, even after seeking.
export function prefixes(log,n){
  const byMesh=new Map()
  let index=-1
  for(const s of log.spans){
    if(s.at>=n)break
    index++
    byMesh.set(s.name,(s.first+Math.min(s.count,n-s.at))*3)
  }
  return {byMesh,index}
}

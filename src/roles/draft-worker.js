import {makeDraft} from './draft-mesh.js'
import {formDraft} from './form-draft.js'
import {novaGeometry} from './nova-geometry.js'

// No Qwen weights or GPU device in this worker. Only the current, structured
// measurements arrive. Return the buffers in Nova's native vertex format.
self.onmessage=({data:input})=>{
  const start=performance.now()
  let drawing
  try{
    if(input.contours){
      const result=formDraft(input)
      result.ms=performance.now()-start
      self.postMessage(result,[result.contours.buffer])
      return
    }
    drawing=makeDraft(input)
    const ms=performance.now()-start
    const {anchor,guides,sternView,keelOnly,key,rigged,inset}=drawing
    const transfer=new Set()
    function pack({group,box,triangles}){
      const data=novaGeometry(group)
      transfer.add(data.vertices.buffer)
      transfer.add(data.materialRecords.buffer)
      for(const tile of data.images)transfer.add(tile.pixels.buffer)
      for(const part of data.cloth)transfer.add(part.index.buffer)
      return {data,box:[box.min.toArray(),box.max.toArray()],triangles}
    }
    // When only the gallery is visible do not send three complete ships.
    const cropped=input.comparison&&inset
    const result={...pack(cropped||drawing),inset:!cropped&&inset&&pack(inset),
      cropped:!!cropped,key,ms,sternView,keelOnly,rigged,chart:drawing.chart,
      anchors:drawing.anchors&&Object.fromEntries(Object.entries(drawing.anchors).filter(([,v])=>v).map(([k,v])=>[k,v.toArray()])),
      anchor:anchor?.toArray(),guides:guides.map(line=>line.map(v=>v.toArray()))}
    result.prepMs=performance.now()-start
    self.postMessage(result,[...transfer])
  }catch(e){self.postMessage({error:e.message})}
  finally{drawing?.free()}
}

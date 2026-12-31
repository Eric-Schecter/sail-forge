import {basename,join} from 'node:path'
import {readFileSync,statSync,existsSync,writeFileSync} from 'node:fs'

// Reuse archived plans, cropping and camera parameters. Both variants must
// be present for the original paired camera fit, even on a partial rerun.
export function replayJobs(out,cards){
  const jobs=[],names=new Set()
  for(const folder of ['unified/pairs','rig','style']){
    const dir=join('research/vision',folder)
    const groups=new Map()
    for(const line of readFileSync(join(dir,'frames.jsonl'),'utf8').trim().split('\n')){
      const {plan,...shot}=JSON.parse(line)
      const {split,id,seed,variant=0,file}=shot
      if(split!=='train'&&split!=='val')continue
      const i=cards.findIndex(c=>c.id===id)
      if(i<0||!basename(file).startsWith(split+'-'+seed+'-')||names.has(basename(file)))throw Error('Unexpected input '+file)
      names.add(basename(file))
      const key=seed+'-'+id
      if(!groups.has(key))groups.set(key,{split,seed,i,card:cards[i],dir,params:{masks:true,shots:[],randomSeed:seed*313+i,extra:true}})
      const {params}=groups.get(key)
      params[variant?'other':'plan']=plan
      const dest=join(out,basename(file)+'.bin')
      if(existsSync(dest)){
        if(statSync(dest).size!==224*224)throw Error('Truncated mask '+dest)
        continue
      }
      if(i===0&&shot.view===0)shot.verify=true
      params.shots.push(shot)
    }
    jobs.push(...groups.values())
  }
  console.log('Contour labels train + val only',names.size,'frames',jobs.length,'camera groups')
  return jobs
}

let verified=0,different=0,boxes=0,empty=0
export function writeMask(out,dir,shot,image){
  const {file}=shot
  const expected=shot.boxes??[]
  if(JSON.stringify(expected)!==JSON.stringify(image.boxes??[]))throw Error('Camera projection drift '+file+' '+JSON.stringify([expected,image.boxes]))
  if(expected.length)boxes++
  if(shot.verify){
    verified++
    if(!readFileSync(join(dir,file)).equals(Buffer.from(image.jpeg,'base64'))){
      console.log('JPEG bytes differ',file)
      different++
    }
  }
  const bytes=Buffer.from(image.mask,'base64')
  if(bytes.length!==224*224)throw Error('Mask shape mismatch '+file)
  if(expected.length&&!bytes.some(x=>x))empty++
  writeFileSync(join(out,basename(file)+'.bin'),bytes,{flag:'wx'})
}
export function replayStats(){return {matchedProjections:boxes,checkedJpegs:verified,differentJpegs:different,emptyMasted:empty}}

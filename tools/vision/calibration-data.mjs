// Only V3 validation inputs. Never read labels or features from the test
// sets or reference captures when fitting the calibration parameters.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {tokens} from './tokens.mjs'
import {visionNetwork} from '../../src/roles/vision/network.js'
import {groupsFor} from './unified-scores.mjs'
const root='research/vision',out=root+'/calibrated'
mkdirSync(out,{recursive:true})
const load=k=>readFileSync('models/vision-'+k+'.json')
const bytes=load('style'),mlp=JSON.parse(bytes),index=JSON.parse(load('index'))
assert.equal(mlp.revision,3)
const net=visionNetwork({index,mlp,calibrated:true})
const groups=[...groupsFor(root,'val'),['style',root+'/style',256]]
const data=[]
for(const [group,dir,size] of groups){
  const val=readFileSync(dir+'/frames.jsonl','utf8').split('\n').filter(Boolean)
    .map(JSON.parse).filter(f=>f.split==='val')
  assert.equal(val.length,size)
  for(const {id,seed,file,focus,plan} of val){
    const {vector,patches}=tokens(dir+'/'+file)
    const prediction=net(vector,patches)
    const truth=plan.rig.masts.map(m=>m.sail)
    data.push({group,id,seed,file,focus,truth,prediction})
  }
  console.log(group,size)
}
const sha=createHash('sha256').update(bytes).digest('hex')
writeFileSync(out+'/validation.json',JSON.stringify({sha,data})+'\n')

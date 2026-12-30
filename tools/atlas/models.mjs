import {existsSync,readFileSync} from 'node:fs'
import {basename} from 'node:path'
import {network} from '../../src/roles/mlp/network.js'
import {editNetwork} from '../../src/roles/mlp/edit-network.js'
import {styleNetwork} from '../../src/roles/mlp/style-network.js'

// The atlas can be built before training. The shipyard requires all three
// frozen geometry/edit and material networks.
const paths=[
  [1,'research/mlp/ship-mlp.json'],
  [2,'research/mlp/rag/ship-mlp-v2.json'],
  [3,'research/mlp/v3/ship-mlp-v3.json'],
  [4,'research/mlp/v4/ship-mlp-v4.json']
]
export function shipModels({pages=false}={}){
  const entries=new Map()
  for(const [version,trained] of paths){
    if(pages&&version===1)continue
    // A fresh checkout includes the released heads. Local training runs
    // keep their own outputs so experiments never replace those snapshots.
    const path=version===1||existsSync(trained)?trained:'models/'+basename(trained)
    if(!existsSync(path)){
      if(!pages)continue
      throw Error('Missing '+path+'. Restore the trained weights or run npm run mlp:'+(version===2?'rag':'v'+version)+':train')
    }
    const bytes=readFileSync(path)
    // Run the same shape, version and finite-weight checks as the browser.
    const model=JSON.parse(bytes)
    if(model.version!==version)throw Error('Wrong model version in '+path)
    if(version===4)styleNetwork(model)
    else if(version===3)editNetwork(model)
    else network(model)
    entries.set(basename(path),bytes)
  }
  return entries
}

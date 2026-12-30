// Match the local MLP tooling, but this training job only requires NumPy.
import {spawnSync} from 'node:child_process'
import {existsSync,readdirSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
const win=process.platform==='win32'
const candidates=[join(process.env.VIRTUAL_ENV||'.venv',win?'Scripts/python.exe':'bin/python'),
  win?'python.exe':'python3']
if(win){
  const root=join(homedir(),'AppData','Local','Python')
  if(existsSync(root))for(const dir of readdirSync(root).sort().reverse())
    if(/^pythoncore-[0-9.]+-64$/.test(dir))candidates.push(join(root,dir,'python.exe'))
}
const py=(process.env.PYTHON?[process.env.PYTHON]:candidates)
  .find(bin=>spawnSync(bin,['-c','import numpy'],{windowsHide:true}).status===0)
if(!py)throw Error('Set PYTHON to a Python interpreter with NumPy installed.')
const job=process.argv[2]
if(!['generate','train_v2'].includes(job))throw Error('Expected generate or train_v2')
const run=spawnSync(py,['-u','tools/loft/'+job+'.py'],{windowsHide:true,stdio:'inherit'})
if(run.error)throw run.error
process.exitCode=run.status??1

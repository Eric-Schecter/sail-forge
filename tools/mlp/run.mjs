// Respect an explicit interpreter or venv. Python Install Manager's Windows
// Store aliases may be unavailable to a sandboxed shell.
import {spawnSync} from 'node:child_process'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {existsSync,readdirSync} from 'node:fs'

const win=process.platform==='win32'
const exe=win?'Scripts/python.exe':'bin/python'
const venv=join(process.env.VIRTUAL_ENV||'.venv',exe)
const candidates=process.env.PYTHON?[process.env.PYTHON]:[]
if(!candidates.length){
  if(existsSync(venv))candidates.push(venv)
  candidates.push(win?'python.exe':'python3')
  if(win){
    const local=join(homedir(),'AppData','Local','Python')
    if(existsSync(local))for(const dir of readdirSync(local).sort().reverse()){
      if(/^pythoncore-[0-9.]+-64$/.test(dir))candidates.push(join(local,dir,'python.exe'))
    }
  }
}
const python=candidates.find(cmd=>spawnSync(cmd,['-c','import numpy,onnxruntime'],{windowsHide:true}).status===0)
if(!python)throw Error('Set PYTHON to an interpreter with numpy and onnxruntime installed.')
const script=process.argv.includes('--style-probes')?'tools/mlp/probe_styles.py':
  process.argv.includes('--styles')?'tools/mlp/train_styles.py':
  process.argv.includes('--edits')?'tools/mlp/train_edits.py':
  process.argv.includes('--rag')?'tools/mlp/train_rag.py':'tools/mlp/train.py'
const result=spawnSync(python,['-u',script],{stdio:'inherit',windowsHide:true})
if(result.error)throw result.error
process.exitCode=result.status??1

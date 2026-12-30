import {build} from 'vite'
import {resolve} from 'node:path'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {novaPlugin,novaNotices} from '../roles/nova.mjs'
import {shipModels} from './models.mjs'
const outDir=resolve('dist/atlas')
await build({
  configFile:false,root:resolve('src/atlas'),base:'./',publicDir:false,
  plugins:[novaPlugin()],build:{outDir,emptyOutDir:false,target:'es2022',chunkSizeWarningLimit:3000}
})
const three=fileURLToPath(new URL('../LICENSE',import.meta.resolve('three')))
for(const [name,bytes] of shipModels())writeFileSync(resolve(outDir,name),bytes)
writeFileSync(resolve(outDir,'NOTICES.txt'),novaNotices+'\n\n'+readFileSync(three,'utf8'))

// Server-side only. PowerShell uses Windows DPAPI in the current user context.
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {readFileSync} from 'node:fs'

export function protect(value,decrypt=false){
  if(process.platform!=='win32')throw Error('Windows credential storage requires Windows.')
  const action=decrypt?
    '$s=ConvertTo-SecureString $data;[Net.NetworkCredential]::new("",$s).Password':
    'ConvertTo-SecureString $data -AsPlainText -Force | ConvertFrom-SecureString'
  try{
    const pwsh=join(process.env.ProgramFiles,'PowerShell','7','pwsh.exe')
    return execFileSync(pwsh,['-NoProfile','-NonInteractive','-Command',
      '$ErrorActionPreference="Stop"; $data=[Console]::In.ReadToEnd().Trim(); '+action],
      {windowsHide:true,encoding:'utf8',input:value,stdio:'pipe',timeout:12000}).trim()
  }catch{throw Error('Windows credential access failed.')}
}

export function localZhipuKey(){
  if(process.platform!=='win32')return process.env.ZHIPU_API_KEY?.trim()||''
  const file=join(process.env.LOCALAPPDATA,'Pelagos-Shipyard','zhipu.dpapi')
  try{return protect(readFileSync(file,'utf8'),true)}
  catch{return ''}
}

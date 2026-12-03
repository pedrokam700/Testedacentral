import {spawn} from 'node:child_process';
import {access} from 'node:fs/promises';
import {join} from 'node:path';

export const origin='http://127.0.0.1:8876';
export const appPath='/Central-de-Controle-/';
export const windowsDirectory=process.platform==='win32' && process.env.LOCALAPPDATA
  ? join(process.env.LOCALAPPDATA,'Central-Trabalho-API'):null;

export async function openEdge(path,{minimized=false}={}){
  if(!windowsDirectory)return false;
  const locations=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean);
  for(const location of locations){
    const executable=join(location,'Microsoft','Edge','Application','msedge.exe');
    try{await access(executable);}catch{continue;}
    const args=['--user-data-dir='+join(windowsDirectory,'EdgeProfile')];
    if(minimized)args.push('--start-minimized','--new-window');
    const edge=spawn(executable,[...args,origin+path],{detached:true,stdio:'ignore',windowsHide:minimized});
    edge.on('error',()=>console.error('Não foi possível abrir o Edge dedicado.'));
    edge.unref();
    return true;
  }
  console.error('Edge não localizado. Abra a Central API no perfil dedicado.');
  return false;
}

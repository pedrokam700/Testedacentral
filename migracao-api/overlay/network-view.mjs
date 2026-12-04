import {networkMessage,readNetwork} from './network-state.mjs';

export function createNetworkHealthView(root){
  const panel=document.createElement('section');
  panel.className='mes-context-panel ames-network-panel';
  const heading=document.createElement('h3');
  heading.textContent='Rede do posto';
  const button=document.createElement('button');
  button.type='button';
  button.className='button secondary';
  button.textContent='Verificar rota do Windows';
  const status=document.createElement('p');
  status.setAttribute('role','status');
  panel.append(heading,button,status);
  async function refresh(){
    if(button.disabled)return;
    button.disabled=true;
    status.textContent='Verificando a rota…';
    try{status.textContent=networkMessage(await readNetwork());}
    finally{button.disabled=false;}
  }
  button.onclick=refresh;
  return {render(){if(!panel.isConnected)root.replaceChildren(panel);},refresh,clear(){panel.remove();}};
}

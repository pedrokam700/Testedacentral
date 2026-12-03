import {doc,getDoc,getDocFromServer,writeBatch} from '../../vendor/browser/firebase/10.8.0/firebase-firestore.js';

const memberRef=(db,uid)=>doc(db,'users',uid);
const directoryRef=(db,uid)=>doc(db,'apiDirectory',uid);
const publicProfile=({name,role,disabled})=>({name,role,disabled});

export async function verifyApiAccount(db,user,uid){
  if(!user || user.uid!==uid)throw Error('Sessão indisponível.');
  const profile=await getDocFromServer(memberRef(db,uid));
  const data=profile.data();
  if(data?.disabled!==false || data.email!==String(user.email||'').toLowerCase() ||
      !['admin','user'].includes(data.role))throw Error('Perfil não autorizado.');
}

export async function ensureApiProfile(db,user,{bootstrapUid,adminEmail},fallbackName){
  const profile=memberRef(db,user.uid);
  const roster=directoryRef(db,user.uid);
  const existing=await getDoc(profile);
  const email=String(user.email||'').toLowerCase();
  if(existing.exists()){
    const data=existing.data();
    if(data.email!==email || !['admin','user'].includes(data.role))
      throw Error('A conta Firebase diverge do perfil autorizado para a Central API.');
    if(data.disabled===false && !(await getDoc(roster)).exists()){
      const batch=writeBatch(db);
      batch.set(roster,publicProfile(data));
      await batch.commit();
    }
    return {docId:user.uid,...data};
  }
  if(user.uid!==bootstrapUid||email!==adminEmail)
    throw Error('Conta autenticada. Um administrador precisa autorizar seu UID na Central API.');
  const stamp=new Date().toISOString();
  const data={name:(fallbackName||user.displayName||email.split('@')[0]).trim().slice(0,130),
    email,role:'admin',disabled:false,createdAt:stamp,updatedAt:stamp};
  const batch=writeBatch(db);
  batch.set(profile,data);
  batch.set(roster,publicProfile(data));
  await batch.commit();
  return {docId:user.uid,...data};
}

export function renderCollaborators(root,db,people,account,bootstrapUid){
  const rows=root.querySelector('#adminUserRows');
  const node=(tag,text)=>{
    const element=document.createElement(tag);
    if(text!==undefined)element.textContent=text;
    return element;
  };
  let form=root.querySelector('[data-api-collaborator]');
  if(!form){
    form=node('form');
    form.dataset.apiCollaborator='';
    form.className='form-grid';
    for(const [key,title,type,maximum] of [
      ['name','Nome para a equipe','text',130],['uid','UID no Firebase Authentication','text',128],
      ['email','E-mail no Firebase Authentication','email',230]
    ]){
      const label=node('label',title),input=node('input');
      Object.assign(input,{name:key,type,maxLength:maximum,required:true});
      label.append(input);
      form.append(label);
    }
    const submit=node('button','Autorizar colaborador');
    submit.className='button primary';
    const status=node('p');
    status.setAttribute('role','status');
    form.append(submit,status);
    root.querySelector('.table-wrap').before(form);
  }
  const status=form.querySelector('[role=status]');
  form.onsubmit=async event=>{
    event.preventDefault();
    const button=form.querySelector('button');
    const input=new FormData(form);
    const uid=String(input.get('uid')).trim(),name=String(input.get('name')).trim();
    const email=String(input.get('email')).trim().toLowerCase();
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid)||!name||uid===bootstrapUid||people.some(person=>person.docId===uid)){
      status.textContent='Confira o UID. O colaborador precisa ter uma conta Firebase e ainda não estar na equipe.';
      return;
    }
    button.disabled=true;
    try{
      const stamp=new Date().toISOString();
      const profile={name,email,role:'user',disabled:false,createdAt:stamp,updatedAt:stamp};
      const batch=writeBatch(db);
      batch.set(memberRef(db,uid),profile);
      batch.set(directoryRef(db,uid),publicProfile(profile));
      await batch.commit();
      form.reset();
      status.textContent='Colaborador autorizado. Já pode entrar com a conta Firebase dele.';
    }catch(error){status.textContent='Autorização recusada. Confira se as regras atuais da Central API foram publicadas.';}
    finally{button.disabled=false;}
  };
  rows.replaceChildren(...people.map(person=>{
    const row=node('tr');
    const actions=node('td');
    row.append(node('td',person.name),node('td',person.docId),node('td',
      person.disabled?'Desativado':person.role==='admin'?'Administrador':'Usuário'),actions);
    if(person.docId===account.uid||person.docId===bootstrapUid){
      actions.textContent='Conta protegida';
      return row;
    }
    for(const [label,change] of [
      [person.role==='admin'?'Tornar usuário':'Promover a administrador',{role:person.role==='admin'?'user':'admin'}],
      [person.disabled?'Reativar':'Desativar',{disabled:!person.disabled}]
    ]){
      const button=node('button',label);
      button.type='button';
      button.className='button secondary';
      button.onclick=async()=>{
        button.disabled=true;
        try{
          const batch=writeBatch(db);
          batch.update(memberRef(db,person.docId),{...change,updatedAt:new Date().toISOString()});
          batch.update(directoryRef(db,person.docId),change);
          await batch.commit();
        }catch{status.textContent='Alteração de acesso recusada.';}
        finally{button.disabled=false;}
      };
      actions.append(button);
    }
    return row;
  }));
}

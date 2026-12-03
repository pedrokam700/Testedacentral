import assert from 'node:assert/strict';

// Local Firestore Emulator only. The identities are explicitly synthetic.
const host='http://127.0.0.1:18883';
const project='demo-central-api';
const base='projects/'+project+'/databases/(default)/documents';
const owner={uid:'owner-demo',email:'owner@example.test'};
const member={uid:'member-demo',email:'member@example.test'};
const guest={uid:'guest-demo',email:'guest@example.test'};
const stamp='2026-12-03T12:00:00.000Z';
let checked=0;
const b64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
function token({uid,email}){
  const today=Math.floor(Date.now()/1000);
  return b64({alg:'none',typ:'JWT'})+'.'+b64({
    iss:'https://securetoken.google.com/'+project,aud:project,sub:uid,user_id:uid,email,
    iat:today,exp:today+3600,auth_time:today,firebase:{sign_in_provider:'password'}
  })+'.';
}
async function request(path,user,body){
  return fetch(host+'/v1/'+base+path,{method:body?'POST':'GET',headers:{
    ...(user?{Authorization:'Bearer '+token(user)}:{}),'Content-Type':'application/json'
  },body:body?JSON.stringify(body):undefined});
}
function write(path,data,{exists,mask}={}){
  return {update:{name:base+'/'+path,fields:Object.fromEntries(Object.entries(data).map(([key,value])=>
    [key,typeof value==='boolean'?{booleanValue:value}:Array.isArray(value)?{arrayValue:{values:value}}:{stringValue:value}]))},
    ...(exists!==undefined?{currentDocument:{exists}}:{}),...(mask?{updateMask:{fieldPaths:mask}}:{})};
}
const grant=(user,role)=>[
  write('users/'+user.uid,{name:user.uid,email:user.email,role,disabled:false,createdAt:stamp,updatedAt:stamp},{exists:false}),
  write('apiDirectory/'+user.uid,{name:user.uid,role,disabled:false},{exists:false})
];
const patch=(path,data)=>write(path,data,{exists:true,mask:Object.keys(data)});
async function expectStatus(response,status){
  assert.equal(response.status,status,await response.text());
  checked++;
}
const commit=async(user,writes,status)=>expectStatus(await request(':commit',user,{writes}),status);
await expectStatus(await request('/apiDirectory'),403);
await commit(guest,grant(guest,'admin'),403);
await commit(owner,grant(owner,'admin').slice(0,1),403);
await commit(owner,grant(owner,'admin'),200);
// An older installation may already have the private Firebase profile.
await expectStatus(await fetch(host+'/v1/'+base+'/apiDirectory/'+owner.uid,{
  method:'DELETE',headers:{Authorization:'Bearer owner'}
}),200);
await commit(owner,grant(owner,'admin').slice(1),200);
await commit(owner,grant(member,'admin'),403);
await commit(owner,grant(member,'user'),200);
await expectStatus(await request('/apiDirectory',member),200);
await expectStatus(await request('/users',owner),403);
await expectStatus(await request('/users/'+member.uid,owner),403);
await expectStatus(await request('/users/'+member.uid,member),200);
await commit(member,[patch('users/'+member.uid,{role:'admin'}),patch('apiDirectory/'+member.uid,{role:'admin'})],403);
await commit(owner,[patch('users/'+member.uid,{role:'admin'})],403);
await commit(owner,[patch('apiDirectory/'+member.uid,{role:'admin'})],403);
await commit(owner,[patch('apiDirectory/'+member.uid,{email:'leak@example.test'})],403);
await commit(owner,[patch('users/'+member.uid,{email:'changed@example.test'})],403);
await commit(owner,[patch('users/'+member.uid,{role:'admin'}),patch('apiDirectory/'+member.uid,{role:'admin'})],200);
await commit(member,[patch('users/'+owner.uid,{disabled:true}),patch('apiDirectory/'+owner.uid,{disabled:true})],403);
await commit(owner,[patch('users/'+member.uid,{role:'user'}),patch('apiDirectory/'+member.uid,{role:'user'})],200);
const conversation={title:'private',messages:[],updatedAt:stamp,updatedBy:'Author',pinned:false,localId:'local-123',createdAt:stamp};
const privatePath='apiPersonal/'+member.uid+'/conversations/first';
await commit(member,[write(privatePath,conversation)],200);
await expectStatus(await request('/'+privatePath,owner),403);
await expectStatus(await request('/'+privatePath,member),200);
await commit(member,[patch(privatePath,{createdAt:'changed'})],403);
await commit(member,[write('aiConversations/old',conversation)],403);
await commit(member,[write('activities/activity1',{title:'synthetic'})],200);
await expectStatus(await request('/activities',{...member,email:'wrong@example.test'}),403);
await commit(owner,[write('amesTeamLines/TAN10101',{test:'synthetic'})],403);
await commit(owner,[patch('users/'+member.uid,{disabled:true}),patch('apiDirectory/'+member.uid,{disabled:true})],200);
await expectStatus(await request('/activities',member),403);
await expectStatus(await request('/apiDirectory',member),403);
console.log('Firestore Emulator: '+checked+' casos. Bootstrap, autorização, privacidade, espelho atômico, desativação e bloqueio de publicação A-MES.');

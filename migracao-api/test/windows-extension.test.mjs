import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {findEdgeExtension,refreshExtension,validatePackageExtension} from '../windows-extension.mjs';

test('updates the directory Edge registered and preserves its ID and local state',async()=>{
  const base=await mkdtemp(join(tmpdir(),'extension-upgrade-'));
  const profile=join(base,'EdgeProfile','Default');
  const installed=join(base,'Pasta escolhida no Edge');
  const packed=join(base,'Novo pacote');
  const incoming=join(packed,'dist','conector-api');
  const name='Central de Trabalho · Conector API experimental';
  const id='abcd'.repeat(8);
  const build={edition:'API',apiRevision:'a'.repeat(40),extensionVersion:'0.6.1',workingCopyModified:false,mesPublication:false};
  const settings={extensions:{settings:{[id]:{location:4,path:installed,manifest:{name}}}}};
  const put=(path,value)=>writeFile(path,JSON.stringify(value));
  try{
    for(const directory of [profile,installed,incoming])await mkdir(directory,{recursive:true});
    await put(join(profile,'Secure Preferences'),settings);
    await put(join(profile,'Preferences'),settings);
    await mkdir(join(profile,'Local Extension Settings',id),{recursive:true});
    const state=join(profile,'Local Extension Settings',id,'fixture');
    await writeFile(state,'local test state');
    const manifest={name,manifest_version:3,version:'0.6.1'};
    await put(join(incoming,'manifest.json'),manifest);
    await writeFile(join(incoming,'worker.mjs'),'test worker');
    await writeFile(join(incoming,'mes-tab.js'),'test tab');
    await cp(incoming,installed,{recursive:true});
    await put(join(installed,'manifest.json'),{...manifest,version:'0.6.0'});
    const files=[];
    for(const file of ['manifest.json','worker.mjs','mes-tab.js']){
      const bytes=await readFile(join(incoming,file));
      files.push({name:'dist/conector-api/'+file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
    }
    await put(join(packed,'MANIFEST.json'),{build,files});
    const before=await findEdgeExtension(join(base,'EdgeProfile'));
    assert.equal(before.id,id);
    assert.equal(before.version,'0.6.0');
    const checked=await validatePackageExtension(packed,build);
    assert.equal(await refreshExtension(before.directory,checked),true);
    assert.equal(await refreshExtension(before.directory,checked),false);
    assert.deepEqual(await findEdgeExtension(join(base,'EdgeProfile')),{...before,version:'0.6.1'});
    await assert.rejects(refreshExtension(before.directory,{...checked,manifest:{...manifest,version:'0.6.0'}}),/mais recente/);
    await put(join(installed,'manifest.json'),{...manifest,version:'0.6.01'});
    await assert.rejects(findEdgeExtension(join(base,'EdgeProfile')),/arquivos inesperados/);
    await put(join(installed,'manifest.json'),manifest);
    assert.equal(await readFile(state,'utf8'),'local test state');
    await writeFile(join(incoming,'worker.mjs'),'alterado');
    await assert.rejects(validatePackageExtension(packed,build),/integridade/);
    await put(join(profile,'Preferences'),{extensions:{settings:{['a'.repeat(32)]:settings.extensions.settings[id]}}});
    await assert.rejects(findEdgeExtension(join(base,'EdgeProfile')),/mais de uma/);
  }finally{await rm(base,{recursive:true,force:true});}
});

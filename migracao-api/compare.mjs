import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const sections=['summary','classification','grouped','detail','process','debug','materials','repair'];
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value==='object') return Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])]));
  return value;
}
function multiset(rows) {
  const counts=new Map();
  for(const row of rows) {
    const key=JSON.stringify(stable(row));
    counts.set(key,(counts.get(key)||0)+1);
  }
  return counts;
}
function differences(left,right) {
  const a=multiset(left),b=multiset(right);
  let onlyLeft=0,onlyRight=0;
  for(const [key,count] of a) onlyLeft+=Math.max(0,count-(b.get(key)||0));
  for(const [key,count] of b) onlyRight+=Math.max(0,count-(a.get(key)||0));
  return {equal:onlyLeft===0 && onlyRight===0,onlyLeft,onlyRight};
}

export function compareSources(sources) {
  if (sources.length!==3 || new Set(sources.map(x=>x?.source)).size!==3 ||
      !sources.every(x=>['python','api','mes'].includes(x?.source))) throw Error('A comparação requer Python, API e MES.');
  const scopeKeys=['line','start','end','observation'];
  const baseline=sources[0].scope;
  if (!baseline || !scopeKeys.every(k=>typeof baseline[k]==='string' && baseline[k]) ||
      sources.some(x=>scopeKeys.some(k=>x.scope?.[k]!==baseline[k]))) {
    throw Error('Os escopos ou a observação comparável divergem.');
  }
  return Object.fromEntries(sections.map(section=>{
    if (sources.some(x=>!Array.isArray(x.records?.[section]))) return [section,{state:'evidencia_ausente'}];
    const [python,api,mes]=['python','api','mes'].map(name=>sources.find(x=>x.source===name).records[section]);
    return [section,{state:'comparado',pythonMes:differences(python,mes),
      apiMes:differences(api,mes),pythonApi:differences(python,api)}];
  }));
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const sources=await Promise.all(process.argv.slice(2).map(async path=>JSON.parse(await readFile(path,'utf8'))));
    console.log(JSON.stringify(compareSources(sources),null,2));
  } catch(error) { console.error(error.message); process.exitCode=1; }
}

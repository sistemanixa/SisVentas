'use strict';
// Reuses existing wildcard bindings. A grant is usable only at a declared
// scalar path, with scalar OLD/NEW data and the caller's fresh-receipt gate.
const and=parts=>'('+parts.join(' && ')+')',or=parts=>'('+parts.join(' || ')+')';
const pathValue=parts=>parts.map(p=>p.startsWith('$')?p:JSON.stringify(p)).join(" + '/' + ");
const reserved=['__proto__','constructor','prototype'];
function dynamicSafety(parts){return and([...new Set(parts.filter(p=>p.startsWith('$')))].flatMap(p=>[p+'.matches(/^[-A-Za-z0-9_]{1,160}$/)',...reserved.map(value=>p+' !== '+JSON.stringify(value))]));}
function install({rules,fields,pattern,patterns=paths=>[pattern(paths)],leafGate,containerGate}){
 if(typeof pattern!=='function'||typeof leafGate!=='function'||typeof containerGate!=='function')throw Error('Falta política de grupos escalares.');
 const leaves=new Map(),containers=new Map();
 function group(map,node,actual){if(!map.has(node))map.set(node,{actual:[...actual],rows:[]});return map.get(node);}
 for(const field of fields){
  let node=rules;const actual=[],recordLength=field.parts[1]==='compras_resumen'?4:3;
  for(let index=0;index<field.parts.length;index++){
   const wanted=field.parts[index];let name;
   if(!wanted.startsWith('$')&&Object.hasOwn(node,wanted))name=wanted;
   else name=Object.keys(node).find(k=>k.startsWith('$'))||'$purchaseField'+index;
   if(!wanted.startsWith('$')&&actual.length<3&&!Object.hasOwn(node,wanted))throw Error('Falta una fuente revisada antes de agrupar.');
   node=node[name]??={};actual.push(name);
   if(index===field.parts.length-1)group(leaves,node,actual).rows.push(field);
   else if(index>=recordLength)group(containers,node,actual).rows.push(field.tokens.slice(0,index+1));
  }
 }
 for(const [node,{actual,rows}]of leaves){
  const byType=new Map();for(const row of rows){const oldGuard=row.oldGuard||'true',key=JSON.stringify([row.type,row.mode||'normal',oldGuard]);if(!['true','data.val() === true'].includes(oldGuard))throw Error('Preimagen escalar no revisada.');if(!byType.has(key))byType.set(key,{type:row.type,mode:row.mode||'normal',oldGuard,paths:[]});byType.get(key).paths.push(row.tokens);}
  const physical=pathValue(actual),typed=or([...byType.values()].map(({type,mode,oldGuard,paths})=>{if(!['normal','create','delete'].includes(mode))throw Error('Modo escalar no revisado.');const match=or(patterns(paths).map(value=>'('+physical+').matches(/'+value+'/)'));return and([match,oldGuard,...(mode==='create'?['!data.exists()','newData.exists()']:mode==='delete'?['data.exists()','!newData.exists()']:[]),'(!newData.exists() || ('+type+'))']);}));
  const gate=and(['!data.hasChildren()','!newData.hasChildren()',dynamicSafety(actual),typed,leafGate(actual)]);
  node['.write']='('+(node['.write']??'false')+') || '+gate;
  if(Object.hasOwn(node,'.validate'))node['.validate']='('+node['.validate']+') || '+gate;
 }
 for(const [node,{actual,rows}]of containers){
  // An absent validator originally imposed no condition. Preserve that
  // behavior; validation exceptions never grant a write to a container.
  if(!Object.hasOwn(node,'.validate')||node['.validate']===true)continue;
  const gate=and(['newData.hasChildren()',dynamicSafety(actual),or(patterns(rows).map(value=>'('+pathValue(actual)+').matches(/'+value+'/)')),containerGate(actual)]);
  node['.validate']='('+node['.validate']+') || '+gate;
 }
 return {scalarNodes:leaves.size,containerValidators:containers.size};
}
module.exports=Object.freeze({install,pathValue,dynamicSafety});

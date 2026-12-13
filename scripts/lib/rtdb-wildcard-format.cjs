'use strict';
// Offline final formatting only. Rename RTDB wildcard bindings by lexical depth.
// Never touch data paths, string literals, comments, regexes or index declarations.
const {tokens}=require('./rtdb-rules-expression-compact.cjs');
const tags=new Set(['.read','.write','.validate']);
const alphabet='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const binding=/^\$[a-zA-Z_][a-zA-Z_0-9]*$/;
function compact(document){
 if(!document?.rules||typeof document.rules!=='object'||Array.isArray(document.rules))throw Error('Missing Rules tree');
 let count=0,uses=0;
 const names=new Map();
 function expr(s,scope){
  if(typeof s!=='string'||!s.includes('$'))return s;
  const stream=tokens(s,true);
  let pos=0,code='';
  for(const t of stream){
   if(!binding.test(t.text))continue;
   if(!scope.has(t.text))throw Error('Unbound variable '+t.text);
   code+=s.slice(pos,t.start)+scope.get(t.text);pos=t.end;uses++;
  }
  code+=s.slice(pos);
  const revised=tokens(code,true);
  if(revised.length!==stream.length||stream.some((t,i)=>t.kind!==revised[i].kind||(scope.get(t.text)??t.text)!==revised[i].text))throw Error('Token boundary changed');
  return code;
 }
 function visit(node,scope,reverse){
  if(!node||typeof node!=='object'||Array.isArray(node))throw Error('Unexpected Rules node');
  const output=Object.create(null);
  for(const [key,value] of Object.entries(node)){
   let name=key,child=scope;
   if(key.startsWith('$')){
    if(!binding.test(key)||(scope.has(key)&&key!=='$index')||scope.size>=alphabet.length)throw Error('Unsupported wildcard '+key);
    // Legacy importHistory nests $index within $index. Preserve both exactly.
    const alias=key==='$index'?key:'$'+alphabet[scope.size];
    name=reverse?names.get(value):alias;
    if(!name||reverse&&key!==alias)throw Error('Unexpected wildcard location');
    child=new Map(scope);child.set(key,name);
    if(!reverse)count++;
   }
   if(Object.hasOwn(output,name))throw Error('Wildcard collision');
   output[name]=tags.has(key)?expr(value,scope):key.startsWith('.')?value:visit(value,child,reverse);
   if(!reverse&&key.startsWith('$'))names.set(output[name],key);
  }
  return output;
 }
 const rules=visit(document.rules,new Map(),false);
 const references=uses;
 if(JSON.stringify(visit(rules,new Map(),true))!==JSON.stringify(document.rules))throw Error('Rules round trip failed');
 const result={...document,rules};
 const size=v=>Buffer.byteLength(JSON.stringify(v));
 return {result,bindings:count,references,saved:size(document)-size(result)};
}
module.exports={compact};

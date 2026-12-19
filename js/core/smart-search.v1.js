(function(root,create){
 'use strict';
 const engine=create();
 if(typeof module==='object'&&module.exports)module.exports=engine;
 else{
  root.SVSmartSearch=engine;
  for(const event of ['sisventas:session-ended','sisventas:session-ready','sisventas:permissions-changed','sisventas:role-changed','pagehide'])
   root.addEventListener(event,engine.clear,true);
 }
})(globalThis,function(){
 'use strict';
 const memo=new Map();
 function clear(){memo.clear();}
 function fold(value){
  const s=String(value??'');
  if(memo.has(s))return memo.get(s);
  const out=s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
  if(s.length<=160){
   if(memo.size>=4096)memo.delete(memo.keys().next().value);
   memo.set(s,out);
  }
  return out;
 }
 // Local text filters only. Identifier equality and business rules stay outside this matcher.
 function contains(value,query){
  const text=String(value??''),q=String(query??'');
  if(text.includes(q))return true;
  if(!/[^\x00-\x7f]|[A-Z]|\s{2}/.test(text)&&!/[^\x00-\x7f]|[A-Z]|\s{2}/.test(q))return false;
  const key=fold(q);
  return !!key&&fold(text).includes(key);
 }
 function choose(text,preferred,sample){
  if(text.length<4||!sample.length)return preferred;
  const pieces=new Set();
  for(let i=0;i+3<=text.length;i++){
   const piece=text.slice(i,i+3);
   if(!piece.includes(' '))pieces.add(piece);
  }
  const encode=p=>Array.from(p,c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
  let lowest=Infinity,result=preferred;
  for(const piece of pieces){
   let hits=0;
   for(const haystack of sample)if(haystack.includes(piece)&&++hits>lowest)break;
   if(hits<lowest||hits===lowest&&encode(piece)===preferred){lowest=hits;result=encode(piece);}
  }
  return result;
 }
 return Object.freeze({fold,contains,choose,clear});
});

'use strict';
module.exports=function install(c){
 const remoteDrafts=new Map();
 c.fbRunTransaction=async(path,transform,options)=>{
   if(options.applyLocally!==false)throw Error('Se requiere confirmación');
   const id=path.split('/').pop(), old=remoteDrafts.get(path)??null;
   const next=transform(old);
   if(next===undefined)return {committed:false,snapshot:{val:()=>old}};
   await c.fbUpdate(path.slice(0,-id.length-1),{[id]:next});
   remoteDrafts.set(path,next);
   return {committed:true,snapshot:{val:()=>next}};
 };
 };

'use strict';
// Pure, synchronous browser/Node oracle. No yield between draining records and
// reading effects. Forward schedulers unchanged, but reject any job attributed
// to replay, including Promise handlers and async callback return values.
module.exports=function observeRetiredReplay(root,{target,replay,readState,readInspections,readWrites}){
 const scheduled={},restores=[],observer=new root.MutationObserver(()=>{});
 const stateBefore=readState(),inspectionsBefore=readInspections(),writesBefore=readWrites();
 let error=null,mutations=0;
 function wrap(owner,key,label){
  if(typeof owner?.[key]!=='function')return;
  const original=owner[key];scheduled[label]=0;
  owner[key]=function(...args){scheduled[label]++;return Reflect.apply(original,this,args);};
  restores.push(()=>{owner[key]=original;});
 }
 observer.observe(target,{subtree:true,childList:true,attributes:true,characterData:true});observer.takeRecords();
 try{
  for(const name of ['setTimeout','setInterval','requestAnimationFrame','requestIdleCallback','queueMicrotask'])wrap(root,name,name);
  for(const name of ['then','catch','finally'])wrap(root.Promise?.prototype,name,'Promise.'+name);
  scheduled.asyncResult=0;
  const result=replay(),results=Array.isArray(result)?result:[result];
  for(const value of results)if(value&&(typeof value==='object'||typeof value==='function')&&typeof value.then==='function')scheduled.asyncResult++;
 }catch(failure){error=String(failure?.message||failure);}
 finally{mutations=observer.takeRecords().length;for(const restore of restores.reverse())restore();observer.disconnect();}
 return {inspections:readInspections()-inspectionsBefore,mutations,scheduled,sameState:readState()===stateBefore,writes:readWrites()-writesBefore,error};
};

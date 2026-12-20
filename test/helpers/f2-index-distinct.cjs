'use strict';
// Sólo laboratorio. Se descarta toda evidencia al terminar la transacción.
const {isDeepStrictEqual:same}=require('node:util');
const eligible=p=>/^sv_(client_accounts|commercial_pages)\/v1\/[^/]+\/[^/]+/.test(p);
function distinct(open){
 return (file,base)=>{
  const store=open(file,base);
  return {...store,atomic:fn=>store.atomic(tx=>{
   const seen=new Map();
   let active=true;
   try{return fn({...tx,
    read(p){
     const value=tx.read(p);
     if(eligible(p)&&value!=null)seen.set(p,structuredClone(value));
     return value;
    },
    write(p,value){
     if(active&&seen.has(p)&&same(seen.get(p),value))return;
     for(const k of seen.keys()){
      if(k===p||k.startsWith(p+'/')||p.startsWith(k+'/'))seen.delete(k);
     }
     return tx.write(p,value);
    }
   });}finally{active=false;seen.clear();}
  })};
 };
}
module.exports={distinct};

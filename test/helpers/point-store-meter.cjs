'use strict';
// Mide valores JSON lógicos que atraviesan la API del almacén en el ensayo.
// No son páginas SQLite, viajes de red ni una estimación de cobro.
const Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const size=value=>Buffer.byteLength(JSON.stringify(value),'utf8');
const singleton=new Set(['sv_labor_guard','sv_purchase_commercial_active','sv_purchase_head']);
function classify(path){
 if(typeof path!=='string'||path.split('/').some(k=>!k||k==='.'||k==='..'||['constructor','prototype','__proto__'].includes(k)))throw Error('point-path');
 const [root,collection,key]=path.split('/');
 if(!collection&&!singleton.has(root)&&!/^sv_[a-z_]+_config$/.test(root))throw Error('point-root '+root);
 if(root==='sisventas'&&!key)throw Error('point-collection '+collection);
 if(/^sv_(commercial_pages|client_accounts)\/v1\/search(ByStatus)?\/[^/]+$/.test(path))throw Error('point-search-root');
 if(root==='shared'||root==='archive')throw Error('point-envelope');
 return root==='sisventas'?root+'/'+collection:root;
}
function meter(){
 const events=[];
 function storeFactory(file,base){
  const store=Store.open(file,base);
  function scope(tx,kind){
   const event={kind,outcome:'open',reads:0,readBytes:0,writes:0,writeBytes:0,receipts:0,groups:Object.create(null)};
   const distinct=new Set();
   events.push(event);
   function record(name,path,group,value){
    const n=size(value);
    const branch=event.groups[group]??={reads:0,writes:0};
    if(name==='read'||name==='one'){
     distinct.add(path);
     event.distinct=distinct.size;
     event.reads++;branch.reads++;event.readBytes+=n;
    }else{
     event.writes++;branch.writes++;event.writeBytes+=n;
     if(name==='insert')event.receipts++;
    }
   }
   const api={
    exactSearch(p,expected){
     const n=tx.exactSearch(p,expected);
     event.searchRows=(event.searchRows||0)+n;
     record('read',p,'search-proof',n);return n;
    },
    materialKeys(field,value){
     const keys=tx.materialKeys(field,value);
     record('read',JSON.stringify([field,value]),'material-index',keys);return keys;
    },
    hasPending(){const v=tx.hasPending();record('read','sv_purchase_pending','pending-exists',v);return v;},
    read(p){const group=classify(p),value=tx.read(p);record('read',p,group,value);return value;},
    one(id){const value=tx.one(id);record('one','ack:'+id,'oc_ack',value);return value;}
   };
   if(kind==='transaction'){
    api.write=(p,v)=>{const group=classify(p);tx.write(p,v);record('write',p,group,v);};
    api.insert=v=>{tx.insert(v);record('insert',null,'oc_ack',v);};
   }else{
    api.close=()=>{tx.close();event.outcome='closed';};
   }
   return {api,event};
  }
  return Object.freeze({
   databaseId:store.databaseId,close:store.close,
   snapshot(){return scope(store.snapshot(),'snapshot').api;},
   atomic(fn){
    let entry;
    try{
     const result=store.atomic(tx=>{entry=scope(tx,'transaction');return fn(entry.api);});
     entry.event.outcome='committed';
     return result;
    }catch(error){
     if(entry)entry.event.outcome='rolled-back';
     throw error;
    }
   }
  });
 }
 return {storeFactory,report:()=>structuredClone(events)};
}
module.exports={meter};

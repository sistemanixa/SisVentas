'use strict';
// Release candidate wiring. Explicit server opt-in; no activation or signing.
const Readiness=require('./ot-delete-stock-readiness'),Protocol=require('./ot-delete-stock-commit-protocol'),Operational=require('./ot-delete-operational-runtime');
const planner=require('./ot-delete-compound-plan'),{project}=require('./ot-delete-compound-projection');
function create({env=process.env,store,runtime,databaseURL,accessToken,sdkTransport=null,now=Date.now}={}){
 if(env.OT_DELETE_STOCK_READY!=='true')return null;
 if(!store||typeof store.read!=='function'||typeof store.exists!=='function'||typeof runtime!=='function')throw TypeError('Faltan puertos de eliminación compuesta.');
 let protocol;
 const delegate=Object.freeze({assertPrepared(...args){if(!protocol)throw Error('El protocolo compuesto no está preparado.');return protocol.assertPrepared(...args);}});
 const operational=Operational.create({env,read:store.read,exists:store.exists,runtime,now,compoundOTDeleteStockProtocol:delegate});
 let pins=null;try{if(typeof env.OT_DELETE_STOCK_PINS_JSON==='string'&&env.OT_DELETE_STOCK_PINS_JSON.length<=32768)pins=JSON.parse(env.OT_DELETE_STOCK_PINS_JSON);}catch{}
 const readiness=Readiness.create({publicKey:env.OT_DELETE_STOCK_PUBLIC_KEY,pins,read:store.read,existingOperational:operational,now});
 const transport=sdkTransport||require('./ot-delete-stock-sdk-transport').create({databaseURL,accessToken,now});if(typeof transport?.commit!=='function')throw TypeError('Falta el transporte SDK limitado.');
 protocol=Protocol.create({planner,project,readiness,now});
 return Object.freeze({configured:readiness.configured,readiness,operational,protocol,runtime,transport});
}
module.exports={create};

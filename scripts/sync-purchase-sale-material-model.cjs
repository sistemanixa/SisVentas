'use strict';
// Development-time extraction only. Runtime imports static functions, never app source.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),orders=fs.readFileSync(path.join(root,'js/modules/purchase-orders.js'),'utf8').replace(/\r\n/g,'\n'),quote=fs.readFileSync(path.join(root,'cotizador/commercial-models/purchase-local-quote.v1.js'),'utf8').replace(/\r\n/g,'\n');
function extract(source,name){const re=new RegExp('^\\s{0,2}function '+name+'\\(','m'),start=source.search(re);if(start<0)throw Error('Missing canonical '+name);const ends=/^ {0,2}\}/gm;ends.lastIndex=start;for(let match;(match=ends.exec(source));){const text=source.slice(start,match.index+match[0].length).trim();try{new vm.Script(text);return text;}catch(_){}}throw Error('Incomplete canonical '+name);}
const parts=[...['proveedoresVinculadosProducto','origenProveedorProducto'].map(name=>extract(quote,name)),...['providerMaster','providersFor','safeProviderUrl','buildMaterialItem'].map(name=>extract(orders,name))],digest=crypto.createHash('sha256').update(parts.join('\n\n')).digest('hex');
const output=`'use strict';
// Generated from active providersFor/buildMaterialItem and the frozen local quote functions.
// Strict FK admission excludes the legacy by-name branch before these functions run.
const Catalog=require('../purchase-catalog-policy');
function build({item,index,product,providers,context={},stamp,actor}){
 if(!product||!Array.isArray(product.proveedores)||!product.proveedores.length||!Array.isArray(providers)||!Number.isSafeInteger(stamp)||typeof actor!=='string')throw Error('Falta verificar la cotización del material.');
 const snapshot=JSON.parse(JSON.stringify({item,product,providers})),proveedoresData=snapshot.providers;
 product=snapshot.product;item=snapshot.item;
 const Date={now:()=>stamp},window={proveedoresData,currentUserUid:actor};
 function findProduct(){return product;}
 function isLabor(product,original){return product?Catalog.isLabor(product):Catalog.isLabor(original);}
 ${parts.join('\n\n')}
 window.proveedoresVinculadosProducto=proveedoresVinculadosProducto;window.origenProveedorProducto=origenProveedorProducto;
 return buildMaterialItem(item,index);
}
module.exports=Object.freeze({build,sourceDigest:'${digest}'});
`;
const target=path.join(root,'cotizador/commercial-models/purchase-sale-material-item.v1.js');if(process.argv.includes('--check')){if(fs.readFileSync(target,'utf8').replace(/\r\n/g,'\n')!==output)throw Error('El material de preparación no coincide con sus funciones canónicas activas.');console.log('Purchase sale material source parity verified');}else{fs.writeFileSync(target,output);console.log('Generated canonical sale preparation material builder');}

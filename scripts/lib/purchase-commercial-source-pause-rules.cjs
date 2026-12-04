'use strict';
// Compose last, after grants have been installed. Metadata workers do not write
// these originals. A pending commercial outbox holds their before/after images.
const DOMAINS=Object.freeze(['ventas','ordenes','listas_materiales','inventario_operativo']);
function protect(input){
 const out=structuredClone(input),root=out.rules;if(!root?.sisventas)throw Error('Se requieren las fuentes comerciales revisadas.');
 const idle="!root.child('sv_purchase_commercial_active').exists()";
 function restrict(node){if(Object.hasOwn(node,'.write'))node['.write']='('+node['.write']+') && '+idle;}
 function walk(node){restrict(node);for(const [name,value]of Object.entries(node))if(!name.startsWith('.')&&value&&typeof value==='object')walk(value);}
 // An ancestor grant cannot be revoked by a child's rule.
 restrict(root);restrict(root.sisventas);for(const domain of DOMAINS){if(!root.sisventas[domain])throw Error('Falta la fuente '+domain);walk(root.sisventas[domain]);}
 return out;
}
module.exports=Object.freeze({protect,DOMAINS});

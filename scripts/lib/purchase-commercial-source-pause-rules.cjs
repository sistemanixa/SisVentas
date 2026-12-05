'use strict';
// Compose last, after grants have been installed. Metadata workers do not write
// these originals. A pending commercial outbox holds their before/after images.
const DOMAINS=Object.freeze(['ventas','ordenes','listas_materiales','inventario_operativo','compras_resumen']);
function restrictSources(input,incoming){
 const out=structuredClone(input),root=out.rules;if(!root?.sisventas)throw Error('Se requieren las fuentes comerciales revisadas.');
 const idle="!root.child('sv_purchase_commercial_active').exists()";
 function restrict(node,depth){if(Object.hasOwn(node,'.write')&&node['.write']!==false&&node['.write']!=='false')node['.write']='('+node['.write']+') && '+idle+(incoming?" && !newData"+'.parent()'.repeat(depth)+".child('sv_purchase_commercial_active').exists()":'');}
 function walk(node,depth){restrict(node,depth);for(const [name,value]of Object.entries(node))if(!name.startsWith('.')&&value&&typeof value==='object')walk(value,depth+1);}
 // An ancestor grant cannot be revoked by a child's rule.
 restrict(root,0);restrict(root.sisventas,1);for(const domain of DOMAINS){if(!root.sisventas[domain])throw Error('Falta la fuente '+domain);walk(root.sisventas[domain],2);}
 return out;
}
// Apply BEFORE installing approved leaf grants: an incoming commercial commit
// must not borrow legacy permissions to smuggle additional source changes.
function protectLegacy(input){return restrictSources(input,true);}
// Apply LAST: nobody writes originals while the outbox is already active.
function protect(input){return restrictSources(input,false);}
module.exports=Object.freeze({protect,protectLegacy,DOMAINS});

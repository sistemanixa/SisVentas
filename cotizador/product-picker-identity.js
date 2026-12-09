'use strict';
const M=require('./product-picker-search-model');
const fail=message=>Object.assign(Error(message),{statusCode:409,code:'SV_PRODUCT_PICKER_REVIEW'});
function identity(p,k){const code=String(p?.codigo||'').trim().toUpperCase(),id=String(p?.id||p?.idProducto||'').trim();return code?'codigo:'+code:id?'id:'+id:'key:'+k;}
function publicIdentity(p,k){const code=String(p?.codigo||'').trim().toUpperCase();return code?'codigo:'+code:'key:'+k;}
async function resolve({productKey,product,actor,queryProductsAsUser,queryIdentity,readAlias,publicOnly=false,reducedIdentity=false}){
 if(!M.key(productKey)||!M.plain(product)||typeof queryIdentity!=='function'||typeof readAlias!=='function')throw fail('Falta verificar la identidad del catálogo.');
 const identify=publicOnly?publicIdentity:identity,kind=identify(product,productKey),code=String(product.codigo||'').trim(),rawId=product.id||product.idProducto,records=new Map([[productKey,product]]);
 const hints=await queryIdentity(M.digest(kind));if(hints!==null&&!M.plain(hints)||Object.keys(hints||{}).length>=3)throw fail('El grupo de identidad necesita revisión.');
 if(code&&String(product.codigo)!==code.toUpperCase()&&!hints)throw fail('El código no canónico todavía no tiene grupo verificado.');
 for(const[k,v]of Object.entries(hints||{})){if(v!==true||!M.key(k))throw fail('El grupo de identidad no es válido.');if(k===productKey)continue;const current=await readAlias(k);if(current&&identify(current,k)===kind)records.set(k,current);}
 if(!publicOnly&&!reducedIdentity){if(typeof queryProductsAsUser!=='function')throw fail('Falta la consulta autorizada de identidad.');
 if(kind.startsWith('key:'))return productKey;
 if(!code&&rawId==null)throw fail('Falta la identidad legacy del producto.');
 const requests=[];
 if(code){for(const value of new Set([String(product.codigo),code.toUpperCase(),code.toLowerCase()])){if(!value||value.length>128)throw fail('El código excede el límite.');requests.push(['codigo',value]);}requests.push(['cod',code]);}
 else{if(!['string','number'].includes(typeof rawId)||String(rawId).length>128)throw fail('El identificador legacy requiere revisión.');for(const field of ['id','idProducto']){requests.push([field,rawId]);if(typeof rawId==='number')requests.push([field,String(rawId)]);else if(/^\d+$/.test(rawId)&&Number.isSafeInteger(Number(rawId)))requests.push([field,Number(rawId)]);}}
 for(const[field,value]of requests){const map=await queryProductsAsUser(field,value,actor,3);if(map!==null&&!M.plain(map)||Object.keys(map||{}).length>=3)throw fail('La identidad tiene demasiados candidatos; requiere revisión.');for(const[k,p]of Object.entries(map||{})){if(!M.key(k)||!M.plain(p))throw fail('La consulta de identidad es inválida.');if(identity(p,k)===kind)records.set(k,p);}}
 }
 const ids=[...records.keys()];if(ids.length===1)return ids[0];const preferred=ids.filter(k=>k.startsWith('prod_'));if(preferred.length!==1)throw fail('El código tiene referencias ambiguas.');return preferred[0];
}
module.exports=Object.freeze({identity,publicIdentity,resolve});

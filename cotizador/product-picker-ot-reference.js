'use strict';
const M=require('./product-picker-search-model');
const fail=message=>Object.assign(Error(message),{statusCode:409,code:'SV_PRODUCT_PICKER_OT_REVIEW'});
function create({read,readAsUser,queryProductsAsUser,authorizeCorrection,quoteProduct}={}){if([read,readAsUser,queryProductsAsUser,authorizeCorrection,quoteProduct].some(f=>typeof f!=='function'))throw TypeError('Faltan puertos de referencia OT.');
 async function reference(actor,body){if(!M.plain(body)||Object.keys(body).sort().join('|')!=='otKey|rowIndex'||!M.key(body.otKey)||!Number.isSafeInteger(body.rowIndex)||body.rowIndex<0||body.rowIndex>=1000)throw fail('Referencia de OT inválida.');
 const permission=await authorizeCorrection(actor),otPath='sisventas/ordenes_trabajo/'+body.otKey,ot=await readAsUser(otPath,actor);
 if(!M.plain(ot)||!Array.isArray(ot.materiales)||!M.key(ot.ventaFbKey)||!M.plain(ot.materiales[body.rowIndex]))throw fail('Hace falta el material original y su venta canónica.');
 const row=ot.materiales[body.rowIndex],aliases=['productoKey','productoFbKey','productKey'].filter(k=>row[k]!=null).map(k=>row[k]);if(aliases.some(v=>!M.key(v))||new Set(aliases).size>1)throw fail('El material tiene referencias contradictorias.');
 let productKey=aliases[0],code=row.cod||row.codigo;
 if(!productKey){if(typeof code!=='string'||!code||code.length>128)throw fail('El material no tiene código resoluble.');const maps=await Promise.all(['codigo','cod'].map(field=>queryProductsAsUser(field,code,actor)));
 const found=new Map();for(let i=0;i<maps.length;i++){const data=maps[i];if(data!==null&&!M.plain(data)||Object.keys(data||{}).length>2)throw fail('La consulta devolvió una referencia inválida.');for(const[k,p]of Object.entries(data||{})){if(!M.key(k)||!M.plain(p)||p[['codigo','cod'][i]]!==code)throw fail('El código no coincide exactamente.');found.set(k,p);}}
 if(found.size!==1)throw fail('El código del material falta o es ambiguo.');productKey=[...found.keys()][0];
 }
 const path='sisventas/productos/'+productKey,product=await readAsUser(path,actor),salePath='sisventas/ventas/'+ot.ventaFbKey,sale=await readAsUser(salePath,actor);
 if(!M.plain(product)||!M.plain(sale))throw fail('Falta el producto o la venta original.');const summary=M.project(productKey,product);
 const quantityFields=['vendida','qty','cantidad','cant'].filter(k=>row[k]!=null),quantity=row[quantityFields[0]];if(!Number.isFinite(quantity)||quantity<=0||quantityFields.some(k=>row[k]!==quantity))throw fail('La cantidad original requiere revisión.');
 const context={tipoCambioConfig:await read('sisventas/config/tipoCambio'),preferences:await read('sisventas/config/preferencias')},priced=await quoteProduct(product,context);
 if(!Number.isFinite(priced.unitPriceARS)||priced.unitPriceARS<=0)throw fail('El producto original no tiene un precio canónico válido.');
 if(M.digest(await readAsUser(otPath,actor))!==M.digest(ot)||M.digest(await readAsUser(path,actor))!==M.digest(product)||M.digest(await readAsUser(salePath,actor))!==M.digest(sale)||M.digest({tipoCambioConfig:await read('sisventas/config/tipoCambio'),preferences:await read('sisventas/config/preferencias')})!==M.digest(context)||M.digest(await authorizeCorrection(actor))!==M.digest(permission))throw fail('La referencia cambió durante su lectura.');
 return{ok:true,otKey:body.otKey,rowIndex:body.rowIndex,productKey,code:summary.code,name:summary.name,unit:summary.unit,quantity,expectedOTHash:M.digest(ot),expectedProductHash:M.digest(product),expectedSaleHash:M.digest(sale),expectedUnitPrice:priced.unitPriceARS};
 }
 return Object.freeze({reference});
}
module.exports=Object.freeze({create});

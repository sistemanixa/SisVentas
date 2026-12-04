'use strict';
// Canonical ProductProviderReadModel.isLabor classification, kept in parity tests.
const normalized=value=>String(value??'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-AR');
function isLabor(product){
 product=product||{};
 const explicit=product.esManoDeObra===true||product.esManoDeObra===1||normalized(product.esManoDeObra)==='true'||product.esManoObra===true||product.esManoObra===1||normalized(product.esManoObra)==='true';
 if(explicit)return true;
 const category=normalized(product.categoria||product.catId||product.tipoProducto),name=normalized(product.nombre||product.descripcion);
 return category.includes('mano de obra')||/^mano de obra\b/.test(name);
}
module.exports=Object.freeze({isLabor});

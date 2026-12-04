'use strict';
const P=require('../../cotizador/ot-additional-products-policy'),{digest}=require('../../cotizador/labor-guard'),assert=require('node:assert/strict');
function fixture(role='administrativo'){
 const otPath='sisventas/ordenes_trabajo/O',salePath='sisventas/ventas/S',claimPath='sisventas/reclamos/R',actor={uid:'u',claims:{uid:'u',svAccessVersion:'v1'}};
 const item={cod:'A',desc:'A',qty:1,punit:100,disc:0,sub:100,costoUnitarioCompra:10};
 const sale={id:'V1',reclamoKey:'R',items:[item],subtotal:100,iva:0,total:100,descuento:0,conIva:false,audit:[]};
 const ot={origen:'reclamo',reclamoKey:'R',ventaFbKey:'S',ventaId:'V1',estado:'en_proceso',materiales:[],audit:[]};
 const material={cod:'B',desc:'B',productoKey:'P-B',devueltaPendiente:0,devuelta:0,enTecnico:0,danada:0,faltante:0,qty:2,vendida:2,cantidad:2,entregada:0,instalada:0,custodiaActiva:false,custodiaClasificada:false,punit:20,sub:40,adicionalOT:true,origen:'adicional_ot',destinoVenta:'original',ventaDestinoFbKey:'S',ventaDestinoId:'V1',agregadoEn:'2026-12-04',agregadoPor:'Fixture'};
 const rows={[otPath]:ot,[salePath]:sale,[claimPath]:{ventaFbKey:'S',otKey:'O'},'sv_chat_roles/u':{activo:true,rol:role},['sv_permisos/'+role]:{indiceVersion:2,indiceRevision:3,indiceModulos:{ordentrabajo:true,venta:true},acciones:{ot:{corregirMateriales:true},ventas:{editar:true}}},'sv_access_resets/u':{version:'v1'}};
 const audit=[{fecha:'2026-12-04',usuario:'Fixture',accion:'Adicional'}],value={[otPath+'/materiales']:[material],[otPath+'/audit']:audit,[salePath+'/items']:[item,{cod:'B',desc:'B',qty:2,punit:20,disc:0,sub:40,adicionalOT:true,origenOTKey:'O',imagenUrl:'',productoFbKey:'',costoUnitarioCompra:5}],[salePath+'/subtotal']:140,[salePath+'/iva']:0,[salePath+'/total']:140,[salePath+'/descuento']:0,[salePath+'/audit']:audit};
 value[salePath+'/items'][1].esManoDeObra=false;
 const body={id:'operation_fixture',kind:'atomic',path:'',purpose:P.PURPOSE,expectedHashes:{[otPath]:digest(ot),[salePath]:digest(sale)},value};
 Object.assign(rows,require('../../cotizador/payment-membership-index').buildIndex({},{generation:'fiction-membership',ready:true}).patch);
 const reads=[],read=async path=>structuredClone(rows[path]??null),readAsUser=async path=>{reads.push(path);assert([otPath,claimPath].includes(path));return read(path);};
 return {actor,body,rows,read,readAsUser,reads,otPath,salePath,claimPath};
}
module.exports={fixture};

'use strict';
const tipos=new Map([['FACTURA A',1],['FACTURA B',6],['NOTA DE CREDITO A',3],['NOTA DE CREDITO B',8]]);
const iva=new Map([['RI',1],['E',4],['CF',5],['M',6],['IVNA',15]]);
function check(ok,msg){if(!ok)throw Error(msg)}
function fecha(value){
 const iso=String(value).replace(/^(\d\d)\/(\d\d)\/(\d{4})$/,'$3-$2-$1');
 check(/^\d{4}-\d\d-\d\d$/.test(iso)&&new Date(iso).toISOString().slice(0,10)===iso,'Fecha fiscal inválida');
 return iso.replaceAll('-','');
}
function entero(v,max){
 check(/^\d+$/.test(String(v))&&Number(v)>0&&Number(v)<=max,'Numeración inválida');return Number(v);
}
function cents(v){
 const n=Math.round(Number(v)*100);
 check(Number.isSafeInteger(n)&&n>0&&Math.abs(n-Number(v)*100)<0.0001,'Importe inválido');return n;
}
function solicitud({cliente:c,comprobante:f},preparacion,{numero,concepto,desde,hasta,vencimiento}){
 const tipo=tipos.get(f.tipo),cond=iva.get(c.condicion_iva),doc={DNI:96,CUIT:80,OTRO:99}[c.documento_tipo];
 check(tipo!==1||cond===1,'Factura A habilitada solo para responsables inscriptos');
 check(tipo&&cond&&([1,6].includes(cond)===[1,3].includes(tipo)),'Clase incompatible con IVA');
 check(!c.condicion_iva_operacion||c.condicion_iva_operacion===c.condicion_iva,'IVA contradictorio');
 const id=String(c.documento_nro);
 check(doc===80?/^\d{11}$/.test(id):cond===5&&(doc===96?/^\d{7,8}$/.test(id):doc===99&&id==='0'),'Documento inválido');
 check(f.moneda==='PES'&&Number(f.cotizacion)===1&&[1,2,3].includes(concepto),'Revisá moneda y concepto');
 const net=cents(preparacion.neto),total=cents(f.total),tax=total-net;
 check(total===cents(preparacion.total)&&tax===Math.round(net*21/100)&&preparacion.detalle?.length&&preparacion.detalle.every(l=>Number(l.producto.alicuota)===21),'Solo IVA 21% con importes conciliados');
 const n=entero(numero,99999999),date=fecha(f.fecha);
 const d={Concepto:concepto,DocTipo:doc,DocNro:Number(id),CbteDesde:n,CbteHasta:n,CbteFch:date,ImpTotal:total/100,ImpTotConc:0,ImpNeto:net/100,ImpOpEx:0,ImpTrib:0,ImpIVA:tax/100};
 if(concepto!==1){
  d.FchServDesde=fecha(desde);d.FchServHasta=fecha(hasta);d.FchVtoPago=fecha(vencimiento);
  check(d.FchServDesde<=d.FchServHasta&&d.FchVtoPago>=date,'Período inválido');
 }
 Object.assign(d,{MonId:'PES',MonCotiz:1,CondicionIVAReceptorId:cond});
 if([3,8].includes(tipo)){
  const a=f.comprobantes_asociados?.[0];
  check(f.comprobantes_asociados?.length===1&&tipos.get(a.tipo_comprobante)===tipo-2,'Factura asociada inválida');
  d.CbtesAsoc={CbteAsoc:{Tipo:tipo-2,PtoVta:entero(a.punto_venta,99999),Nro:entero(a.numero,99999999),CbteFch:fecha(a.fecha)}};
 }else check(!f.comprobantes_asociados?.length,'Asociación inesperada');
 d.Iva={AlicIva:{Id:5,BaseImp:d.ImpNeto,Importe:d.ImpIVA}};
 return {FeCabReq:{CantReg:1,PtoVta:entero(f.punto_venta,99999),CbteTipo:tipo},FeDetReq:{FECAEDetRequest:d}};
}
module.exports={solicitud};

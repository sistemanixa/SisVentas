'use strict';
// Pure source transformation for the next immutable app. It never writes a file.
function replaceOnce(source,before,after){
 if(source.split(before).length!==2)throw Error('El ancla de integración OT no es única.');
 return source.replace(before,after);
}
function apply(input){
 let source=input.replace(/\r\n/g,'\n');
 const start=source.indexOf('function ventaDetalleResolverOT(venta) {'),end=source.indexOf('\nfunction ventaDetalleRepararVinculoOT(',start);
 if(start<0||end<start||source.includes('function ventaDetalleVinculoOT('))throw Error('La aplicación no tiene el contrato OT esperado.');
 source=source.slice(0,start)+`function ventaDetalleVinculoOT(venta) {
  if (!venta || !window.SVSaleOTLink || typeof window.SVSaleOTLink.inspect !== 'function') {
    return { status:'conflict', ot:null, hasExplicit:true, candidates:[], issues:['resolver-unavailable'] };
  }
  return window.SVSaleOTLink.inspect(venta, window.otData || [], {
    belongs:_svRegistroPerteneceVenta, owner:_svResolverVentaRegistro
  });
}

function ventaDetalleResolverOT(venta) {
  return ventaDetalleVinculoOT(venta).ot;
}
`+source.slice(end);
 source=replaceOnce(source,'  if (opciones.soloLectura) return ot;\n','');
 source=replaceOnce(source,`  var ot = opciones.otForzada || ventaDetalleResolverOT(venta);
  if (!ot) return null;`, `  var vinculo = ventaDetalleVinculoOT(venta);
  var ot = vinculo.ot;
  if (vinculo.status !== 'linked' || !ot || opciones.otForzada && opciones.otForzada !== ot) return null;
  if (opciones.soloLectura) return ot;`);
 source=replaceOnce(source,'  var otVinculada = ventaDetalleResolverOT(v);',`  var vinculoOTDetalle = ventaDetalleVinculoOT(v);
  var conflictoVinculoOTDetalle = vinculoOTDetalle.status === 'conflict' || vinculoOTDetalle.status === 'ambiguous' || vinculoOTDetalle.hasExplicit && vinculoOTDetalle.status !== 'linked';
  var otVinculada = vinculoOTDetalle.ot;`);
 source=replaceOnce(source,`  var puedeCrearOTDesdeVenta = typeof window.tienePermiso === 'function'
    ? window.tienePermiso('ot.crear')
    : false;`,`  var puedeCrearOTDesdeVenta = !conflictoVinculoOTDetalle && !vinculoOTDetalle.hasExplicit && typeof window.tienePermiso === 'function'
    ? window.tienePermiso('ot.crear')
    : false;`);
 source=replaceOnce(source,`  var otAsociadaValorHtml = otVinculada
    ? escapeHTML(String(otAsociada || '—'))
    : (puedeCrearOTDesdeVenta ? '<span style="color:var(--blue)"><i class="ti ti-plus" style="font-size:16px;margin-right:4px"></i>Crear OT</span>' : '—');`, `  var textoVinculoOTDetalle = conflictoVinculoOTDetalle
    ? (vinculoOTDetalle.candidates.length > 1 ? 'Hay ' + vinculoOTDetalle.candidates.length + ' OT para esta venta · Revisar vínculo' : 'Vínculo a revisar')
    : (otVinculada ? 'Abrir orden de trabajo' : (puedeCrearOTDesdeVenta ? 'Crear y asociar en un clic' : 'seguimiento técnico'));
  var otAsociadaValorHtml = otVinculada
    ? escapeHTML(String(otAsociada || '—'))
    : (conflictoVinculoOTDetalle ? 'Revisar vínculo' : (puedeCrearOTDesdeVenta ? '<span style="color:var(--blue)"><i class="ti ti-plus" style="font-size:16px;margin-right:4px"></i>Crear OT</span>' : '—'));`);
 source=replaceOnce(source,"(otVinculada ? 'Abrir orden de trabajo' : (puedeCrearOTDesdeVenta ? 'Crear y asociar en un clic' : 'seguimiento técnico')) + '</div></div>'", "escapeHTML(textoVinculoOTDetalle) + '</div></div>'");
 source=replaceOnce(source,`    updates['sisventas/ventas/' + venta.fbKey + '/otId'] = ot.fbKey || ot.id || '';
    updates['sisventas/ventas/' + venta.fbKey + '/otNumero'] = ot.id || ot.numero || '';
    updates['sisventas/ventas/' + venta.fbKey + '/otGenerada'] = true;`, `    // Una visita de reclamo no sustituye la OT principal de la venta.`);
 return source;
}
module.exports={apply};

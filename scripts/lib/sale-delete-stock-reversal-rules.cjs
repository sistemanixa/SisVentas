'use strict';
const {fence,userActor}=require('../../cotizador/labor-fence-policy');

function build(input){
 const result=structuredClone(input);
 const root=result?.rules;
 const inventory=root?.sisventas?.inventario_operativo?.$record;
 if(typeof inventory?.['.write']!=='string'||inventory['.write'].includes('svSaleDeleteReversalProduct'))throw Error('Regla de inventario sin revisar.');
 const proposed="newData.parent().parent().parent()";
 const admin="root.child('sv_permisos/admin')";
 const profile="root.child('sv_chat_roles').child(auth.uid)";
 const reset="root.child('sv_access_resets').child(auth.uid)";
 const sale="auth.token.svSaleDeleteReversalSale";
 const ot="auth.token.svSaleDeleteReversalOT";
 const grant=[
  fence(3,userActor),
  "auth.token.svFinancialAction === 'ventas.eliminar'",
  "auth.token.svFinancialActorRole === 'admin'",
  "auth.token.svSaleDeleteRelationsWriterVersion === 1",
  profile+".child('activo').val() === true",
  profile+".child('rol').val() === 'admin'",
  admin+".child('indiceRevision').val() === auth.token.svFinancialPermissionRevision",
  admin+".child('indiceVersion').val() === 2",
  admin+".child('indiceModulos/venta').val() === true",
  admin+".child('indiceModulos/ordentrabajo').val() === true",
  admin+".child('acciones/ventas/eliminar').val() !== false",
  admin+".child('acciones/ot/eliminar').val() !== false",
  "auth.token.svPasswordChangeRequired !== true",
  reset+".child('required').val() !== true",
  "(!"+reset+".child('version').exists() || auth.token.svAccessVersion === "+reset+".child('version').val())",
  "auth.token.svSaleDeleteReversalProduct === $record",
  "data.exists() && newData.exists()",
  "root.child('sisventas/ventas').child("+sale+").exists()",
  "root.child('sisventas/ordenes_trabajo').child("+ot+").child('ventaFbKey').val() === "+sale,
  "!"+proposed+".child('sisventas/ventas').child("+sale+").exists()",
  "!"+proposed+".child('sisventas/ordenes_trabajo').child("+ot+").exists()"
 ].join(' && ');
 inventory['.write']='(('+inventory['.write']+") && (auth == null || auth.token.svFinancialAction !== 'ventas.eliminar')) || ("+grant+')';
 return result;
}

module.exports={build};

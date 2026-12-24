'use strict';
// Generates a local candidate only. Never installs rules.
const fs=require('node:fs');
function candidate(source){
 const doc=JSON.parse(source),r=doc.rules;
 const stock=r.sisventas.inventario_operativo.$z,mirror=r.sisventas.compras_resumen.inventario_operativo.$z;
 const a=stock.ajustesConteo;
 if(a.$op||a['.write']||!r.sv_product_ean.$ean)throw Error('Revisar base');
 const auth=r.sv_product_ean.$ean['.read'].split('&&$ean.matches')[0];
 if(!auth.includes('acciones/stock/ajustar')||auth.includes('$ean'))throw Error('Permisos desconocidos');
 const product="root.child('sisventas/productos').child($z)",old="root.child('sisventas/inventario_operativo').child($z)";
 const after="newData.parent().parent()",summary=after+".parent().parent().child('compras_resumen/inventario_operativo').child($z)";
 const fields=['general','_svReadRevision','_svReadOperation'];
 const prev=old+".child('general')",value=after+".child('general')",rev=after+".child('_svReadRevision').val()",prior=old+".child('_svReadRevision')";
 const tests=[auth,"!root.child('sv_purchase_commercial_active').exists()","(!root.child('sv_labor_config/sdkAdmissionPaused').exists()||root.child('sv_labor_config/sdkAdmissionPaused').val()===false)","!root.child('sv_labor_guard').exists()","!root.child('sv_client_group_fence').exists()","root.child('sv_labor_config/officeStockVersion').val()===1","root.child('sv_operational_read_config/ready').val()===true","root.child('sv_operational_read_config/schema').val()===1",
 "!data.exists()","newData.exists()","$op.matches(/^[a-f0-9-]{36}$/)","$z.matches(/^[-a-zA-Z0-9_]+$/)",product+".exists()",product+".child('eliminado').val()!==true",product+".child('activo').val()!==false",product+".child('estado').val()!=='inactivo'",product+".child('esManoDeObra').val()!==true",
 after+".child('_svReadOperation').val()===$op",value+".isNumber()",value+".val()>=0",value+".val()<=1000000000",value+".val()!=="+prev+".val()","(!"+old+".exists()||"+prev+".isNumber())",
 "(("+prior+".isNumber()&&"+rev+"==="+prior+".val()+1)||(!"+prior+".exists()&&"+rev+"===1))",
 "newData.child('tipo').val()==='conteo_oficina'","newData.child('usuarioUid').val()===auth.uid","newData.child('command/uid').val()===auth.uid","newData.child('command/productKey').val()===$z","newData.child('command/quantity').val()==="+value+".val()","newData.child('cantidadContada').val()==="+value+".val()","newData.child('cantidadAnterior').val()==="+prev+".val()","newData.child('anteriorDesconocida').val()===(!"+prev+".exists())","newData.child('fecha').val()===now","newData.child('motivo').isString()","newData.child('motivo').val().length>0","newData.child('motivo').val().length<=240","newData.child('command/reason').val()===newData.child('motivo').val()",
 ...fields.map(f=>after+".child('"+f+"').val()==="+summary+".child('"+f+"').val()")];
 for(const f of ['codigo','cod','id']){
  const k=product+".child('"+f+"')";
  tests.push("(!"+k+".exists()||("+k+".isString()&&"+k+".val().matches(/^[-a-zA-Z0-9_]+$/)&&("+k+".val()===$z||!root.child('sisventas/inventario_operativo').child("+k+".val()).exists())))");
 }
 const unit=product+".child('unidad').val()";
 tests.push("("+value+".val()%1===0||"+['m','metro','metros','kg','kilogramo','kilogramos','l','litro','litros'].map(u=>unit+"==='"+u+"'").join('||')+")",
  "newData.child('usuario').val()===auth.uid","$z!=='_svCoverage'","$z!=='constructor'","$z!=='prototype'","$z!=='__proto__'","$z.length<=128",
  "(!"+product+".child('tipo').exists()||!"+product+".child('tipo').val().matches(/^(servicio|mano de obra)$/i))",
  "(!"+product+".child('categoria').exists()||!"+product+".child('categoria').val().matches(/.*(servicio|mano de obra|instalaci[oó]n|configuraci[oó]n).*/i))");
 const only=names=>({...Object.fromEntries(names.split(' ').map(k=>[k,{'.validate':'!newData.hasChildren()'}])),$extra:{'.validate':false}});
 // A legacy grant on the inventory parent may authorize a write before the leaf is checked.
 // Enforce the full contract again at validation for every new SDK receipt.
 a.$op={'.write':"auth!=null&&!data.exists()&&newData.exists()&&newData.child('usuarioUid').val()===auth.uid",'.validate':"data.exists()||(auth!=null&&auth.token.svLaborService===true&&auth.token.svOfficeStockVersion===1)||("+tests.join('&&')+")",...only('tipo usuario usuarioUid motivo fecha cantidadAnterior anteriorDesconocida cantidadContada'),command:only('uid productKey reason quantity')};
 for(const target of [stock,mirror])for(const f of fields){
  const leaf=target[f],post=target===stock?'newData.parent()':"newData.parent().parent().parent().parent().child('inventario_operativo').child($z)";
  const id=post+".child('_svReadOperation').val()";
  const proof="auth!=null&&newData.exists()&&"+post+".child('_svReadOperation').isString()&&!"+old+".child('ajustesConteo').child("+id+").exists()&&"+post+".child('ajustesConteo').child("+id+").child('usuarioUid').val()===auth.uid";
  leaf['.write']='('+leaf['.write']+')||('+proof+')';
 }
 // Normalize quotes only in literal child paths to fit the existing rules size limit.
 const result=JSON.stringify(doc,(_,v)=>typeof v==='string'?v.replaceAll('+"listas_materiales"+',"+'listas_materiales'+").replaceAll('.child("sisventas"+',".child('sisventas'+").replace(/\.child\("(sisventas|listas_materiales|ordenes|compras_resumen)"\)/g,".child('$1')"):v);
 if(Buffer.byteLength(result)>10485760)throw Error('Tamaño de reglas '+Buffer.byteLength(result));
 return result;
}
module.exports=candidate;
if(require.main===module)fs.writeFileSync(process.argv[3],candidate(fs.readFileSync(process.argv[2],'utf8')),{flag:'wx'});

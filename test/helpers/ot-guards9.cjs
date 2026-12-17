'use strict';
// Offline experiment only. No writes, network, deployment or SDK.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const pin='17becd456aabb53dbf6dd339644ffa055670ebff70fb9e9fde2f26433e7748a6';
const up=n=>'newData'+'.parent()'.repeat(n);
const fields=['productoKey','disponible','regularizado','entregado','saldo','sinRegistro'];
const value=(p,k)=>p+".child('"+k+"').val()";
const join=(parts,op='&&')=>'('+parts.join(op)+')';
const leaf={'.validate':true};
const closed=rule=>({'.validate':rule,...Object.fromEntries(fields.map(k=>[k,{...leaf}])),$d:{'.validate':false}});
function previous(){
 // Decimal keys only. No coercion of a string wildcard to an integer.
 const branch=(pairs,fallback)=>pairs.reduceRight((v,[cond,item])=>'('+cond+'?'+item+':'+v+')',fallback);
 return branch(Array.from({length:10},(_,i)=>[
  i?'$c.matches(/^'+i+'[0-9]$/)':'$c.matches(/^[0-9]$/)',
  branch(Array.from({length:10},(_,j)=>["$c==='"+(i*10+j)+"'","'"+(i*10+j-1)+"'"]),"'invalid'")
 ]),"'invalid'");
}
function transform(bytes){
 assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),pin);
 const doc=JSON.parse(bytes),sv=doc.rules.sisventas;
 const ot=sv.ordenes_trabajo.$a,mirror=sv.listados_resumen.ordenes_trabajo.$a;
 const group=ot.stockTransition.groups.$b,receipt=ot.remitosEntrega.$b;
 assert.equal(group.stock.$c['.validate'],false);assert.equal(receipt.$c['.validate'],false);
 const old='newData.child("stock").child("afterGeneral").val()===newData.child("stock").child("beforeGeneral").val()-newData.child("total").val()';
 const before=group['.validate'];
 assert.equal(before.split(old).length,2);
 const sku=value('newData','productKey'),op=value('newData','operationId');
 const adj=up(3)+".child('remitosEntrega/'+",slot=up(2);
 const missing=value('newData','stock/regularized'),total=value('newData','total'),available=value('newData','stock/beforeGeneral');
 const exists="newData.child('stock/regularized').exists()";
 const membership=join(Array.from({length:100},(_,i)=>adj+op+"+'/ajustesStock/"+i+"/productoKey').val()==="+sku),'||');
 const summary=up(6)+".child('sisventas/listados_resumen/ordenes_trabajo/'+$a)";
 const twin=summary+".child('stockTransition/groups/'+$b+'/stock/regularized')";
 const oldStock="root.child('sisventas/inventario_operativo/'+"+sku+")";
 const oldMirror="root.child('sisventas/compras_resumen/inventario_operativo/'+"+sku+")";
 const matchingOld=['general','stockFlowRevision','_svReadRevision'].flatMap(k=>[
  oldStock+".child('"+k+"').isNumber()",value(oldStock,k)+'==='+value(oldMirror,k)]);
 const revision=value(oldStock,'_svReadRevision');
 const deficit=join([...matchingOld,revision+'>=0',revision+'<=9007199254740990',revision+'%1===0',
  value(oldStock,'_svReadOperation')+'==='+value(oldMirror,'_svReadOperation'),
  ...['reservado','consumido','asignaciones','rendicionesOT'].flatMap(k=>[oldStock,oldMirror].map(p=>"!"+p+".child('"+k+"').exists()")),
  total+'>'+available,"newData.child('stock/regularized').isNumber()",
  missing+'==='+total+'-'+available,value('newData','stock/afterGeneral')+'===0',
  twin+'.val()==='+missing,membership]);
 group['.validate']=join([before.replace(old,'('+exists+'?'+deficit+':('+old+'))'),
  '(!'+exists+'||'+value(slot,'kind')+"==='delivery')"]);
 group.stock.regularized={'.validate':"newData.isNumber()&&newData.val()>0&&newData.val()<=4503599627370495&&newData.val()%1===0"};
 const cert=up(4)+".child('stockTransition')",product=value('newData','productoKey');
 const index=k=>cert+".child('productSlots').child("+k+").val()";
 const ix=index(product),g=cert+".child('groups').child("+ix+"+'')";
 const prior=up(1)+".child("+previous()+").child('productoKey').val()";
 const twinRow=up(7)+".child('sisventas/listados_resumen/ordenes_trabajo/'+$a+'/remitosEntrega/'+$b+'/ajustesStock/'+$c)";
 const row=join(["$c.matches(/^(0|[1-9][0-9]?)$/)",value(cert,'kind')+"==='delivery'",value(cert,'operationId')+'===$b',
  "newData.child('productoKey').isString()",product+'.matches(/^[A-Za-z0-9_-]{1,128}$/)',
  ix+'!==null',value(g,'productKey')+'==='+product,value(g,'index')+'==='+ix,
  "($c==='0'||("+up(1)+'.child('+previous()+").child('productoKey').isString()&&"+index(prior)+'<'+ix+'))',
  value(g,'stock/regularized')+'>0',value('newData','sinRegistro')+'===false',
  ...Object.entries({disponible:'stock/beforeGeneral',regularizado:'stock/regularized',entregado:'total',saldo:'stock/afterGeneral'})
    .map(([k,v])=>value('newData',k)+'==='+value(g,v)+'/'+value(g,'denominator')),
  ...fields.map(k=>value(twinRow,k)+'==='+value('newData',k))]);
 receipt.ajustesStock={'.validate':'newData.hasChildren()',$c:closed(row)};
 const source=up(8)+".child('sisventas/ordenes_trabajo/'+$a+'/remitosEntrega/'+$b+'/ajustesStock/'+$c)";
 mirror.remitosEntrega.$b.ajustesStock={'.validate':'newData.hasChildren()',$c:closed(join([source+'.exists()',...fields.map(k=>value(source,k)+'==='+value('newData',k))]))};
 assert(!mirror.stockTransition.groups);mirror.stockTransition.groups={$b:{stock:{regularized:{'.validate':
  "newData.isNumber()&&newData.val()==="+up(9)+".child('sisventas/ordenes_trabajo/'+$a+'/stockTransition/groups/'+$b+'/stock/regularized').val()"}}}};
 const encoded=JSON.stringify(doc);
 assert(Buffer.byteLength(encoded)<10485760);
 return doc;
}
module.exports=transform;
if(require.main===module)process.stdout.write(JSON.stringify(transform(require('node:fs').readFileSync(process.argv[2]))));

'use strict';
// Ensayo CommonJS exclusivo de test. Sin rutas, SDK, URL ni montaje automático.
const Controller=require('../../js/core/v4/admin-delete-controller');
const labels={agenda:'Agenda',clientes:'Clientes',cobros_adjuntos:'Adjuntos de cobros',
 cobros_cuenta_adjuntos:'Adjuntos de cuenta',cobros_grupos:'Grupos de cobro',
 credenciales:'Credenciales',domicilios:'Domicilios',ordenes_trabajo:'OT',pagos:'Pagos',
 presupuestos:'Presupuestos',ventas:'Ventas'};
function mount({mode,host,storage,container,entries,subscribe}={}){
 if(mode!=='v4-fictional'||!host?.transport||typeof subscribe!=='function'||!entries?.length)
  throw Error('Se requiere un anfitrión ficticio explícito.');
 const targets=entries.map(target=>Controller.input({target,reverseSales:[]}).target);
 const {databaseId,uid,current}=host.transport;
 const api=Controller.create({...host.transport,storage});
 const last='test.f8.receipt:'+JSON.stringify([databaseId,uid]);
 const doc=container.ownerDocument;
 let active=true,version=0,unsubscribe;
 function draw(text,buttons=[]){
  const epoch=++version,line=doc.createElement('p');
  line.textContent=text;
  line.setAttribute('role','status');
  container.replaceChildren(line,...buttons.map(([name,label,run])=>{
   const button=doc.createElement('button');
   button.type='button';button.textContent=label;button.dataset.action=name;
   button.onclick=async()=>{
    if(!active||epoch!==version)return;
    if(!current())return dispose();
    draw('Consultando…');
    try{await run();}
    catch{
     if(!active||!current())return dispose();
     try{if(api.pending())return pending();}
     catch{draw('Revisá el registro local antes de continuar.');return;}
     draw('No se pudo verificar la operación. Cerrá el ensayo y revisá el alcance.');
    }
   };
   return button;
  }));
 }
 function dispose(){
  if(!active)return;
  active=false;version++;api.dispose();container.replaceChildren();unsubscribe?.();
 }
 function valid(){if(active&&current())return true;dispose();return false;}
 function verify(t){return ['resolve','Consultar operación',async()=>finish(await api.resolve(t))];}
 function pending(){
  const t=api.pending();
  draw('Resultado pendiente. Consultá sin reenviar.',[verify(t)]);
 }
 function finish(result){
  if(!valid())return;
  const t=Controller.ticket(result);
  if(result.status==='unknown')return pending();
  if(result.status==='prepared')return draw('Preparada, sin confirmar.',[verify(t),
   ['cancel','Cancelar preparación',async()=>finish(await api.cancel(t))]]);
  const text={cancelled:'Cancelada',committed:'Confirmada con respaldo verificado',
   stale:'Cambió el alcance. Revisá de nuevo',restored:'Restaurada'}[result.status];
  try{storage.setItem(last,JSON.stringify(t));}
  catch{return draw(text+'. No se guardó la referencia local.',[verify(t)]);}
  draw(text+'.',[verify(t)]);
 }
 async function open(target,title){
  const request=api.request(target),review=await api.preview(request);
  if(!valid())return;
  const impact=Object.entries(review.counts).map(([k,v])=>labels[k]+' '+v).join(' · ');
  draw(title+' — '+impact+'. Sin reversión de entregas.',[
   ['cancel','Cancelar',async()=>finish(await api.cancel(review))],
   ['confirm','Confirmar eliminación en ensayo',async()=>finish(await api.confirm(review))]]);
 }
 if(!valid())return {dispose};
 unsubscribe=subscribe(valid);
 try{
  if(!valid())return {dispose};
  if(api.pending())pending();
  else{
   const previous=storage.getItem(last);
   const buttons=targets.map((target,i)=>{
    const title=target.scope==='venta'?'Venta '+target.saleKey:target.scope==='grupo'?
     'Grupo completo '+target.groupKey:'Domicilio '+target.clientKey+' del grupo '+target.groupKey;
    return ['preview-'+i,'Revisar '+title,()=>open(target,title)];
   });
   if(previous)buttons.unshift(verify(Controller.ticket(JSON.parse(previous))));
   draw('Ensayo local. Elegí un alcance.',buttons);
  }
 }catch{draw('Revisá el registro local antes de continuar.');}
 return {dispose};
}
module.exports={mount};

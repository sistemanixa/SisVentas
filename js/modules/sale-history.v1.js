// Historial comercial. El servidor guarda cada diferencia dentro de la misma venta.
(function(root){
  'use strict';
  const rows=v=>root.ordenarItemsComerciales(v.items);
  const general=v=>Number(v.descuentoGeneral??v.descuentoPct??0);
  function line(i){
    if(!i)return null;
    return {cod:String(i.cod||i.codigo||i.sku||''),desc:String(i.desc||i.descripcion||''),
      pid:String(i.pid||i.productoFbKey||i.productoKey||i.fbKeyProducto||''),
      descripcionPersonalizada:String(i.descripcionPersonalizada||''),qty:Number(i.qty??i.cantidad??1),
      punit:Number(i.punit??i.precio??i.precioUnitario??0),disc:Number(i.disc??i.descuento??0)};
  }
  function state(v){
    return {id:String(v.id||''),cycle:String(v.conversionId||''),total:Number(v.total),general:general(v),iva:v.conIva!==false,items:rows(v).map(line)};
  }
  // Sólo detecta discontinuidades de la secuencia. La escritura valida el original completo.
  function stamp(s){
    const text=JSON.stringify(s);
    let n=2166136261;
    for(let j=0;j<text.length;j++)n=Math.imul(n^text.charCodeAt(j),16777619);
    return (n>>>0).toString(36);
  }
  function diff(old,next){
    const a=state(old),b=state(next),changes=[];
    for(let i=0;i<Math.max(a.items.length,b.items.length);i++){
      const from=a.items[i],to=b.items[i];
      if(!from||!to||from.pid!==to.pid||from.cod!==to.cod){
        changes.push({i,...(from?{remove:from}:{}),...(to?{add:to}:{})});continue;
      }
      const before={},after={};
      for(const key of Object.keys(from))if(from[key]!==to[key]){
        before[key]=from[key];after[key]=to[key];
      }
      if(Object.keys(before).length)changes.push({i,cod:from.cod,label:from.desc,before,after});
    }
    if(!changes.length&&a.general===b.general&&a.iva===b.iva&&a.total===b.total)return null;
    return {v:1,start:stamp(a),end:stamp(b),from:a.total,to:b.total,disc:a.general,newDisc:b.general,
      iva:a.iva,newIva:b.iva,changes,blocked:[...rows(old),...rows(next)].some(i=>i.creditoHistorico||i.creditoOrigen)};
  }
  function revision(v,patch){
    if(patch.v!==1||patch.blocked||stamp(state(v))!==patch.end)return null;
    const items=rows(v).slice();
    for(const change of Object.values(patch.changes||{})){
      const i=change.i;
      if(!Number.isInteger(i)||i<0||i>items.length)return null;
      if(change.before){
        const row={...items[i]};
        for(const k of ['qty','punit','disc','desc','descripcionPersonalizada'])if(Object.hasOwn(change.before,k))row[k]=change.before[k];
        items[i]=row;
      }else if(change.remove){
        const row=line(change.remove);
        items[i]={...row,productoFbKey:row.pid};
      }else items[i]=null;
    }
    const prior={...v,total:patch.from,conIva:patch.iva,descuentoGeneral:patch.disc,
      items:items.filter(Boolean).map((item,i)=>({...item,orden:i+1,sub:Math.round(Number(item.qty??item.cantidad??1)*Number(item.punit??item.precio??item.precioUnitario)*(100-Number(item.disc??item.descuento??0)))/100}))};
    return stamp(state(prior))===patch.start?prior:null;
  }
  const entries=v=>Object.values(v.audit||{}).filter(e=>e?.saleDelta).reverse();
  function allowed(v){
    return !v.factura&&!Object.keys(v.facturas||{}).length&&!v.sinCargo&&!root._impersonacionOriginal&&root.puedeEditarVentaPermiso(v);
  }
  function restore(v,request){
    if(!request)return v;
    if(!request.valid()||!allowed(v)||v.fbKey!==request.key||JSON.stringify(state(v))!==request.source||
      JSON.stringify(entries(v))!==request.chain)return null;
    let previous=v;
    for(const e of entries(v)){
      previous=revision(previous,e.saleDelta);
      if(!previous)return null;
      if(e.fecha===request.date&&e.saleDelta.start===request.start)return previous;
    }
    return null;
  }
  const money=x=>Number(x).toLocaleString('es-AR',{style:'currency',currency:'ARS'});
  const esc=x=>root.escapeHTML(String(x??''));
  const item=i=>esc((i.cod||'')+' '+(i.descripcionPersonalizada||i.desc||''))+' · '+esc(i.qty)+' × '+money(i.punit)+' · '+esc(i.disc)+'% dto.';
  function describe(c){
    if(!c.before)return (c.remove?'Quitado · '+item(c.remove):'')+(c.remove&&c.add?'<br>':'')+(c.add?'Agregado · '+item(c.add):'');
    const labels={qty:'Cantidad',punit:'Precio',disc:'Descuento',desc:'Descripción',descripcionPersonalizada:'Nombre'};
    const fields=Object.keys(labels).filter(k=>Object.hasOwn(c.before,k)).map(k=>{
      const format=x=>k==='punit'?money(x):esc(x)+(k==='disc'?'%':'');
      return labels[k]+' '+format(c.before[k])+' → '+format(c.after[k]);
    });
    return esc(c.cod)+' '+esc(c.label)+'<br>'+fields.join(' · ');
  }
  function html(v){
    const list=entries(v);
    return '<details class="card" id="sv-sale-history"><summary style="cursor:pointer;font-weight:600">Historial de cambios ('+list.length+')</summary>'+
      (list.length?'<div data-sv-history-body></div>':'<p>Sin versiones de importes guardadas. Las ediciones anteriores a esta función solo figuran en Auditoría.</p>')+'</details>';
  }
  function bind(v,container,cycle){
    const panel=container.querySelector?.('#sv-sale-history');
    if(!panel)return;
    const valid=root.svCapturarContextoOperacion();
    panel.ontoggle=()=>{
      if(!panel.open||!valid()||v!==root._ventaDetalleActual)return;
      const body=panel.querySelector('[data-sv-history-body]');
      if(!body||body.childElementCount)return;
      let prior=v;
      const list=entries(v);
      list.forEach((e,index)=>{
        const d=e.saleDelta,box=document.createElement('details');
        box.style.cssText='margin-top:12px;overflow-wrap:anywhere;font-size:13px;line-height:1.65';
        box.open=index===0;
        prior=prior&&revision(prior,d);
        box.innerHTML='<summary style="cursor:pointer">'+esc(new Date(e.fecha).toLocaleString('es-AR'))+' · '+esc(e.usuario)+' · '+money(d.from)+' → '+money(d.to)+'</summary>'+
          Object.values(d.changes||{}).map(c=>'<p>'+describe(c)+'</p>').join('')+
          (d.disc!==d.newDisc?'<p>Descuento general '+esc(d.disc)+'% → '+esc(d.newDisc)+'%</p>':'')+
          (d.iva!==d.newIva?'<p>'+(d.iva?'Con IVA → Sin IVA':'Sin IVA → Con IVA')+'</p>':'');
        if(prior&&allowed(v)){
          const button=document.createElement('button');
          button.type='button';button.className='btn btn-sm';
          button.textContent='Restaurar en el editor · '+money(d.from);
          button.onclick=()=>{
            if(!valid()||!button.isConnected||v!==root._ventaDetalleActual||!allowed(v))return root.notify('Volvé a abrir la venta.');
            root.abrirEditorVenta(v.fbKey,button,cycle,{key:v.fbKey,source:JSON.stringify(state(v)),chain:JSON.stringify(list),date:e.fecha,start:d.start,valid});
          };
          box.appendChild(button);
        }else box.insertAdjacentHTML('beforeend','<p>Solo consulta. La venta cambió o no admite restauración.</p>');
        body.appendChild(box);
      });
    };
  }
  root.SVSaleHistory={diff,restore,html,bind};
})(typeof window==='object'?window:globalThis);

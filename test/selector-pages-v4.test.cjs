'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
const {createProductPicker}=require('../js/core/product-picker');
function fixture(advanced,n){
  const list={id:advanced?'ba-resultados':'prod-drop-list',scrollTop:95,
    set innerHTML(html){if(this.more)this.more.remove();this.html=html;},
    appendChild(b){this.more=b;b.parentNode=this;},
    insertAdjacentHTML(where,html){this.html+=html;}};
  const fields={[list.id]:list,'ba-campo':{value:'proveedor'},'ba-texto':{value:'fabrica sur'},'ba-contador':{}};
  const c={document:{getElementById:id=>fields[id],createElement:()=>({
    remove(){this.parentNode.more=null;this.parentNode=null;},
    insertAdjacentHTML(where,html){assert.equal(where,'beforebegin');this.parentNode.html+=html;}
  })},currentRole:'admin',currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},
  prodData:Array.from({length:n+1},(_,i)=>({fbKey:'k'+i,codigo:'c'+i,nombre:'item'+i,proveedores:[{nombre:i<n?'Fábrica Sur':'Otro'}],precio:i+100})),
  _prodBusquedaListaCache:null,stockOperativoProducto:()=>({general:2}),precioVentaCanonicoProducto:p=>({precioARS:p.precio}),estadoVigenciaPrecioProducto:()=>({vigente:true}),escapeHTML:String,imagenProductoItemHTML:()=>''};
  c.window=c;
  load(c,['svCapturarContextoOperacion','_svMasProductosLocales','_renderDropGlobal','renderBusqAvanz','productoEstaActivo','_prodNormalizarBusqueda','_prodCoincideBusqueda','_prodTextosBusquedaNormalizados','_prodTextosBusqueda','_svRenderClassicResults','_svLoadMoreClassic']);
  return {list,c,fields,render:()=>advanced?c.renderBusqAvanz():c._renderDropGlobal(fields['ba-texto'].value)};
}
for(const limit of [80,120]){
  test('Selector '+limit+' conserva filtro de proveedor, identificadores, precio y posición',()=>{
    for(const n of [limit,limit+1,245]){
      const {list,render}=fixture(limit===120,n);
      render();
      for(let i=limit;;i+=limit){
        const keys=Array.from(list.html.matchAll(/(?:data-pid="|seleccionarProdAvanz\(')k(\d+)/g),m=>Number(m[1]));
        assert.deepEqual(keys,Array.from({length:Math.min(i,n)},(_,j)=>j));
        assert.equal(list.scrollTop,95);
        if(i>=n)break;
        list.more.onclick();
      }
      assert.ok(!list.more);
      assert.ok(list.html.includes(limit===80?'data-precio="'+(99+n)+'"':','+(99+n)+",'ARS'"));
    }
  });
  test('Selector '+limit+' descarta página anterior tras filtro, base o revisión',()=>{
    for(const change of ['filter','base','role']){
      const {c,list,fields,render}=fixture(limit===120,245);
      render();const button=list.more;
      if(change==='filter'){fields['ba-texto'].value='Otro';render();}
      if(change==='base')c.fbDB={};
      if(change==='role')c.PERMISOS_ROLES.admin.indiceRevision++;
      const before=list.html;button.onclick();assert.equal(list.html,before);
    }
  });
}
test('Compra manual remota con proveedor y filtro vacío conserva cursor, bloquea doble clic y cambio de proveedor',async()=>{
  const {c,list,fields}=fixture(true,0);
  fields['ba-texto'].value='';
  let providerKey='sur';
  const calls=[];
  const picker=createProductPicker({quotePolicyByConsumer:{'compra-manual':{quotePolicy:'none'}},source:{
    async search({cursor,context,filters,limit}){
      assert.equal(context.options.providerKey,'sur');assert.equal(filters.field,'proveedor');assert.equal(limit,25);
      calls.push(cursor);
      const offset=Number(cursor);
      return {items:Array.from({length:Math.min(25,132-offset)},(_,i)=>({productKey:'p'+(offset+i),code:'P',name:'Producto '+(offset+i),unit:'Unidad'})),nextCursor:offset+25<132?String(offset+25):null};
    },verify(){assert.fail('No se eligió producto');}
  }});
  const session=picker.openProductPicker({consumer:'compra-manual',captureContext:()=>({allowed:true,epoch:1}),getContext:()=>({documentId:'doc',providerKey}),onAdd:()=>assert.fail()});
  c._svClassicResultHTML=row=>row.productKey+' ';
  const ctx=c._svManualClassicContext={session,consumer:'compra-manual',sequence:0};
  await c.renderBusqAvanz();
  for(let i=0;i<5;i++)await Promise.all([c._svLoadMoreClassic(),c._svLoadMoreClassic()]);
  assert.deepEqual(calls,[null,'25','50','75','100','125']);
  assert.equal(ctx.results.length,132);assert.equal(ctx.hasMore,false);
  assert.match(list.html,/p131 /);assert.equal(fields['ba-contador'].textContent,'132 productos');
  await c.renderBusqAvanz();providerKey='otro';await c._svLoadMoreClassic();
  assert.equal(calls.length,7);assert.equal(ctx.results.length,25);
});
test('Página sin coincidencias con cursor permite continuar sin declarar agotado el proveedor',async()=>{
  const {c,list,fields}=fixture(true,0);
  fields['ba-texto'].value='';
  const session={search:async()=>({status:'results',items:[],hasMore:true}),
    loadMore:async()=>({status:'results',items:[{productKey:'unico'}],hasMore:false})};
  c._svManualClassicContext={session,consumer:'compra-manual',sequence:0};
  c._svClassicResultHTML=row=>row.productKey;
  await c.renderBusqAvanz();
  assert.doesNotMatch(list.html,/Sin resultados/);
  assert.match(list.html,/Ver más/);
  await c._svLoadMoreClassic();
  assert.equal(list.html,'unico');
});
for(const advanced of [false,true]){
  function choose(duplicate,reload=false){
    const {c,list,fields,render}=fixture(advanced,135);
    const site=advanced?'pp-domicilio-seleccion':'det-dir';
    fields[site]={value:'Calle 2',textContent:'Central · Calle 2'};
    const price={value:'',dataset:{}},messages=[];
    const tr={dataset:{},closest:id=>id===(advanced?'#pp-body':'#det-body'),querySelector:id=>id==='.price'?price:null};
    Object.assign(c,{_prodDropTR:tr,_busqAvanzTR:tr,_svProductContinuationEpoch:0,
      tienePermiso:()=>true,notify:s=>messages.push(s),advertirStockProveedorFavorito(){},
      _pptoItemConCostoCatalogo:s=>s,_pptoAsegurarFilaVacia(){},cerrarBusquedaAvanzada(){}});
    load(c,['_selProdGlobal','seleccionarProdAvanz']);
    for(const p of c.prodData){p.id='repetido';p.codigo='MISMO';p.marca='Marca';p.categoria='Cat';}
    if(duplicate)c.prodData[134].fbKey='k0';
    fields['ba-cat']={value:'CAT'};fields['ba-marca']={value:'MARCA'};
    render();list.more.onclick();
    if(reload)c.prodData=c.prodData.slice();
    const vm=require('node:vm');
    const callbacks=[];
    c.setTimeout=cb=>callbacks.push(cb);
    if(advanced)vm.runInContext(Array.from(list.html.matchAll(/onclick="(seleccionarProdAvanz[^"]+)"/g)).at(-1)[1],c);
    else c._selProdGlobal({dataset:Object.fromEntries(Array.from(list.html.split('class="prod-drop-item"').at(-1).matchAll(/data-(\w+)="([^"]*)"/g),m=>[m[1],m[2]]))});
    assert.deepEqual(fields[site],{value:'Calle 2',textContent:'Central · Calle 2'});
    assert.equal(fields['ba-texto'].value,'fabrica sur');assert.equal(fields['ba-cat'].value,'CAT');assert.equal(fields['ba-marca'].value,'MARCA');
    return {tr,price,messages,callbacks};
  }
  test('Clave distinta con código e id repetidos conserva precio y sede '+advanced,()=>{
    const {tr,price}=choose(false);
    assert.equal(tr.dataset.productoFbKey,'k134');assert.equal(price.value,234);
  });
  test('Recarga entre página y selección retira callback '+advanced,()=>{
    const {tr,price,messages,callbacks}=choose(false,true);
    assert.deepEqual(tr.dataset,{});assert.equal(price.value,'');assert.equal(messages.length,1);assert.equal(callbacks.length,0);
  });
  test('Clave ambigua no mezcla descripción y precio '+advanced,()=>{
    const {tr,price,messages,callbacks}=choose(true);
    assert.equal(price.value,'');assert.deepEqual(tr.dataset,{});assert.equal(messages.length,1);assert.equal(callbacks.length,0);
  });
}

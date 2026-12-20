'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=process.env.SV_PICKER_CONTRACT_ROOT||path.resolve(__dirname,'..'),source=fs.readFileSync(process.env.SV_CLASSIC_APP||path.join(root,'js',require(path.join(root,'test/helpers/active-app')).readActiveApp().filename),'utf8');
function extract(text,name){const start=text.search(new RegExp('^function '+name+'\\(','m')),ends=/^\}/gm;assert(start>=0);ends.lastIndex=start;for(let match;(match=ends.exec(text));){const value=text.slice(start,match.index+1);try{new vm.Script(value);return value;}catch(_){}}throw Error(name);}
function fixture(products,consumer='compra-exterior',inventory={P:{general:7,enCompra:2,stockFlowRevision:1}},loaded=true){const read=require('./helpers/inventory-application-fixture.cjs').create({inventory,loaded});const context={window:read.root,_svManualClassicContext:{consumer},_svClassicProducts:()=>products,escapeHTML:value=>String(value).replace(/[<>&"]/g,character=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[character])),imagenProductoItemHTML:item=>'<img src="'+item.imagenUrl+'">',precioVentaCanonicoProducto(){throw Error('Public price must not be used as supplier cost');},estadoVigenciaPrecioProducto:()=>({vigente:true,texto:'Actualizado'})};vm.createContext(context);vm.runInContext(extract(source,'stockOperativoProducto')+'\n'+extract(source,'_svClassicResultHTML'),context);return context._svClassicResultHTML;}
const row={productKey:'P',code:'P-1',name:'Producto · Proveedor autorizado · Exterior',offerKey:'offer_A',indicativeQuote:{amount:129,currency:'USD',basis:'unit-cost'}};
test('authorized productKey DTO supplies photo description date badge and actual stock without public-price substitution',()=>{const render=fixture([{productKey:'P',image:'data:image/svg+xml;base64,PHN2Zy8+',detail:'Detalle autorizado <seguro>',stock:999999,precioActualizadoEn:'2026-12-10',ventaARS:999}]),html=render(row,0,true);assert.match(html,/data:image\/svg\+xml/);assert.match(html,/Detalle autorizado &lt;seguro&gt;/);assert.match(html,/Precio vigente/);assert.match(html,/7 sobrante real/);assert.match(html,/USD 129/);assert.match(html,/Costo de la oferta/);assert(!html.includes('999'));});
test('different offers remain identifiable with authoritative supplier name and visible offer ordinal',()=>{const render=fixture([]),first=render(row,0,false),second=render({...row,offerKey:'offer_B',name:'Producto · Otro proveedor · Exterior'},1,false);assert.match(first,/Proveedor autorizado/);assert.match(first,/Oferta 1/);assert.match(second,/Otro proveedor/);assert.match(second,/Oferta 2/);assert.match(first,/data-classic-result="0"/);assert.match(second,/data-classic-result="1"/);});
test('absent metadata never fabricates date stock or price and identity-only hides monetary fields',()=>{const render=fixture([]),html=render({...row,indicativeQuote:null},0,false);assert.match(html,/Precio a verificar/);assert.match(html,/Stock a verificar/);assert(!html.includes('Precio vigente'));const identity=fixture([],'stock-oficina')({...row,offerKey:undefined,indicativeQuote:null},0,false);assert(!identity.includes('Precio a verificar'));assert(!identity.includes('USD'));});
const activeName=path.basename(process.env.SV_CLASSIC_APP||require(path.join(root,'test/helpers/active-app')).readActiveApp().filename);
// En V4, reconstruir desde la referencia las únicas diferencias del paginador.
// El cuerpo de fila (precio, stock y proveedor) siempre se compara completo.
function paginaV4(name,base){
 if(name==='abrirSelectorProductoManual')return base;
 const fast=name==='_renderDropGlobal';
 assert.ok(fast||name==='renderBusqAvanz');
 const list=fast?'listEl':'lista',rows=fast?'items':'productos',limit=fast?80:120;
 function once(from,to){
  assert.equal(base.split(from).length,2,'referencia única de '+name+' '+from);
  base=base.replace(from,()=>to);
 }
 if(fast)once('  }).slice(0, 80);','  });');
 const start=fast?'  listEl.innerHTML = items.length ? items.map(function(p) {':'  lista.innerHTML = productos.slice(0, 120).map(function(p) {';
 once(start,[
  '  var mostrados = new WeakMap();',
  '  mostrados.set(prodData, true);',
  '  '+list+'._svSeleccionCatalogo = { mostrados:mostrados, vigente:svCapturarContextoOperacion(), base:window.fbDB };',
  '  function fila(p) {',
  "    mostrados.set(p, String(p.codWeb || p.urlProveedor || ''));"
 ].join('\n'));
 const empty=" : '<div style=\"padding:14px;font-size:12px;color:var(--text3);text-align:center\">Sin resultados</div>'";
 const tail=fast?empty:" + (productos.length > 120 ? '<div style=\"padding:10px;text-align:center;font-size:11px;color:var(--text3)\">Mostrando los primeros 120 resultados — usá los filtros para acotar</div>' : '')";
 once("  }).join('')"+tail+";",[
  '  }',
  '  '+list+'.innerHTML = '+(fast?'items.length ? ':'')+rows+'.slice(0, '+limit+").map(fila).join('')"+(fast?empty:'')+';',
  '  if('+rows+'.length>'+limit+')_svMasProductosLocales('+list+','+rows+','+limit+',fila);'
 ].join('\n'));
 return base;
}
test('Manual Sale and Budget selector matches the approved renderer for its version',()=>{const actual=fs.readFileSync(path.join(root,'js/app.v3.24.2.js'),'utf8'),changes={_renderDropGlobal:["(disp > 0 ? disp+' sobrante' : 'a comprar')","(disp===null?'Disponible por consultar':disp > 0 ? disp+' disponible' : 'a comprar')"],renderBusqAvanz:["(disp > 0 ? disp + ' sobrante real' : 'Compra a demanda')","(disp===null?'Disponible por consultar':disp > 0 ? disp + ' disponible' : 'Compra a demanda')"]};for(const name of ['_renderDropGlobal','renderBusqAvanz','abrirSelectorProductoManual']){let expected=extract(actual,name);if(changes[name]){const[from,to]=changes[name];assert.equal(expected.split(from).length-1,1,'unique historical stock label '+name);expected=expected.replace(from,to);}expected=expected.replace(/\r\n/g,'\n');if(/^app\.v4\./.test(activeName))expected=paginaV4(name,expected);assert.equal(extract(source,name).replace(/\r\n/g,'\n'),expected);}});

test('canonical general overrides cached product stock and unknown inventory never becomes zero',()=>{const products=[{productKey:'P',stock:999999}],known=fixture(products,'compra-exterior',{P:{general:0.3,enCompra:5,stockFlowRevision:1}})(row,0,true);assert.match(known,/0.3 sobrante real/);assert(!known.includes('999999'));for(const [inventory,loaded]of [[{},true],[{P:{general:7}},false],[{P:{general:null}},true]]){const html=fixture(products,'compra-exterior',inventory,loaded)(row,0,true);assert.match(html,/Stock a verificar/);assert(!html.includes('Compra a demanda'));}const zero=fixture(products,'compra-exterior',{P:{general:0,stockFlowRevision:1}},true)(row,0,true);assert.match(zero,/Compra a demanda/);});

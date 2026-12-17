const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const src=require('./helpers/active-app').readActiveApp().source;
function fixture(){
 const rows=[{id:'B',fbKey:'A',nombre:'Ana María Pérez',dir:'Norte 10'},{id:'22',fbKey:'B',nombre:'Ana María Pérez',apellidos:'Pérez',direccion:'Sur 20'},{id:'3',fbKey:'C',nombre:'José Luis',apellido:'Del Río',dir:'Este 3'},{id:'4',fbKey:'D',nombre:'Ana María Pérez',activo:false,dir:'Inactiva'}];
 const el={},get=id=>el[id]??=( {value:'',dataset:{},style:{}} );
 const w={ventasList:null,clientesData:rows,clientesUnificadosIndice:{B:{clienteKey:'grupo'}},otData:[{fbKey:'ot'}],otActualId:'ot',otResolverOrigen:()=> 'manual',_clienteCategoriaSede:()=> 'Local',clienteTelefono:()=>'',document:{getElementById:get},_get:get,escapeHTML:String,notify(){},actualizarAccesoVentasClientePpto(){},_ocultarDropGlobal(){},_mostrarDropGlobal(i,s){w.html=s},writes:0,fbGuardarOT(){w.writes++;return Promise.resolve()},otHuellaDetalle:()=>''};
 w.window=w;vm.createContext(w);
 for(const name of ['_otResolverDireccionCliente','_svTxtClave','_svTxtNombre','_svClienteClaves','_svVariantesClaveCliente','_svResolverClienteRegistro','clienteVinculoOperacion','mostrarDomicilioOperacionSeleccionado','filterCli','_gSelCliById','selCli','filterDrop','_gFilterDropSel','pptoClienteEscribiendo','clienteSeleccionadoPpto','_otClientePorClave','otClienteManualEscribiendo','otClienteManualConfirmar','otSeleccionarClienteManual','_otAplicarClienteVinculado','svNombreClienteRapido','svBuscarClientesRapidos','svClienteRapidoUnico']){
  const i=src.indexOf('function '+name+'(');if(i>=0)vm.runInContext(src.slice(i,src.indexOf('\n}',i)+2),w);
 }
 return {w,get,rows};
}
for(const id of ['cli-inp','pp-cli','eq-f-cliente','ot-det-cliente'])test(id+' busca en ambos órdenes y selecciona una sede por clave',()=>{
 const {w,get}=fixture(),input=get(id);
 function search(q){input.value=q;w.html='';if(id==='cli-inp')w.filterCli(q);else w.filterDrop(id);}
 for(const q of ['Ana Maria Perez','Perez Ana Maria']){
  search(q);assert.match(w.html,/Norte 10/);assert.match(w.html,/Sur 20/);assert.doesNotMatch(w.html,/Inactiva|Pérez Pérez/);
 }
 search('Del Rio Jose Luis');assert.match(w.html,/Este 3/);
 search('Pérez Ana');const tag=w.html.match(/onmousedown="([^"]+)"/g)[1];
 vm.runInContext(tag.split('"')[1],Object.assign(w,{event:{preventDefault(){}}}));
 assert.equal(input.value,'Ana María Pérez');
 if(id==='cli-inp'){assert.equal(get('cli-fbkey').value,'B');assert.equal(get('cli-dir-hidden').value,'Sur 20');}
 else assert.equal(input.dataset.clienteKey,'B');
 if(id==='pp-cli')assert.equal(w.clienteSeleccionadoPpto().fbKey,'B');
 if(id==='eq-f-cliente')assert.equal(get('eq-f-dir').value,'Sur 20');
 if(id==='ot-det-cliente'){assert.equal(w.otData[0].clientePrincipalKey,'grupo');assert.equal(w.otData[0].dir,'Sur 20');w.otClienteManualConfirmar(input);assert.equal(w.writes,1);}
});
test('homónimos sin selección explícita y claves vencidas no asignan cliente',()=>{
 const {w,get,rows}=fixture();get('pp-cli').value=rows[0].nombre;assert.equal(w.clienteSeleccionadoPpto(),null);
 get('ot-det-cliente').value=rows[0].nombre;w.otClienteManualConfirmar(get('ot-det-cliente'));assert.equal(w.writes,0);
 rows.pop();rows.pop();rows.pop();w._gFilterDropSel('pp-cli',rows[0].nombre,'B');assert.equal(get('pp-cli-id').value,'');
 w._gSelCliById('B');assert.equal(get('cli-fbkey').value,'');
});
test('equipo quita dirección automática al cambiar nombre y conserva corrección manual',()=>{
 const {w,get}=fixture();const input=get('eq-f-cliente');
 for(const manual of [false,true]){
  w._gFilterDropSel('eq-f-cliente','Ana María Pérez','B');if(manual)get('eq-f-dir').value='Manual';
  input.value='Otra';w.filterDrop(input.id||'eq-f-cliente');assert.equal(input.dataset.clienteKey,'');assert.equal(get('eq-f-dir').value,manual?'Manual':'');
 }
});
test('OT al reabrir prefiere clave exacta, respeta domicilio elegido y conserva el histórico sin vínculo',()=>{
 const {w,rows}=fixture(),ot={clienteFbKey:'B',cliente:'Ana María Pérez',dir:'Instalación'};
 assert.equal(w._otClientePorClave('B'),rows[1]);assert.equal(w._otResolverDireccionCliente(ot),'Sur 20');
 assert.equal(w._otResolverDireccionCliente({...ot,direccionPersonalizada:true}),'Instalación');
 rows.splice(1,1);assert.equal(w._otResolverDireccionCliente(ot),'Instalación');
});
test('dos registros con la misma clave impiden elegir por orden de aparición',()=>{
 const {w,get,rows}=fixture();rows.push({...rows[1],direccion:'Tercera'});
 for(const id of ['pp-cli','ot-det-cliente','eq-f-cliente']){
  w._gFilterDropSel(id,rows[1].nombre,'B');assert.equal(get(id).dataset.clienteKey,'');
 }
 w._gSelCliById('B');assert.equal(get('cli-fbkey').value,'');assert.equal(w.writes,0);
});
test('reabrir equipo o crear otro limpia el vínculo en memoria y conserva la dirección del registro',()=>{
 const {w,get}=fixture();
 Object.assign(w,{equiposData:[{fbKey:'e',cliente:'Otro',dir:'Anterior'}],empData:{},svPostventaFormulario(){},renderFotosEquipo(){},renderHistorialEquipo(){},actualizarRecuperacionAltaEquipo(){},svFechaLocalISO(){return '2026-12-17'}});
 require('./helpers/app-functions.cjs').load(w,['abrirNuevoEquipo','abrirFichaEquipo']);
 for(const next of ['abrirFichaEquipo','abrirNuevoEquipo']){
  w._gFilterDropSel('eq-f-cliente','Ana María Pérez','B');
  w[next]('e');assert.equal(get('eq-f-cliente').dataset.clienteKey,undefined);
  assert.equal(get('eq-f-dir').value,next==='abrirFichaEquipo'?'Anterior':'');
 }
});

test('dos elecciones del mismo resultado OT y blur no duplican la escritura en curso',async()=>{
 const {w,get}=fixture(),i=get('ot-det-cliente');
 let finish;w.fbGuardarOT=()=>{w.writes++;return new Promise(r=>{finish=r;});};
 w._gFilterDropSel('ot-det-cliente','Ana María Pérez','B');
 w._gFilterDropSel('ot-det-cliente','Ana María Pérez','B');w.otClienteManualConfirmar(i);
 assert.equal(w.writes,1);finish();await Promise.resolve();
});
test('la acción generada para un apellido con apóstrofo conserva la clave tras decodificar HTML',()=>{
 const {w,get,rows}=fixture();
 require('./helpers/app-functions.cjs').load(w,['svTextoLegible','escapeHTML']);
 rows[1].nombre="Ana D'Angelo";rows[1].apellidos='';
 const i=get('pp-cli');i.value='Angelo';w.filterDrop('pp-cli');
 const attr=w.html.match(/onmousedown="([^"]+)"/)[1];
 const action=attr.replaceAll('&#39;',"'").replaceAll('&quot;','"').replaceAll('&amp;','&');
 vm.runInContext(action,Object.assign(w,{event:{preventDefault(){}}}));
 assert.equal(i.dataset.clienteKey,'B');assert.equal(i.value,"Ana D'Angelo");
});

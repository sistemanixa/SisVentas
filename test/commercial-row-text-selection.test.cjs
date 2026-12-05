
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { functionSource } = require('./helpers/app-functions.cjs');

const functions = ['svGuardarSeleccionInicialFila','svFilaTieneTextoSeleccionado','renderVentasTabla','verVenta','renderPptoTabla','initPptoTablaEventos'];
const renderers = functions.map(name=>functionSource(name)).join('\n');
const html = '<style>td{padding:10px}td:first-child{min-width:220px}td:nth-child(3){min-width:220px}</style>' +
  '<table id="ventas-tbl"><tbody id="ventas-tbody"></tbody></table><table><tbody id="ppto-tbody-main"></tbody></table>';
const seed = [
  'window.opened=[]; window.actions=[]; var _svSeleccionInicialFila = new WeakMap();',
  "const sale={id:'V-FICTICIA',cliente:'Cliente ficticio para seleccionar',observaciones:'Observación para copiar'};",
  "const pptoData=[{id:'PP-FICTICIO',fbKey:'ppto-key',cliente:sale.cliente,estado:'borrador'}]; const PPTO_ESTADOS={};",
  "const escapeHTML=String,jsStringAttr=String,_mostrarFecha=()=>'',estadoPagoEfectivoVenta=()=>'',ventaEstadoInstBadge=()=>'',ventaEstadoBadgeConSaldo=()=>'',ventaCreadorBadge=()=>'',ventaTieneNotaCreditoActiva=()=>false;",
  "const nombreClienteVigente=record=>record.cliente,pptoEstadoVisible=p=>p.estado,pptoV3Invocar=()=>null,pptoNumeroGuardado=()=>0,pptoStateBadge=()=>'';",
  "window.SVCommercialOwnership={author:()=>''};const _pptoEliminacionEnCurso=()=>false,buscarPptoPorRef=()=>pptoData[0],prepararAccionesGrilla=()=>{};",
  "const verPpto=id=>opened.push(id),verDetalleVenta=id=>opened.push(id),ejecutarAccionPptoTabla=action=>actions.push(action);",
  "const renderVentasAccionesTabla=()=>'<button onclick=\"event.stopPropagation();actions.push(\\'venta\\')\">Acción</button>';",
  "const renderPptoAccionesTabla=()=>'<button class=\"ppto-row-action\" data-ppto-action=\"presupuesto\">Acción</button>';",
].join('\n');

test('las filas reales conservan la selección de texto, el clic normal y las acciones',async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.SV_BROWSER_EXE||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720}});
    const pageErrors=[];
    page.on('pageerror',error=>pageErrors.push(error.message));
    page.setDefaultTimeout(5000);
    await page.setContent(html);
    await page.addScriptTag({content:seed+'\n'+renderers+'\nrenderVentasTabla([sale]); renderPptoTabla();'});
    assert.deepEqual(pageErrors,[]);
    for(const item of [
      {body:'#ventas-tbody',cell:1,id:'V-FICTICIA',action:'venta'},
      {body:'#ppto-tbody-main',cell:2,id:'ppto-key',action:'presupuesto'}
    ]){
      const body=page.locator(item.body);
      const cell=body.locator('td').nth(item.cell);
      const box=await cell.boundingBox();
      const y=box.y+box.height/2;
      await page.mouse.move(box.x+12,y);
      await page.mouse.down();
      await page.mouse.move(box.x+160,y,{steps:12});
      await page.mouse.up();
      assert.match(await page.evaluate(()=>getSelection().toString()),/Cliente ficticio/);
      assert.deepEqual(await page.evaluate(()=>opened.splice(0)),[]);
      await body.getByRole('button',{name:'Acción'}).click();
      assert.deepEqual(await page.evaluate(()=>actions.splice(0)),[item.action]);
      assert.deepEqual(await page.evaluate(()=>opened.splice(0)),[]);
      await cell.click({position:{x:20,y:box.height/2}});
      assert.deepEqual(await page.evaluate(()=>opened.splice(0)),[item.id]);
    }
    await page.close();
    const touch=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    touch.setDefaultTimeout(5000);
    await touch.setContent(html);
    await touch.addScriptTag({content:seed+'\n'+renderers+'\nrenderVentasTabla([sale]); renderPptoTabla();'});
    await touch.locator('#ventas-tbody td').first().tap();
    await touch.locator('#ppto-tbody-main td').first().tap();
    assert.deepEqual(await touch.evaluate(()=>opened),['V-FICTICIA','ppto-key']);
  }finally{await browser.close();}
});

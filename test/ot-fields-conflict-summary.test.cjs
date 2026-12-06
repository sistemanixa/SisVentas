'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = path.resolve(process.env.SV_OT_FIELDS_SOURCE_ROOT || path.join(__dirname, '..'));
const {createDocument} = require(path.join(source, 'test/helpers/exterior-tabs-dom.cjs'));
const time = require(path.join(source, 'js/modules/agenda-time-layout.v1.js'));
const fields = require(path.join(source, 'js/core/ot-fields-model.js'));
const form = fs.readFileSync(process.env.SV_OT_FIELDS_FORM_FILE || path.join(source, 'js/modules/ot-fields-form.js'), 'utf8');
const date = '2026-12-04';

function setup() {
 const document = createDocument();
 function add(tag, id, parent = document.body) {
  const node = document.createElement(tag);
  node.id = id;
  parent.appendChild(node);
  return node;
 }
 const page = add('section', 'page-ordentrabajo');
 page.className = 'active';
 const detail = add('div', 'ot-detalle-view', page);
 for (const [field, value] of [['fecha', date], ['hora', '00:15'], ['duracion', '2 horas']]) {
  const input = add('input', 'ot-det-' + field, detail);
  input.value = value;
 }
 const box = add('div', 'ot-programacion-aviso', detail);
 const text = add('span', 'ot-programacion-aviso-texto', box);
 const agenda = add('button', 'ot-programacion-agenda', box);
 const row = {fbKey:'current-private-key', id:'OT-CURRENT', fecha:date, hora:'00:15', duracion:'2 horas'};
 const matching = {
  fbKey:'other-private-key', otId:'OT-42', ref:{tipoVisita:'Mantenimiento'}, tipo:'instalacion',
  fecha:date, hora:'00:45', horaFin:'01:30', titulo:'CLIENTE RESERVADO', notas:'NOTA RESERVADA',
  direccion:'DIRECCIÓN RESERVADA', tecnico:'TÉCNICO RESERVADO'
 };
 const outside = {...matching, fbKey:'outside', otId:'OT-EXCLUDED', hora:'02:15', horaFin:'03:00'};
 const calls = [], access = {module:true, domain:true};
 const root = {
  document, SVAgendaTimeLayout:time, SVOTFieldsModel:fields, currentUserUid:'tester',
  fbAuth:{currentUser:{}}, fbDB:{}, currentRole:'admin', PERMISOS_ROLES:{admin:{indiceRevision:1}},
  otData:[row], otActualId:row.fbKey, _otWizardStep:'cliente',
  permisoModulo:id=>id==='agenda'&&access.module, svPuedeLeerDominio:id=>id==='agenda'&&access.domain,
  svFechaLocalISO:d=>d.toISOString().slice(0,10),
  agGetTodosEventos(unfiltered) {
   assert.equal(unfiltered,true);
   return [{...matching, fbKey:row.fbKey, otId:row.id}, matching, outside];
  },
  SVOTFields:{
   ready:()=>true, allowed:()=>true,
   watchAgenda(start,end,receive,fail) {
    const watcher = {start,end,receive,fail,stops:0};
    calls.push(watcher);
    return ()=>watcher.stops++;
   }
  }
 };
 root.window = root;
 vm.runInNewContext(form, root);
 root.SVOTFieldsUI.bind(row);
 return {
  root,document,calls,access,text,agenda,box,
  list:()=>document.getElementById('ot-programacion-aviso-detalle'),
  lines:()=>document.getElementById('ot-programacion-aviso-detalle')?.children.map(e=>e.textContent) || []
 };
}

test('shows three useful overlaps and the remaining count from the existing date subscription', () => {
 const f = setup();
 const [watch] = f.calls;
 assert.deepEqual([watch.start,watch.end], ['2026-12-03','2026-12-05']);
 const rows = [
  {fecha:date,hora:'01:00',horaFin:'01:25',descripcion:'<img src=x onerror=alert(1)>',notas:'NOTA INTERNA'},
  {fecha:'2026-12-03',hora:'23:30',horaFin:'00:30',tipo:'reclamo',descripcion:'Seguimiento'},
  {fecha:date,duracion:'Día completo',descripcion:'Visita de obra'},
  {fecha:date,hora:'01:00',horaFin:'01:30',tipo:'instalacion',ventaId:'legacy',descripcion:'Duplicado histórico'}
 ];
 watch.receive(rows);
 assert.match(f.text.textContent,/\(4\)/);
 assert.deepEqual(f.lines(),[
  '00:45–01:30 · Mantenimiento · OT-42',
  '01:00–01:25 · Actividad interna · <img src=x onerror=alert(1)>',
  '03/12 · 23:30–00:30 (+1 día) · Reclamo · Seguimiento',
  '1 actividad más'
 ]);
 assert.equal(f.box.querySelector('img'),null);
 assert.doesNotMatch(f.box.textContent,/RESERVADO|privat[e]-key|NOTA INTERNA|OT-CURRENT|OT-EXCLUDED|Duplicado histórico/);
 assert.equal(f.box.children.at(-1),f.agenda);
 assert.equal(f.agenda.disabled,false);
 assert.match(f.list().style.cssText,/overflow-wrap:anywhere/);
 const firstItem=f.list().firstChild;
 watch.receive(rows);
 assert.equal(f.list().firstChild,firstItem);
 assert.equal(f.calls.length,1);
});

test('requires current Agenda grants for details and removes saved titles after a read error', () => {
 const f = setup();
 const [watch] = f.calls;
 const redraw = ()=>f.document.dispatchEvent({type:'sisventas:data-state-changed'});
 watch.receive([{fecha:date,hora:'01:00',descripcion:'Actividad sensible'}]);
 assert.equal(f.lines().length,2);
 f.access.domain=false;
 redraw();
 assert.match(f.text.textContent,/\(2\)/);
 assert.deepEqual(f.lines(),[]);
 f.access.domain=true;
 f.access.module=false;
 redraw();
 assert.deepEqual(f.lines(),[]);
 assert.equal(f.agenda.disabled,true);
 f.access.module=true;
 redraw();
 assert.equal(f.lines().length,2);
 watch.fail();
 assert.deepEqual(f.lines(),['00:45–01:30 · Mantenimiento · OT-42']);
 assert.doesNotMatch(f.box.textContent,/Actividad sensible/);
 assert.equal(f.calls.length,1);
});

test('clears summaries on date, wizard step and session changes and ignores stale callbacks', () => {
 const f = setup();
 const [watch] = f.calls;
 const activity={fecha:date,hora:'01:00',descripcion:'Descripción anterior'};
 watch.receive([activity]);
 assert.equal(f.lines().length,2);
 f.root._otWizardStep='trabajo';
 f.root.SVOTFieldsUI.refreshConflicts();
 f.document.dispatchEvent({type:'sisventas:data-state-changed'});
 assert.deepEqual(f.lines(),[]);
 assert.equal(watch.stops,1);
 f.root._otWizardStep='cliente';
 f.document.getElementById('ot-det-fecha').value='2026-12-06';
 f.root.SVOTFieldsUI.refreshConflicts();
 assert.equal(f.calls.length,2);
 watch.receive([activity]);
 assert.deepEqual(f.lines(),[]);
 f.calls[1].receive([{fecha:'2026-12-06',hora:'01:00',descripcion:'Nueva descripción'}]);
 assert.match(f.lines()[0],/Nueva descripción/);
 f.document.dispatchEvent({type:'sisventas:session-ended'});
 f.calls[1].receive([{fecha:'2026-12-06',hora:'01:00',descripcion:'Respuesta tardía'}]);
 assert.deepEqual(f.lines(),[]);
 assert.equal(f.calls[1].stops,1);
});

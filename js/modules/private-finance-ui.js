(function(){
'use strict';
const M=window.SVPrivateFinanceModel;let state=M.empty('locked'),page='overview',dialogContext=null,stage=null,toastTimer,dead=false,pendingCommand=null;let aiController=null,scanContext=null;
const importQueue=window.SVPrivateFinanceImportQueue.create({scan:readQueuedFile,changed:queueChanged});
const urls=new Set();let bridge=null;try{if(parent!==window&&parent.location.origin===location.origin)bridge=parent.SVPrivateFinancePortal;}catch(_){}
const buttonActivities=new WeakMap();
async function buttonActivity(b,work,{managedDisabled=false}={}){
 if(!b)return work();
 if(b.disabled||buttonActivities.has(b)||b.getAttribute('aria-busy')==='true')return;
 const previous={disabled:b.disabled,busy:b.getAttribute('aria-busy')};
 buttonActivities.set(b,previous);b.setAttribute('aria-busy','true');if(!managedDisabled)b.disabled=true;
 try{return await work();}
 finally{buttonActivities.delete(b);if(!managedDisabled)b.disabled=previous.disabled;if(previous.busy===null)b.removeAttribute('aria-busy');else b.setAttribute('aria-busy',previous.busy);}
}
const paths={home:'M3 10l9-7 9 7v10H3z M9 20v-7h6v7',cards:'M3 5h18v14H3z M3 10h18 M7 15h3',upload:'M12 15V3 M7 8l5-5 5 5 M4 15v6h16v-6',shield:'M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z M8 12l3 3 5-6',layers:'M3 7l9-4 9 4-9 4z M3 12l9 4 9-4 M3 17l9 4 9-4',wallet:'M4 5h16v15H4z M4 8h16 M16 12h5v5h-5z',chart:'M4 3v17h17 M7 15l4-5 4 3 5-7',history:'M3 11a9 9 0 1 1 3 8 M3 4v7h7 M12 7v5l4 2',lock:'M6 10h12v11H6z M8 10V6a4 4 0 0 1 8 0v4','arrow-left':'M19 12H5 M10 7l-5 5 5 5',arrow:'M5 12h14 M14 7l5 5-5 5',check:'M5 12l4 4L19 6',info:'M12 8h.01 M12 11v6 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',plus:'M12 5v14 M5 12h14',search:'M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',close:'M6 6l12 12 M6 18L18 6',download:'M12 3v12 M7 10l5 5 5-5 M4 17v4h16v-4',file:'M5 3h9l5 5v13H5z M14 3v6h5 M8 13h8 M8 17h5',help:'M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3 M12 18h.01 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',trend:'M3 6l7 7 4-4 7 9 M15 18h6v-6',calendar:'M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16',edit:'M4 16L16 4l4 4L8 20H4z M13 7l4 4'};
const icon=n=>`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[n]||paths.info}"/></svg>`;
const esc=x=>String(x??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const money=(n,c='ARS')=>n==null?'Dato pendiente':new Intl.NumberFormat('es-AR',{style:'currency',currency:c,minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100);
const num=n=>new Intl.NumberFormat('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}).format((n||0)/100);
const date=d=>d?new Date(d+'T12:00:00').toLocaleDateString('es-AR',{day:'2-digit',month:'short',year:'numeric'}):'Sin fecha informada';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const month=(m,short=false)=>new Date(m+'-15T12:00:00').toLocaleDateString('es-AR',{month:short?'short':'long',year:'2-digit'});
const shift=(m,n)=>{let d=new Date(m+'-15T12:00:00');d.setMonth(d.getMonth()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')};
const sum=a=>a.reduce((t,v)=>t+v,0),uid=p=>p+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
const amount=M.amount;
const raw=n=>n==null?'':(n/100).toFixed(2),latest=id=>M.latest(state,id),card=id=>state.cards.find(c=>c.id===id),cname=id=>{const c=card(id);return c?c.bank+' '+c.brand:'Sin tarjeta'},sname=s=>cname(s.card)+' · '+month(s.period),paid=(s,c='ARS')=>M.paid(state,s,c),adjustments=(s,c='ARS')=>sum(state.movements.filter(m=>m.statement===s.id&&m.postClose&&m.currency===c).map(m=>m.amount)),balance=(s,c='ARS')=>M.balance(state,s,c),totalDebt=()=>M.totalDebt(state),usdDebt=()=>M.totalDebt(state,'USD');
const tag=(t,c='')=>`<span class="pill ${c}">${esc(t)}</span>`,button=(text,action,extra='',cls='',ico='')=>`<button class="btn ${cls}" data-action="${action}" ${extra}>${ico?icon(ico):''}${text}</button>`;
function bankLabel(id){
 const c=card(id);
 const issuer=[[/provincia/i,'Provincia','#176348'],[/mercado\s*pago/i,'Mercado Pago','#202125'],[/galicia/i,'Galicia','#a24219'],[/santander/i,'Santander','#a3212d']]
  .find(([pattern])=>pattern.test(c.bank));
 const [,name,background]=issuer||[null,'',c.color];
 const brand=c.brand.replace(/\s+(Gold|Black|Platinum|Signature)$/i,'');
 return `<span class="bankmark" aria-hidden="true" style="display:inline-flex;flex-direction:column;align-items:flex-start;justify-content:space-between;box-sizing:border-box;width:63px;height:40px;padding:4px 5px;border:1px solid #ffffff42;border-radius:6px;background:${esc(background)};color:#fff;vertical-align:middle;font-size:7px;line-height:1.1;white-space:nowrap"><span>${esc(name)}</span><span style="width:10px;height:7px;border-radius:2px;background:#ead596"></span><span style="align-self:flex-end;font-weight:750">${esc(brand.length<=16?brand:'')}</span></span><span class="bankname">${esc(c.bank)}<small>${esc(c.brand)}</small></span>`;
}
const empty=(title,desc,action='')=>`<div class="empty">${icon('layers')}<h2>${title}</h2><p>${desc}</p>${action}</div>`;
const notice=(text,cls='')=>`<div class="notice ${cls}">${icon('info')}<div>${text}</div></div>`;
function toast(t){clearTimeout(toastTimer);document.getElementById('toast').textContent=t;toastTimer=setTimeout(()=>document.getElementById('toast').textContent='',6500)}
function options(items,selected){return items.map(([v,t])=>`<option value="${esc(v)}" ${v===selected?'selected':''}>${esc(t)}</option>`).join('')}
const cardOptions=selected=>options([['','Elegí una tarjeta'],...state.cards.map(c=>[c.id,cname(c.id)])],selected);
const field=(label,name,value='',type='text',extra='')=>`<label class="field">${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const moneyfield=(label,name,n,extra='')=>field(label,name,n==null?'':raw(n),'text','inputmode="decimal" placeholder="0,00" '+extra);
const select=(label,name,opts)=>`<label class="field">${label}<select name="${name}">${opts}</select></label>`;
const notes=(value='',name='note')=>`<label class="field full">${name==='reconciliation'?'Motivo de conciliación (si corresponde)':name==='reason'?'Motivo de la anulación':'Observaciones'}<textarea name="${name}">${esc(value)}</textarea></label>`;
function head(title,sub,actions='',eyebrow='GASTOS PERSONALES'){return `<div class="pagehead"><div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p class="subtitle">${sub}</p></div><div class="actions">${actions}</div></div>`}
function metric(label,value,note,ico='cards',cls='',help=''){return `<article class="metric ${cls}"><div class="mlabel">${label}${help||icon(ico)}</div><div class="value">${value}</div><small>${note}</small></article>`}
const panel=(title,body,extra='',sub='')=>`<section class="panel"><div class="panelhead"><div><h2>${title}</h2>${sub?`<small>${sub}</small>`:''}</div>${extra}</div>${body}</section>`;
const routes=[['overview','Resumen','home'],['panorama','Panorama financiero','chart'],['cards','Tarjetas y deudas','cards'],['imports','Importar resúmenes','upload'],['insurance','Seguros','shield'],['installments','Compras en cuotas','layers'],['taxes','Impuestos e intereses','chart'],['expenses','Gastos externos','wallet'],['plan','Plan de cancelación','chart'],['history','Historial','history']];

function cycleStatus(value,kind){const days=M.daysUntil(value);if(days===null)return 'Sin dato';return days===0?'Hoy':days>0?'En '+days+' día'+(days===1?'':'s'):kind==='close'?'Cerró hace '+(-days)+' día'+(days===-1?'':'s'):'Fecha pasada · hace '+(-days)+' día'+(days===-1?'':'s');}
function cycleSummary(s,editable=false){return `<div class="cycle-dates"><div><span>Próximo cierre</span><strong>${date(s.nextClose)}</strong><small data-cycle-date="${s.nextClose||''}" data-cycle-kind="close">${cycleStatus(s.nextClose,'close')}</small></div><div><span>Vencimiento próximo ciclo</span><strong>${date(s.nextDue)}</strong><small data-cycle-date="${s.nextDue||''}" data-cycle-kind="due">${cycleStatus(s.nextDue,'due')}</small></div>${editable?button('Fechas','cycledit',`data-id="${s.id}"`,'small ghost'):''}</div>`;}
function cycleEdit(id){const s=state.statements.find(x=>x.id===id);if(!s)return;dialogContext={statement:id};modal('Fechas del próximo ciclo',`<p class="helptext">Resumen con cierre ${date(s.close)}. Completá sólo fechas confirmadas por el banco.</p><div class="formgrid">${field('Próximo cierre','nextClose',s.nextClose||'','date')}${field('Vencimiento próximo ciclo','nextDue',s.nextDue||'','date')}</div>`, '<button type="submit" class="btn primary">Guardar fechas</button>','cycle');}
function debtRows(){return state.cards.map(c=>{let s=latest(c.id);if(!s)return `<tr><td>${bankLabel(c.id)}</td><td colspan="4" class="dim">Sin resumen. Saldo desconocido; no se suma como cero.</td><td>${tag(c.policy||'Sin política definida','gray')}</td><td>${button('Cargar resumen','upload','','small')}</td></tr>`;return `<tr><td>${bankLabel(c.id)}</td><td class="money">${money(s.total)}${s.usd?`<small>+ ${money(s.usd,'USD')}</small>`:''}</td><td class="money green-text">${money(paid(s))}<small>${state.payments.filter(p=>p.statement===s.id).length} registro(s) · mínimo ${paid(s)>=s.minimum?'cubierto':'pendiente'}</small></td><td class="money">${money(balance(s))}${balance(s,'USD')?`<small>+ ${money(balance(s,'USD'),'USD')}</small>`:''}</td><td>${date(s.due)}<small>Cierre del resumen ${date(s.close)}</small>${cycleSummary(s,true)}</td><td>${tag(c.policy||'Sin política definida','gray')}</td><td><div class="actions">${button('Ver','detail',`data-id="${c.id}"`,'small')}${button('Pago','payment',`data-id="${s.id}"`,'small ghost')}</div></td></tr>`}).join('')}
let detailTab='movements';
function modal(title,body,footer='',form=''){const d=document.getElementById('dialog');d.innerHTML=`${form?`<form id="modalForm" data-kind="${form}">`:''}<div class="modalhead"><h2 id="modalTitle">${title}</h2><button type="button" class="close" data-action="close" aria-label="Cerrar">${icon('close')}</button></div><div class="modalbody">${body}<div id="formError" class="error" role="alert"></div></div><div class="modalfoot">${button('Cerrar','close','','ghost')}${footer}</div>${form?'</form>':''}`;d.querySelectorAll('button:not([type])').forEach(b=>b.type='button');if(form&&['insurance','installment','expense'].includes(form)){const group={insurance:'insurances',installment:'installments',expense:'expenses'}[form],id=dialogContext[form==='insurance'?'insurance':form==='installment'?'installment':'expense'],entry=state[group].find(x=>x.id===id);d.querySelector('.formgrid').insertAdjacentHTML('beforeend',select('Moneda','currency',options([['ARS','ARS'],['USD','USD']],entry?.currency||'ARS')));}if(form==='installment'){const q=state.installments.find(x=>x.id===dialogContext.installment);d.querySelector('.formgrid').insertAdjacentHTML('beforeend',select('Estado de la proyección','status',options([['Activa','Activa'],['Anulada','Anulada']],q?.status||'Activa')));}if(!d.open)d.showModal();document.body.style.overflow='hidden';}
function closeModal(cancelQueue=true){document.getElementById('dialog').close();document.body.style.overflow='';dialogContext=null;if(baseUpdated){baseUpdated=false;render();}}
document.getElementById('dialog').addEventListener('cancel',e=>{e.preventDefault();closeModal()});
function movementTable(ms,editable=false){return `<div class="tablewrap"><table><thead><tr><th>Fecha</th><th>Concepto</th><th>Tipo / cuota</th><th class="money">Importe</th><th>Origen</th></tr></thead><tbody>${ms.map(m=>`<tr><td>${date(m.date)}</td><td>${esc(m.concept)}${m.ref?`<small>Ref. ${esc(m.ref)}</small>`:''}</td><td>${esc(m.kind)}${m.current?`<small>${m.current}/${m.total}</small>`:''}</td><td class="money">${money(m.amount,m.currency)}</td><td>${tag(m.origin,m.origin==='PDF'?'':'gold')}</td></tr>`).join('')||'<tr><td colspan="5">Sin movimientos.</td></tr>'}</tbody></table></div>`}
function detail(id,sid=null,tab='movements'){let s=sid?state.statements.find(s=>s.id===sid):latest(id);if(!s)return;dialogContext={card:id,statement:s.id};detailTab=tab;let before=s.previous,ms=state.movements.filter(m=>m.statement===s.id),pst=state.payments.filter(p=>p.statement===s.id);const body=`<label class="field" style="margin-bottom:18px">Resumen<select id="detailStatement" data-card="${id}">${options(state.statements.filter(x=>x.card===id).sort((a,b)=>b.close.localeCompare(a.close)).map(x=>[x.id,month(x.period)+' · cierre '+date(x.close)]),s.id)}</select></label>${cycleSummary(s,true)}<div class="splitstats"><div class="statbox"><small>Saldo confirmado en el PDF</small><b>${money(s.total)}</b></div><div class="statbox"><small>Pagos registrados posteriores</small><b class="green-text">${money(paid(s))}</b></div><div class="statbox"><small>Saldo restante estimado ARS</small><b>${money(balance(s))}</b></div></div>${s.usd?notice(`Saldo USD del PDF: ${money(s.usd,'USD')}. Restante estimado: ${money(balance(s,'USD'),'USD')}. El mínimo en pesos no implica cancelar los dólares.`,'info'):''}<div class="tabs">${[['movements','Movimientos'],['payments','Pagos'],['evolution','Evolución']].map(([t,l])=>`<button data-action="detailtab" data-id="${t}" class="${tab===t?'active':''}" type="button">${l}</button>`).join('')}</div>${tab==='movements'?notice('Los pagos incluidos en el PDF corresponden al ciclo anterior. Ya forman parte del saldo al cierre y no se descuentan nuevamente.','info')+movementTable(ms):tab==='payments'?paymentTable(pst):`<div class="panelbody"><div class="lineitem"><span>Saldo anterior ARS · PDF</span><b>${money(before)}</b></div><div class="lineitem"><span>Saldo al cierre actual ARS · PDF</span><b>${money(s.total)}</b></div><div class="lineitem"><span>Pagos registrados después de este resumen</span><b class="green-text">− ${money(paid(s))}</b></div><div class="lineitem"><span>Cargos posteriores registrados</span><b>${money(adjustments(s))}</b></div><div class="lineitem"><span>Restante estimado</span><b>${money(balance(s))}</b></div><p class="footnote">Hay ${state.statements.filter(x=>x.card===id).length} resumen(es) cargado(s) para esta tarjeta. Se mostrará la evolución de cierres reales al incorporar más períodos. No se generan meses ficticios.</p></div>`}`;
modal(esc(cname(id)),body,button('PDF original','original',`data-id="${s.file}"`,'','download')+(state.cards.length>1?button('Mover a ficha original','reassignstatement',`data-id="${esc(s.id)}"`,'ghost'):'')+button('Registrar pago','payment',`data-id="${s.id}"`,'primary','plus'))}
function reassignStatement(id){
 const st=state.statements.find(s=>s.id===id),source=st&&card(st.card);
 if(!source)return;
 const targets=state.cards.filter(c=>c.id!==source.id&&c.status!=='Archivada'&&(!source.masked||!c.masked||c.masked===source.masked)&&c.brand.toLowerCase()===source.brand.toLowerCase());
 if(!targets.length){toast('No hay una ficha compatible.');return;}
 dialogContext={statement:id};
 modal('Mover resumen a la ficha original','<p class="helptext">Se moverá el resumen que vence el '+date(st.due)+' y se quitará la ficha duplicada. Los pagos existentes se conservan.</p>'+
 select('Ficha original','target',options([['','Elegí la ficha original'],...targets.map(c=>[c.id,cname(c.id)+(c.masked?' · '+c.masked:'')])],''))+field('Últimos cuatro dígitos verificados en ambos PDF','verifiedMasked',source.masked||'','text','required inputmode="numeric" pattern="[0-9]{4}" maxlength="4"'),
 '<button type="submit" class="btn primary">Mover resumen y quitar ficha duplicada</button>','statementreassign');
}
function paymentTable(ps){return `<div class="tablewrap"><table><thead><tr><th>Fecha</th><th>Tipo / origen</th><th class="money">Importe</th><th>Nota</th><th></th></tr></thead><tbody>${ps.map(p=>`<tr><td>${date(p.date)}</td><td>${esc(p.type)}<small>${esc(p.origin)}</small></td><td class="money">${money(p.amount,p.currency)}</td><td style="min-width:190px">${esc(p.note)}</td><td>${p.initial?button('Completar','editpay',`data-id="${p.id}"`,'small'):button('Anular','voidpay',`data-id="${p.id}"`,'small danger')}</td></tr>`).join('')||'<tr><td colspan="5">Sin pagos registrados.</td></tr>'}</tbody></table></div>`}
function paymentHint(changed=''){
 const f=document.getElementById('modalForm');if(!f||f.dataset.kind!=='payment')return;
 const s=state.statements.find(s=>s.id===f.elements.statement.value);if(!s)return;
 const type=f.elements.type.value,minCurrency=s.minimumCurrency||'ARS';
 if(type==='Mínimo'&&['type','statement'].includes(changed))f.elements.currency.value=minCurrency;
 const c=f.elements.currency.value,r=balance(s,c),pending=s.minimum==null?null:Math.max(0,s.minimum-paid(s,minCurrency));
 if(type==='Total'&&['type','statement','currency'].includes(changed))f.elements.amount.value=raw(r);
 if(type==='Mínimo'&&['type','statement','currency'].includes(changed))f.elements.amount.value=c===minCurrency&&pending!=null?raw(pending):'';
 let value=null;try{value=amount(f.elements.amount.value);}catch(_){}
 let reversed=null;try{if(f.elements.reversalAmount?.value)reversed=amount(f.elements.reversalAmount.value);}catch(_){}
 const net=value!=null&&reversed!=null&&reversed<=value?value-reversed:value;
 const reason=f.elements.reconciliation,needsReason=(net>0&&(r==null||net>r)||value>0&&type==='Mínimo'&&s.minimum==null);
 if(reason){reason.closest('.field').hidden=!needsReason;reason.disabled=!needsReason;reason.required=needsReason;}
 const minimumText=c!==minCurrency?'El mínimo corresponde a '+minCurrency+'.':pending==null?'Mínimo no identificado.':pending===0?'Mínimo cubierto.':'Mínimo pendiente '+money(pending,minCurrency)+'.';
 document.getElementById('paymentHint').innerHTML=`<div class="statbox"><small>Restante estimado</small><b>${money(r,c)}</b><strong style="display:block;margin-top:6px">${minimumText}</strong>${reversed!=null&&net!==value?`<small>Pago neto ${money(net,c)}</small>`:''}</div>`;
}
function editPay(id){let p=state.payments.find(p=>p.id===id);dialogContext={payment:id};modal('Completar pago informado',notice('Este pago ya está descontado. Completar su fecha y nota no vuelve a descontarlo.','info')+`<div class="formgrid">${field('Fecha real (si la conocés)','date',p.date||'','date')}${moneyfield('Importe ya informado','amount',p.amount,'readonly')}${notes(p.note)}</div>`,`<button type="submit" class="btn primary">Guardar datos</button>`,'editpay')}

function releaseAt(m){return sum(state.installments.filter(q=>(q.currency||'ARS')==='ARS'&&q.status!=='Anulada'&&shift(q.period,q.total-q.current+1)===m).map(q=>q.amount))}
function insuranceAlert(i){if(!i.cancelDate||!['Baja solicitada','Baja confirmada'].includes(i.decision))return [];return state.movements.filter(m=>i.charges.includes(m.id)&&m.date>i.cancelDate)}
function insuranceMonthMovements(data,month){
 const statements=new Map(data.statements.filter(s=>s.due?.slice(0,7)===month).map(s=>[s.id,s]));
 const linked=new Map();
 for(const insurance of data.insurances){
  for(const id of Object.values(insurance.charges||{})){
   const previous=linked.get(id);
   if(!previous||insurance.classification==='Seguro')linked.set(id,insurance);
  }
 }
 return data.movements.filter(m=>!m.postClose&&statements.has(m.statement)).flatMap(m=>{
  const insurance=linked.get(m.id);
  if(insurance?.classification==='No es seguro')return [];
  if(!insurance&&m.category!=='Seguro'&&M.suggestCategory(m)!=='Seguro')return [];
  return [{movement:m,statement:statements.get(m.statement),insurance,confirmed:insurance?.classification==='Seguro'||m.category==='Seguro'}];
 });
}
function insuranceRecordsForMonth(data,month){
 return [...new Set(insuranceMonthMovements(data,month).map(row=>row.insurance).filter(Boolean))];
}
let insuranceMonth='';
function insuranceMonthly(){
 const rows=insuranceMonthMovements(state,insuranceMonth);
 const totalARS=confirmed=>money(sum(rows.filter(x=>x.confirmed===confirmed&&(x.movement.currency||'ARS')==='ARS').map(x=>x.movement.amount)));
 return '<div class="metrics monthly-metrics">'+metric('CARGOS CONFIRMADOS',totalARS(true),'Por vencimiento de la liquidación','shield')+metric('CARGOS POR CONFIRMAR',totalARS(false),'Detectados en las liquidaciones del mes','search')+'</div>'+
 panel('Débitos del mes','<div class="tablewrap"><table><thead><tr><th>Cargo</th><th>Tarjeta</th><th>Importe</th><th>Estado</th></tr></thead><tbody>'+
 (rows.map(({movement:m,statement,insurance,confirmed})=>'<tr><td><b>'+esc(m.concept)+'</b><small>Cargo: '+date(m.date)+'</small></td><td>'+esc(cname(m.card))+'<small>Vence: '+date(statement.due)+'</small></td><td>'+money(m.amount,m.currency)+'</td><td>'+
 (confirmed?tag('Confirmado','green'):tag('Por confirmar','gold'))+
 (insurance?button('Gestionar','insuranceedit','data-id="'+esc(insurance.id)+'"','small'):M.canClassify(m)?button('Clasificar','movementcategory','data-id="'+esc(m.id)+'"','small'):'')+
 (insurance?.cancelDate&&['Baja solicitada','Baja confirmada'].includes(insurance.decision)&&m.date>insurance.cancelDate?'<small class="red-text">Cargo posterior a la baja</small>':'')+
 '</td></tr>').join('')||'<tr><td colspan="4">Sin débitos de seguros para este mes.</td></tr>')+'</tbody></table></div>');
}
function insurancePage(){
 if(!insuranceMonth)insuranceMonth=today().slice(0,7);
 const records=insuranceRecordsForMonth(state,insuranceMonth);
 return head('Seguros y débitos','Revisá los débitos y las pólizas vinculadas al mes de vencimiento.',button('Agregar seguro','insuranceedit','','primary','plus'))+
 '<div class="toolbar"><label for="insuranceMonth">Mes de vencimiento</label><input id="insuranceMonth" type="month" value="'+esc(insuranceMonth)+'" required></div><div id="insuranceMonthly" aria-live="polite">'+insuranceMonthly()+'</div>'+notice('Las detecciones automáticas quedan pendientes de confirmar. La clasificación manual confirma el seguro. Cambiar aquí una tarjeta registra el traslado; tenés que gestionarlo con la aseguradora. Una baja registrada no confirma el trámite externo.','info')+`<div class="toolbar"><div class="searchbox">${icon('search')}<input id="insuranceSearch" placeholder="Buscar aseguradora o referencia" aria-label="Buscar seguros"></div><select id="insuranceDecision" aria-label="Filtrar decisión">${options([['','Todas las decisiones'],...['Mantener','Evaluar','Solicitar baja','Baja solicitada','Baja confirmada'].map(x=>[x,x])],'')}</select><select id="insuranceCard" aria-label="Filtrar tarjeta">${options([['','Todas las tarjetas'],...state.cards.map(c=>[c.id,cname(c.id)])],'')}</select><span class="filtercount" id="insuranceCount">${records.length} registros</span></div>${panel('Seguros del mes',`<div class="tablewrap"><table><thead><tr><th>Aseguradora / referencia</th><th class="money">Importe de referencia</th><th>Tarjeta asociada</th><th>Decisión</th><th>Cobertura / alertas</th><th></th></tr></thead><tbody id="insuranceRows">${insuranceRows(records)}</tbody></table></div>`)}`}function movementCategoryModal(id){
 const fromStage=page==='statement'&&stage&&!stage.saved,m=(fromStage?stage.movements:state.movements).find(m=>m.id===id);if(!M.canClassify(m))return;
 dialogContext={movement:id,fromStage};
 modal('Clasificar gasto',`<div class="category-charge"><strong>${esc(m.concept)}</strong><span>${money(m.amount,m.currency)} · ${date(m.date)}</span></div>${select('Categoría','category',options([...M.categoryNames(state).map(c=>[c,c||'Sin clasificar']),['__new_category__','＋ Nueva categoría…']],m.category||M.suggestCategory(m)))}<div id="newCategoryFields" class="new-category-fields" hidden>${field('Nombre de la nueva categoría','newCategory','','text','disabled maxlength="60" placeholder="Ej.: Mascotas" autocomplete="off"')}<small>Queda disponible para tus otros gastos.</small></div><p class="helptext">El importe y la fecha del PDF se conservan.</p>`, '<button type="submit" class="btn primary">Aplicar categoría</button>','movementcategory');
}
function insurancePortal(value){try{const u=new URL(value);if(!['https:','http:'].includes(u.protocol)||u.username||u.password)return '';return `<a class="btn small ghost" href="${esc(u.href)}" target="_blank" rel="noopener noreferrer">Ir al portal</a>`;}catch(_){return '';}}
function insuranceRows(items){return items.map(i=>`<tr><td><b>${esc(i.name)}</b><small>Ref. ${esc(i.ref||'Sin identificar')}</small><small>${i.classification==='Por confirmar'?tag('Pendiente de confirmar','gold'):tag(i.classification==='Seguro'?'Seguro confirmado':'No corresponde a un seguro',i.classification==='Seguro'?'green':'gray')}</small></td><td class="money">${money(i.amount,i.currency)}<small>No presupone periodicidad</small></td><td>${esc(cname(i.card))}<small>${Object.values(i.history||{}).length?'Historial conservado':'Sin traslados registrados'}</small></td><td>${tag(i.decision,i.decision==='Mantener'?'green':i.decision==='Baja confirmada'?'gray':'gold')}</td><td>${i.coverage?esc(i.coverage):'<span class="dim">Por identificar</span>'}${insuranceAlert(i).length?`<small class="red-text">${insuranceAlert(i).length} cargo(s) posterior(es) a baja</small>`:''}</td><td>${button('Gestionar','insuranceedit',`data-id="${i.id}"`,'small')}${insurancePortal(i.portalUrl)}</td></tr>`).join('')||'<tr><td colspan="6">Sin resultados con estos filtros.</td></tr>'}
function insuranceEdit(id){let i=state.insurances.find(i=>i.id===id)||{id:uid('i'),name:'',ref:'',amount:0,card:state.cards[0]?.id||'',decision:'Evaluar',classification:'Seguro',note:'',coverage:'',cancelDate:'',history:[],charges:[],origin:'Manual'};dialogContext={insurance:i.id,new:!id};modal(id?'Gestionar seguro':'Agregar seguro',`<div class="formgrid">${field('Aseguradora / nombre','name',i.name,'text','required maxlength="160"')}${field('Referencia o póliza (opcional)','ref',i.ref,'text','maxlength="180"')}${field('Cobertura (puede quedar pendiente)','coverage',i.coverage)}${field('Web del portal (opcional)','portalUrl',i.portalUrl||'','url','maxlength="1000"')}${moneyfield('Importe de referencia','amount',i.amount,'required')}${select('Tarjeta asociada','card',cardOptions(i.card))}${select('Decisión','decision',options(['Mantener','Evaluar','Solicitar baja','Baja solicitada','Baja confirmada'].map(x=>[x,x]),i.decision))}${select('Verificación','classification',options([['Seguro','Seguro confirmado'],['Por confirmar','Pendiente de confirmar'],['No es seguro','No corresponde a un seguro']],i.classification))}${field('Fecha de solicitud / baja (si corresponde)','cancelDate',i.cancelDate,'date')}${notes(i.note)}</div>${id?`<h3 style="margin:24px 0 10px">Cargos vinculados</h3>${movementTable(state.movements.filter(m=>i.charges.includes(m.id)))}<div class="quick">${button('Registrar cargo posterior','charge',`data-id="${i.id}"`,'small','plus')}</div><h3 style="margin:24px 0 10px">Historial del seguro</h3>${Object.values(i.history||{}).length?`<div class="timeline" style="margin-top:14px">${Object.values(i.history||{}).map(h=>`<article><time>${esc(new Date(h.at).toLocaleString('es-AR'))}</time>${esc(h.text||JSON.stringify(h.previous))}</article>`).join('')}</div>`:'<p class="helptext">Sin cambios desde la carga del PDF.</p>'}`:''}`,`<button type="submit" class="btn primary">Guardar cambios</button>`,'insurance')}
function chargeModal(id){dialogContext={insurance:id};modal('Registrar cargo de seguro',notice('Cargá un movimiento que todavía no esté en un resumen importado. Se vinculará al seguro y, si es posterior al cierre, se sumará al estimado de la tarjeta seleccionada.','info')+`<div class="formgrid">${select('Tarjeta que recibió el cargo','card',cardOptions(state.insurances.find(i=>i.id===id).card))}${field('Fecha del cargo','date',today(),'date','required')}${moneyfield('Importe','amount',null,'required')}${notes()}</div>`,`<button type="submit" class="btn primary">Guardar cargo</button>`,'charge')}
let quotaMonth='',quotaList='all';
function installmentForMonth(q,period,shiftMonth){
 const observations=Object.values(q.observations||{});
 const exact=observations.find(o=>o.period===period && o.statement && o.movement);
 if(exact)return {...q,...exact,id:q.id,confirmed:true};
 if(q.status==='Anulada')return null;
 const base=[...observations,q].filter(o=>o.period<=period).sort((a,b)=>b.period.localeCompare(a.period))[0];
 if(!base)return null;
 const current=Array.from({length:base.total-base.current+1},(_,offset)=>offset).find(offset=>shiftMonth(base.period,offset)===period);
 if(current===undefined)return null;
 return {...q,amount:base.amount,period,current:base.current+current,total:base.total,confirmed:current===0&&base===q&&!!q.movement&&q.origin!=='Manual'};
}
function installmentRowsForCycle(data,period,shiftMonth){
 const statements=new Map(data.statements.map(st=>[st.id,st]));
 const monthOf=st=>st?.due?.slice(0,7)||st?.period;
 const byMovement=new Map();
 const projected=[];
 for(const q of data.installments){
  const observations=Object.values(q.observations||{});
  for(const o of observations)if(o.movement)byMovement.set(o.movement,q);
  if(q.movement)byMovement.set(q.movement,q);
  const normalized=observations.map(o=>({...o,period:monthOf(statements.get(o.statement))||o.period}));
  const latest=normalized.find(o=>o.movement===q.movement);
  const latestStatement=data.movements.find(m=>q.movement&&m.id===q.movement)?.statement;
  const row=installmentForMonth({...q,period:latest?.period||monthOf(statements.get(latestStatement))||q.period,observations:normalized},period,shiftMonth);
  if(row)projected.push(row);
 }
 const actual=[];
 for(const m of data.movements){
  const st=statements.get(m.statement);
  if(!st||monthOf(st)!==period||m.kind!=='Cuota'||m.postClose||!Number.isInteger(m.current)||!Number.isInteger(m.total)||m.current<1||m.total<m.current)continue;
  const q=byMovement.get(m.id);
  actual.push({...q,id:q?.id||'',movement:m.id,concept:q?.concept||m.concept,card:m.card||st.card,period,current:m.current,total:m.total,amount:m.amount,currency:m.currency,confirmed:true,statementDue:st.due});
 }
 const matched=new Set(actual.flatMap(q=>q.id?[q.id]:[]));
 const actualMovements=new Set(actual.map(q=>q.movement));
 const remaining=projected.filter(q=>!matched.has(q.id)&&!actualMovements.has(q.movement));
 // Historical imports may create a new purchase record even though the charged installment already exists.
 const signature=q=>JSON.stringify([q.card,q.currency||'ARS',q.current,q.total,q.amount,
   String(q.concept||'').trim().toUpperCase().replace(/\s+C\.?\s*\d+\s*\/\s*\d+$/,'').replace(/\s+/g,' ')]);
 const actualCounts=new Map(),estimateCounts=new Map();
 for(const q of actual){const k=signature(q);actualCounts.set(k,(actualCounts.get(k)||0)+1);}
 for(const q of remaining){const k=signature(q);estimateCounts.set(k,(estimateCounts.get(k)||0)+1);}
 return actual.concat(remaining.filter(q=>{
  const k=signature(q);
  return q.confirmed||actualCounts.get(k)!==1||estimateCounts.get(k)!==1;
 }));
}
function quotaMonthResults(query='',cardId=''){
 const rows=installmentRowsForCycle(state,quotaMonth,shift).filter(q=>(globalThis.SVSmartSearch?.contains((q.concept+' '+(q.note||'')).toLowerCase(), query) ?? (q.concept+' '+(q.note||'')).toLowerCase().includes(query))&&(!cardId||q.card===cardId));
 const metricSum=confirmed=>['ARS','USD'].map(currency=>money(sum(rows.filter(q=>(confirmed===null||q.confirmed===confirmed)&&(q.currency||'ARS')===currency).map(q=>q.amount)),currency)).join(' · ');
 const showSummary=quotaList==='summary';
 const listed=quotaList==='all'?rows:rows.filter(q=>q.confirmed===showSummary);
 const card=(list,label,total,detail,iconName)=>'<button type="button" class="metric monthly-metric-button" data-action="quota-list" data-id="'+list+'" aria-controls="quotaMonthTable" aria-pressed="'+(quotaList===list)+'"><span class="mlabel">'+label+icon(iconName)+'</span><span class="value">'+total+'</span><small>'+detail+'</small></button>';
 return '<div class="metrics monthly-metrics">'+card('summary','CUOTAS EN RESÚMENES',metricSum(true),'Ver cuotas de los resúmenes que vencen este mes','check')+
 card('estimated','CUOTAS ESTIMADAS',metricSum(false),'Ver cuotas que aún no figuran en un resumen','calendar')+'</div>'+
 panel(quotaList==='all'?'Todas las cuotas del mes':showSummary?'Cuotas en resúmenes del mes':'Cuotas que faltan en los resúmenes','<div class="tablewrap" id="quotaMonthTable"><table><thead><tr><th>Concepto</th><th>Observaciones</th><th>Tarjeta</th><th>Importe</th><th>Cuota del mes</th><th>Última cuota estimada</th><th>Se libera desde</th><th></th></tr></thead><tbody>'+quotaRows(listed,showSummary?'No hay cuotas en los resúmenes cargados para este mes.':'No hay cuotas estimadas para este mes.')+'</tbody></table></div>','<div class="actions"><button type="button" class="btn small" data-action="quota-list" data-id="all" aria-controls="quotaMonthTable" aria-pressed="'+(quotaList==='all')+'">Ver todas</button>'+tag(listed.length+' cuotas · '+metricSum(quotaList==='all'?null:showSummary),'gold')+'</div>');
}
function installmentsPage(){if(!quotaMonth)quotaMonth=today().slice(0,7);let qs=state.installments,months=Array.from({length:7},(_,i)=>shift(today().slice(0,7),i)),releases=months.map(releaseAt),max=Math.max(1,...releases);return head('Compras en cuotas','Consultá las cuotas del mes y la liberación estimada.',button('Agregar compra','installmentedit','','primary','plus'))+`<div class="grid2">${panel('Dinero que dejan de ocupar las cuotas',`<div class="panelbody"><div class="monthbars">${months.map((m,i)=>`<div class="monthcol"><span>${money(releases[i])}</span><div class="col" style="height:${Math.max(2,releases[i]/max*110)}px"></div><small>${month(m,true)}</small></div>`).join('')}</div><p class="footnote">Cada barra es la liberación nueva de ese mes, desde el mes siguiente a la última cuota. No implica una reducción ya acreditada de la deuda.</p></div>`,tag('Proyección ARS','gold'))}${panel('Cómo se calcula',`<div class="panelbody"><div class="lineitem"><span>Compras identificadas</span><b>${qs.length}</b></div><div class="lineitem"><span>Terminan este mes</span><b>${qs.filter(q=>(q.currency||'ARS')==='ARS'&&shift(q.period,q.total-q.current)===today().slice(0,7)).length}</b></div><div class="lineitem"><span>Liberación del próximo mes</span><b class="green-text">${money(releaseAt(shift(today().slice(0,7),1)))}</b></div><p class="footnote">Las cuotas sin resumen para el mes seleccionado se muestran como estimadas.</p></div>`)}</div><div class="toolbar quota-toolbar"><label for="quotaMonth">Mes de vencimiento</label><input id="quotaMonth" type="month" value="${esc(quotaMonth)}" required><select id="quotaCard" aria-label="Filtrar tarjeta">${options([['','Todas las tarjetas'],...state.cards.map(c=>[c.id,cname(c.id)])],'')}</select><div class="searchbox">${icon('search')}<input id="quotaSearch" placeholder="Buscar concepto" aria-label="Buscar cuotas"></div></div><div id="quotaMonthResults" aria-live="polite">${quotaMonthResults()}</div>`}
function quotaRows(qs,emptyMessage){return qs.map(q=>`<tr><td><b>${esc(q.concept)}</b><small>${q.confirmed?(q.statementDue?'En resumen · vence '+date(q.statementDue):'En resumen'):'<span class="red-text">Estimada · falta en resumen</span>'}${q.status==='Anulada'?' · Anulada':''}</small></td><td class="quota-note">${esc(q.note||'—')}</td><td>${esc(cname(q.card))}</td><td class="money">${money(q.amount,q.currency)}</td><td>${q.current} / ${q.total}<div class="progress"><span style="width:${q.current/q.total*100}%"></span></div></td><td>${month(shift(q.period,q.total-q.current))}</td><td class="green-text">${month(shift(q.period,q.total-q.current+1))}</td><td>${q.id?button('Editar','installmentedit',`data-id="${esc(q.id)}"`,'small ghost'):''}</td></tr>`).join('')||'<tr><td colspan="8">'+esc(emptyMessage)+'</td></tr>'}
function installmentEdit(id){let q=state.installments.find(q=>q.id===id)||{id:uid('q'),concept:'',card:state.cards[0]?.id||'',amount:0,current:1,total:3,period:today().slice(0,7),origin:'Manual'};dialogContext={installment:q.id,new:!id};modal('Compra en cuotas',notice('Editar este registro ajusta la proyección de liberación. No agrega ni vuelve a cobrar un consumo en la tarjeta.','info')+`<div class="formgrid">${field('Concepto','concept',q.concept,'text','required maxlength="180"')}${select('Tarjeta','card',cardOptions(q.card))}${moneyfield('Importe de cada cuota','amount',q.amount,'required')}${field('Período de la cuota informada','period',q.period,'month','required')}${field('Cuota actual','current',q.current,'number','required min="1" max="120"')}${field('Cantidad total de cuotas','total',q.total,'number','required min="1" max="120"')}${notes(q.note||'')}</div>`,`<button type="submit" class="btn primary">Guardar compra</button>`,'installment')}
let taxesMonth='';
function monthlyTaxCharges(data,period){
 const statements=new Map(data.statements.map(st=>[st.id,st]));
 const groups=new Map();
 const add=(source,kind,item)=>{if(!groups.has(source))groups.set(source,[]);groups.get(source).push({...item,kind});};
 for(const m of data.movements){
  const st=statements.get(m.statement);
  if(!st||!['Impuesto','Interés'].includes(m.kind))continue;
  const month=(m.postClose?m.date:st.due)?.slice(0,7);
  if(month===period)add(m.card||st.card,m.kind,m);
 }
 for(const e of data.expenses){
  if(e.linkedMovement||e.status!=='Pagado'||e.date?.slice(0,7)!==period)continue;
  const category=String(e.category||'').trim().toLowerCase();
  if(['impuesto','impuestos'].includes(category))add(null,'Impuesto',e);
  if(['interés','intereses','interes'].includes(category))add(null,'Interés',e);
 }
 return groups;
}
function taxesResults(){
 const groups=monthlyTaxCharges(state,taxesMonth);
 const all=[...groups.values()].flat();
 const total=(rows,kind)=>['ARS','USD'].map(currency=>money(sum(rows.filter(r=>r.kind===kind&&(r.currency||'ARS')===currency).map(r=>r.amount)),currency)).join(' · ');
 const detail=[...groups.entries()].map(([cardId,rows])=>panel(esc(cardId?cname(cardId):'Fuera de tarjeta · pagos registrados'),
  '<div class="tablewrap"><table><thead><tr><th>Fecha del cargo</th><th>Concepto</th><th>Tipo</th><th class="money">Importe</th></tr></thead><tbody>'+
  rows.slice().sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))).map(r=>'<tr><td>'+date(r.date)+'</td><td>'+esc(r.concept)+'</td><td>'+esc(r.kind)+'</td><td class="money">'+money(r.amount,r.currency)+'</td></tr>').join('')+
  '</tbody></table></div>', '', 'Impuestos '+total(rows,'Impuesto')+' · Intereses '+total(rows,'Interés'))).join('');
 return '<div class="metrics monthly-metrics">'+metric('IMPUESTOS',total(all,'Impuesto'),'Total del mes','wallet')+
 metric('INTERESES',total(all,'Interés'),'Total del mes','chart')+'</div>'+
 (detail||empty('Sin impuestos ni intereses para este mes','Los cargos aparecen al cargar los resúmenes.'));
}
function taxesPage(){
 if(!taxesMonth)taxesMonth=today().slice(0,7);
 return head('Impuestos e intereses','Tarjetas por mes de vencimiento. Pagos externos por fecha de pago.')+
 '<div class="toolbar"><label for="taxesMonth">Mes</label><input type="month" id="taxesMonth" value="'+esc(taxesMonth)+'" required></div>'+
 '<div id="taxesResults" aria-live="polite">'+taxesResults()+'</div>';
}
function expensesPage(){return head('Gastos externos','Servicios, impuestos, efectivo, transferencias y otros gastos personales.',button('Agregar gasto','expenseedit','','primary','plus'))+expenseStats()+notice('Los gastos externos no se suman a la deuda de tarjetas. Si un gasto ya aparece en un resumen, vinculalo a su movimiento: quedará visible pero excluido del total externo.','info')+`<div class="toolbar"><div class="searchbox">${icon('search')}<input id="expenseSearch" placeholder="Buscar concepto" aria-label="Buscar gastos"></div><select id="expenseStatus" aria-label="Filtrar estado">${options([['','Todos los estados'],['Pendiente','Pendiente'],['Pagado','Pagado']],'')}</select></div>${panel('Registro de gastos',state.expenses.length?`<div class="tablewrap"><table><thead><tr><th>Concepto</th><th>Fecha / medio</th><th class="money">Importe</th><th>Frecuencia</th><th>Estado</th><th>Conciliación</th><th></th></tr></thead><tbody id="expenseRows">${expenseRows(state.expenses)}</tbody></table></div>`:empty('Todavía no hay gastos externos','Agregá el primer gasto real. No cargamos ejemplos para mezclarlos con tus importes.',button('Registrar primer gasto','expenseedit','','primary','plus')))}`}
function expenseRows(es){return es.map(e=>`<tr><td><b>${esc(e.concept)}</b><small>${esc(e.category)}</small></td><td>${date(e.date)}<small>${esc(e.method)}</small></td><td class="money">${money(e.amount,e.currency)}</td><td>${esc(e.frequency)}<small>${e.frequency==='Mensual'?'Plantilla informativa · no genera gastos automáticamente':''}</small></td><td>${tag(e.status,e.status==='Pagado'?'green':'gold')}</td><td>${e.linkedMovement?tag('Vinculado · excluido','blue'):tag('Gasto externo','gray')}</td><td>${button('Editar','expenseedit',`data-id="${e.id}"`,'small')}</td></tr>`).join('')||'<tr><td colspan="8">Sin resultados.</td></tr>'}
function expenseEdit(id){let e=state.expenses.find(e=>e.id===id)||{id:uid('e'),concept:'',category:'Servicios',amount:0,date:today(),method:'Transferencia',frequency:'Ocasional',status:'Pendiente',linkedMovement:'',note:''};dialogContext={expense:e.id,new:!id};let ms=state.movements.filter(m=>m.amount>0&&!['Interés','Impuesto','Conversión'].includes(m.kind));modal('Gasto externo',`<div class="formgrid">${field('Concepto','concept',e.concept,'text','required maxlength="180"')}${select('Categoría','category',options(['Servicios','Impuestos','Expensas','Préstamos','Otros'].map(x=>[x,x]),e.category))}${moneyfield('Importe','amount',e.amount,'required')}${field('Fecha / vencimiento','date',e.date,'date','required')}${select('Medio','method',options(['Efectivo','Transferencia','Débito bancario','Otro'].map(x=>[x,x]),e.method))}${select('Frecuencia','frequency',options(['Ocasional','Mensual'].map(x=>[x,x]),e.frequency))}${select('Estado','status',options(['Pendiente','Pagado'].map(x=>[x,x]),e.status))}${select('Vincular si ya aparece en tarjeta','linkedMovement',options([['','No aparece en un resumen'],...ms.map(m=>[m.id,cname(m.card)+' · '+m.concept+' · '+money(m.amount,m.currency)])],e.linkedMovement))}${notes(e.note)}</div><p class="footnote">Mensual conserva la recurrencia como dato: esta versión no crea pagos futuros por sí sola. Vincular excluye el importe del total externo.</p>`,`<button type="submit" class="btn primary">Guardar gasto</button>`,'expense')}
function applyFilters(){if(page==='insurance'){let q=document.getElementById('insuranceSearch').value.toLowerCase(),dec=document.getElementById('insuranceDecision').value,ca=document.getElementById('insuranceCard').value,rows=insuranceRecordsForMonth(state,insuranceMonth).filter(i=>(globalThis.SVSmartSearch?.contains((i.name+' '+i.ref).toLowerCase(), q) ?? (i.name+' '+i.ref).toLowerCase().includes(q))&&(!dec||i.decision===dec)&&(!ca||i.card===ca));document.getElementById('insuranceRows').innerHTML=insuranceRows(rows);document.getElementById('insuranceCount').textContent=rows.length+' registros'}if(page==='installments'){document.getElementById('quotaMonthResults').innerHTML=quotaMonthResults(document.getElementById('quotaSearch').value.toLowerCase(),document.getElementById('quotaCard').value)}if(page==='expenses'&&state.expenses.length){let q=document.getElementById('expenseSearch').value.toLowerCase(),s=document.getElementById('expenseStatus').value;document.getElementById('expenseRows').innerHTML=expenseRows(state.expenses.filter(e=>(globalThis.SVSmartSearch?.contains(e.concept.toLowerCase(), q) ?? e.concept.toLowerCase().includes(q))&&(!s||e.status===s)))}}
let saving=false,pdfDispose=null,baseUpdated=false,pdfRequestGeneration=0;
async function original(id){if(!id){toast('No hay un original vinculado');return;}const request=++pdfRequestGeneration,file=await bridge.request('/documentos/'+id,undefined,true);if(!dead&&request===pdfRequestGeneration)await viewPDF(await file.arrayBuffer(),state.documents.find(d=>d.id===id)?.name||'Resumen',id);}
async function viewPDF(bytes,name,documentId){
 ++pdfRequestGeneration;pdfDispose?.();
 const pdfOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
 const d=document.createElement('dialog');d.className='private-pdf-viewer';d.setAttribute('aria-label','Original PDF');d.setAttribute('aria-busy','true');
 d.innerHTML='<div class="modalhead"><h2></h2><button type="button" class="close" aria-label="Cerrar original">×</button></div><div class="modalbody"><p data-pdf-status role="status" aria-live="polite">Cargando original…</p><canvas style="width:100%;height:auto"></canvas></div><div class="modalfoot"><button class="btn" data-prev disabled>Anterior</button><button class="btn" data-next disabled>Siguiente</button><button class="btn" data-retry hidden>Reintentar página</button></div>';
 d.querySelector('h2').textContent=name;document.body.append(d);d.showModal();
 let pdf=null,index=1,disposed=false,busy=false,shown=false,renderTask=null,retryPage=1,loadingFailed=false;
 const life=new AbortController(),prev=d.querySelector('[data-prev]'),next=d.querySelector('[data-next]'),retry=d.querySelector('[data-retry]'),status=d.querySelector('[data-pdf-status]');
 function controls(){d.setAttribute('aria-busy',String(busy));prev.disabled=busy||!pdf||index<=1;next.disabled=busy||!pdf||index>=pdf.numPages;retry.disabled=busy;next.textContent=pdf&&index===pdf.numPages?'Última página':'Siguiente';next.title=pdf&&index===pdf.numPages?'Llegaste a la última página':'';}
 function bounded(task){let timer,abort;const limit=new Promise((_,reject)=>{abort=()=>reject(Object.assign(Error('Visor cerrado'),{name:'AbortError'}));if(life.signal.aborted){abort();return;}life.signal.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>reject(Error('La página demoró demasiado')),20000);});return Promise.race([task,limit]).finally(()=>{clearTimeout(timer);life.signal.removeEventListener('abort',abort);});}
 const downloadButton=document.createElement('button');downloadButton.type='button';downloadButton.className='btn';downloadButton.textContent='Descargar original';downloadButton.onclick=()=>buttonActivity(downloadButton,async()=>{if(documentId){try{await downloadOriginal(documentId);}catch(e){if(!disposed)status.textContent='No se pudo descargar el original. Volvé a intentar.';}return;}const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));urls.add(url);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>{URL.revokeObjectURL(url);urls.delete(url);},1000);});d.querySelector('.modalfoot').append(downloadButton);
 const dispose=()=>{if(disposed)return;disposed=true;life.abort();renderTask?.cancel();Promise.resolve(pdf?.destroy()).catch(()=>{});d.remove();document.body.style.overflow=pdfOverflow;if(pdfDispose===dispose)pdfDispose=null;};
 pdfDispose=dispose;d.querySelector('.close').onclick=dispose;d.addEventListener('cancel',e=>{e.preventDefault();dispose();});
 async function draw(requested){
  if(disposed||dead||busy||!pdf||requested<1||requested>pdf.numPages||requested===index&&shown)return;
  busy=true;retryPage=requested;retry.hidden=true;controls();status.textContent='Cargando página '+requested+'…';
  try{const sheet=await bounded(pdf.getPage(requested));if(disposed||dead)return;const canvas=d.querySelector('canvas'),viewport=sheet.getViewport({scale:1.3});canvas.width=viewport.width;canvas.height=viewport.height;renderTask=sheet.render({canvasContext:canvas.getContext('2d'),viewport});await bounded(renderTask.promise);if(disposed||dead)return;index=requested;shown=true;status.textContent='Página '+index+' de '+pdf.numPages+(index===pdf.numPages?' · Última página':'');}
  catch(error){renderTask?.cancel();if(!disposed&&!dead){status.textContent='No se pudo mostrar la página '+requested+'. Podés reintentar o descargar el original.';retry.hidden=false;}}
  finally{renderTask=null;busy=false;if(!disposed)controls();}
 }
 prev.onclick=()=>buttonActivity(prev,()=>draw(index-1),{managedDisabled:true});next.onclick=()=>buttonActivity(next,()=>draw(index+1),{managedDisabled:true});retry.onclick=()=>buttonActivity(retry,()=>{shown=false;return draw(retryPage);},{managedDisabled:true});
 try{const opening=window.SVPrivateFinancePDF.open(bytes);opening.then(doc=>{if(disposed||loadingFailed)Promise.resolve(doc.destroy()).catch(()=>{});},()=>{});pdf=await bounded(opening);if(disposed||dead){await pdf.destroy();return;}if(!Number.isInteger(pdf.numPages)||pdf.numPages<1)throw Error('PDF sin páginas');await draw(1);}
 catch(error){loadingFailed=true;if(!disposed){d.setAttribute('aria-busy','false');status.textContent='No se pudo mostrar el original. Cerrá y volvé a abrirlo, o descargalo.';prev.disabled=next.disabled=true;}}
}

function storageBadge(){const identity=bridge?.identity?.(),name=String(identity?.name||'Usuario');const label=document.getElementById('personalUserName'),initials=document.getElementById('personalUserInitials');if(label){label.textContent=name;label.title=name;}if(initials)initials.textContent=name.trim().slice(0,2).toUpperCase()||'US';}
function render(){
 if(dead)return;document.getElementById('nav').innerHTML=routes.filter(x=>x[0]!=='help').map(([id,title,ico])=>`<button data-action="go" data-page="${id}" class="${(page===id||page==='statement'&&id==='imports')?'active':''}">${icon(ico)}${esc(title)}</button>`).join('');
 const pages={overview:overviewPage,panorama:panoramaPage,cards:cardsPage,imports:importsPage,insurance:insurancePage,installments:installmentsPage,taxes:taxesPage,expenses:expensesPage,plan:planPage,history:historyPage,help:helpPage,statement:statementPage};
 document.getElementById('app').innerHTML=(pages[page]||overviewPage)();storageBadge();if(page==='plan'&&state.statements.length)recalcPlan();if(scanContext)renderScan();
}
function setNavigation(open){const mobile=matchMedia('(max-width:700px)').matches,side=document.getElementById('sidebar'),layout=document.querySelector('.layout'),toggle=document.querySelector('[data-action="menu"]');side.classList.toggle('open',mobile&&open);layout.classList.toggle('nav-hidden',!mobile&&!open);side.inert=!open;document.body.classList.toggle('nav-open',mobile&&open);document.querySelector('.main').inert=mobile&&open;toggle.setAttribute('aria-expanded',String(open));toggle.setAttribute('aria-label',open?'Ocultar navegación':'Mostrar navegación');document.getElementById('navBackdrop').hidden=!mobile||!open;if(!open)toggle.focus();else if(mobile)side.querySelector('[data-action="navclose"]').focus();}
function toggleNavigation(){const mobile=matchMedia('(max-width:700px)').matches;setNavigation(mobile?!document.getElementById('sidebar').classList.contains('open'):document.querySelector('.layout').classList.contains('nav-hidden'));}
function go(p){if(saving)return;page=p;if(window.matchMedia?.('(max-width:700px)').matches)setNavigation(false);render();window.scrollTo(0,0);}
async function refresh(keepForm=false){const data=await bridge.request();if(dead)return;state=M.hydrate(data.state,data.state.ownerUid);if(keepForm&&(document.getElementById('dialog').open||stage))baseUpdated=true;else if(!keepForm)render();}
async function mutate(type,data){
 if(dead||!bridge)throw Error('El espacio privado está cerrado');
 const candidate={type,data,revision:state.revision};
 if(pendingCommand){if(JSON.stringify({type:pendingCommand.type,data:pendingCommand.data})!==JSON.stringify({type,data}))throw Error('Primero reintentá la operación pendiente sin cambiar el formulario, o actualizá la base para resolverla.');}
 else pendingCommand={id:crypto.randomUUID(),...candidate};
 try{const result=await bridge.request('/guardar',pendingCommand);if(dead)return;state=M.hydrate(result.state,result.state.ownerUid);pendingCommand=null;baseUpdated=false;return result;}
 catch(e){if(e.status===400||e.status===403||e.status===404||e.status===409||e.status===413)pendingCommand=null;throw e;}
}
function currentMonthStatements(period,statements){
 const rows=statements.map(s=>{
  const ars=paid(s),usd=paid(s,'USD');
  const payment=ars||usd?[ars?money(ars):'',usd?money(usd,'USD'):''].filter(Boolean).join(' + '):'Sin abonos registrados';
  const action=button('Registrar pago','payment',`data-id="${esc(s.id)}" aria-label="Registrar pago de ${esc(cname(s.card))}"`,'small ghost');
  return `<tr class="monthly-statement-row" data-action="review" data-id="${esc(s.id)}"><td><button type="button" class="monthly-statement-link" aria-label="Ver liquidación de ${esc(cname(s.card))}, vence ${esc(date(s.due))}">${bankLabel(s.card)}</button></td><td>${date(s.due)}</td><td>${s.nextClose?date(s.nextClose):"Sin dato"}</td><td class="money">${money(s.total)}${s.usd?`<small>+ ${money(s.usd,'USD')}</small>`:''}</td><td class="money">${money(s.minimum,s.minimumCurrency||'ARS')}</td><td class="money ${ars||usd?'green-text':''}">${payment}</td><td>${action}</td></tr>`;
 }).join('');
 const body=rows?`<div class="tablewrap"><table><thead><tr><th>Tarjeta</th><th>Vencimiento</th><th>Próximo cierre</th><th class="money">Saldo del resumen</th><th class="money">Pago mínimo</th><th class="money">Abonado</th><th>Acción</th></tr></thead><tbody>${rows}</tbody></table></div>`:
  '<div class="panelbody dim">Todavía no hay liquidaciones cargadas con vencimiento este mes.</div>';
 return panel(`Liquidaciones con vencimiento en ${month(period)}`,body);
}

function overviewPage(){
 const period=today().slice(0,7);
 const statements=state.statements.filter(s=>s.due?.slice(0,7)===period)
  .sort((a,b)=>a.due.localeCompare(b.due)||cname(a.card).localeCompare(cname(b.card),'es-AR'));
 const total=statements.some(s=>s.total==null)?null:sum(statements.map(s=>s.total));
 const totalUSD=sum(statements.map(s=>s.usd||0));
 const paidARS=sum(statements.map(s=>paid(s)));
 const paidUSD=sum(statements.map(s=>paid(s,'USD')));
 const unpaid=statements.filter(s=>!paid(s)&&!paid(s,'USD')).length;
 return head('Resumen','Liquidaciones del mes según su fecha de vencimiento.')+
  `<div class="metrics">${metric('TOTAL DE LIQUIDACIONES',money(total),money(totalUSD,'USD'),'file','mainmetric')}${metric('ABONADO A LA FECHA',money(paidARS),money(paidUSD,'USD'),'check')}${metric('LIQUIDACIONES CARGADAS',statements.length,'','cards')}${metric('SIN ABONOS REGISTRADOS',unpaid,'','wallet')}</div>`+
  currentMonthStatements(period,statements)+overviewImportArea(!state.cards.length);
}

function debtEstimateHelp(){
 const unknown=state.cards.filter(c=>!latest(c.id)).length;
 return 'Solo utiliza el último resumen de cada tarjeta y los registros posteriores asignados. '+
  (unknown?`${unknown} tarjeta(s) sin resumen: saldo desconocido, fuera del total. `:'')+
  'ARS y USD se mantienen separados.';
}

function panoramaPage(){
 const st=state.cards.map(c=>latest(c.id)).filter(Boolean);
 const totals=(items,c)=>sum(items.filter(x=>(x.currency||'ARS')===c).map(x=>x.amount));
 const insurance=insuranceMonthMovements(state,today().slice(0,7)).filter(x=>x.confirmed).map(x=>x.movement),nextMonth=shift(today().slice(0,7),1),minimumFor=c=>{const list=st.filter(s=>s.minimumCurrency===c);return list.some(s=>s.minimum==null)?null:sum(list.map(s=>s.minimum));},releaseFor=c=>sum(state.installments.filter(q=>q.status!=='Anulada'&&q.currency===c&&M.quota(q).release===nextMonth).map(q=>q.amount));
 const debtEstimateInfo=`<button type="button" class="btn small ghost" data-action="debt-estimate-help" aria-label="Cómo se calcula la deuda estimada" title="Saldo estimado, pendiente de conciliación. ${esc(debtEstimateHelp())}">ⓘ</button>`;
 return head('Panorama financiero','Deuda estimada, mínimos, seguros y próximos vencimientos.',button('Registrar pago','payment','','','plus'))+
 `<div class="metrics">${metric('DEUDA ESTIMADA ARS',st.length?money(totalDebt()):'Sin resúmenes',(st.length?money(usdDebt(),'USD'):'USD sin resumen')+' · separado, sin pesificar','cards','mainmetric',debtEstimateInfo)}${metric('MÍNIMOS DE RESÚMENES ARS',money(minimumFor('ARS')),money(minimumFor('USD'),'USD')+' · no acreditan pagos','check')}${metric('SEGUROS CONFIRMADOS DEL MES',money(totals(insurance,'ARS')),money(totals(insurance,'USD'),'USD')+' · por vencimiento','shield')}${metric('LIBERACIÓN · '+month(nextMonth,true).toUpperCase(),money(releaseFor('ARS')),money(releaseFor('USD'),'USD')+' · proyección, no efectivo','layers')}</div><div class="grid2">`+
 panel('Cómo se distribuye tu deuda',`<div class="panelbody bars">${st.map(s=>{const value=balance(s);const max=Math.max(1,...st.map(x=>balance(x)||0));return `<div class="barrow"><div>${esc(cname(s.card))}</div><div class="bartrack"><div class="barfill" style="width:${value==null?0:Math.max(0,value)/max*100}%;background:${card(s.card).color}"></div></div><div class="money">${money(value)}</div></div>`;}).join('')||''}</div>`)+
 panel('Tu próxima acción',`<div class="panelbody"><div class="task"><div class="taskicon">${icon('shield')}</div><div><h3>Decidir sobre cada seguro</h3><p>Una decisión no ejecuta una baja ni produce ahorro realizado.</p>${button('Ver seguros','go','data-page="insurance"','small ghost')}</div></div><div class="task"><div class="taskicon">${icon('chart')}</div><div><h3>Comparar escenarios</h3><p>Simulá con tasas y aportes explícitos.</p>${button('Abrir simulador','go','data-page="plan"','small ghost')}</div></div></div>`)+`</div>`+
 panel('Tarjetas bajo control',`<div class="tablewrap"><table><thead><tr><th>Tarjeta</th><th class="money">Saldo PDF ARS</th><th class="money">Pagos ARS</th><th class="money">Estimado ARS</th><th>Fechas</th><th>Política</th><th>Acciones</th></tr></thead><tbody>${debtRows()}</tbody></table></div>`);
}
function cardsPage(){return head('Tarjetas y deudas','El saldo proviene del último resumen pertinente. Los anteriores siguen disponibles.',button('Agregar tarjeta','cardedit','','primary','plus'))+`<div class="cardgrid">${state.cards.map(c=>{const s=latest(c.id);return `<article class="credit"><div class="row"><div style="color:${c.color}">${icon('cards')}</div>${tag(s?'Estimado':'Sin resumen')}</div><h2>${esc(c.bank)}</h2><span class="dim">${esc(c.brand)} ${esc(c.masked||'')}</span><div class="value">${s?money(balance(s)):'Saldo desconocido'}</div><span class="helptext">${s?money(balance(s,'USD'),'USD')+' · cierre '+date(s.close):'No incluido en la deuda'}</span>${s?cycleSummary(s,true):''}<div class="statline"><span>Mínimo ${s?.minimumCurrency||'ARS'}</span><b>${s?money(s.minimum,s.minimumCurrency):'—'}</b></div><div class="statline"><span>TEM ARS</span><b>${s?.tem==null?'No identificada':s.tem+' %'}</b></div><p>${esc(c.policy)}</p><div class="actions">${button('Editar','cardedit',`data-id="${c.id}"`,'small ghost')}${s?button('Detalle','detail',`data-id="${c.id}"`,'small')+button('Pago','payment',`data-id="${s.id}"`,'small ghost'):button('Cargar resumen','upload','','small')}</div></article>`;}).join('')||empty('Todavía no hay tarjetas','Agregá una tarjeta; el saldo permanecerá desconocido hasta cargar su resumen.')}</div>`;}
function overviewImportArea(first){return `<div class="overview-import ${first?'is-first':''}">${first?'<h3>Empezá por tus tarjetas</h3>':''}<button class="dropzone overview-dropzone" id="overviewDropzone" data-action="upload">${icon('upload')}<strong>Arrastrá tus liquidaciones PDF</strong><p>El sistema prepara las tarjetas por vos.</p><small>También podés elegir los archivos acá</small></button><div class="overview-manual"><span>O hacelo a tu manera</span>${button('Cargar tarjeta manualmente','cardedit','','small ghost','plus')}</div></div>`;}
function cardEdit(id){const c=state.cards.find(x=>x.id===id)||{id:crypto.randomUUID(),bank:'',brand:'Visa',masked:'',color:'#dfb767',status:'Activa',policy:'Sin nuevos consumos',note:''};dialogContext={card:c.id};modal('Tarjeta',`<div class="formgrid">${field('Banco o entidad','bank',c.bank,'text','required maxlength="100"')}${field('Marca','brand',c.brand,'text','required maxlength="60"')}${field('Últimos dígitos (opcional)','masked',c.masked,'text','maxlength="8"')}${field('Color','color',c.color,'color')}${select('Estado','status',options(['Activa','Archivada'].map(x=>[x,x]),c.status))}${field('Política','policy',c.policy,'text','maxlength="300"')}${notes(c.note)}</div>`,`<button class="btn primary" type="submit">Guardar tarjeta</button>`,'card');}
function importsPage(){
 const statements=state.statements.slice().sort((a,b)=>
  (b.due||'').localeCompare(a.due||'')||(b.close||'').localeCompare(a.close||'')||cname(a.card).localeCompare(cname(b.card),'es-AR'));
 const rows=statements.map(s=>`<tr><td><strong>${esc(cname(s.card))}</strong><small>${esc(month(s.period))}</small></td><td>${date(s.due)}</td><td class="money">${money(s.total)}${s.usd?`<small>+ ${money(s.usd,'USD')}</small>`:''}</td><td>${button('Ver resumen','review',`data-id="${s.id}"`,'small')}</td></tr>`).join('');
 const pending=state.documents.filter(d=>!state.statements.some(s=>s.file===d.id||Object.values(s.files||{}).includes(d.id)));
 return head('Importar resúmenes','Subí tu PDF. Nosotros ordenamos los datos.',button(importQueue.entries.length?'Agregar PDF':'Seleccionar PDF','upload','','primary','upload'))+pendingReading()+`<div class="grid2">`+
 panel('Cargar un resumen',`<div class="panelbody"><button class="dropzone" id="dropzone" data-action="upload" style="width:100%">${icon('upload')}<strong>Arrastrá tu PDF acá</strong><p>o elegilo desde tu dispositivo</p><small>Hasta 15 MB · escaneo automático</small></button></div>`)+
 queuePanel()+`</div>`+
 panel('Tus resúmenes',`<div class="tablewrap"><table><thead><tr><th>Tarjeta / período</th><th>Vencimiento</th><th class="money">Saldo</th><th></th></tr></thead><tbody>${rows||'<tr><td colspan="4">Todavía no guardaste resúmenes.</td></tr>'}</tbody></table></div>`)+
 (pending.length?panel('PDF pendientes',`<div class="panelbody">${pending.map(d=>`<div class="lineitem"><span>${esc(d.name)}</span>${button('Leer PDF','resume-document',`data-id="${d.id}"`,'small')}</div>`).join('')}</div>`):'');
}

function previewModal(s,newFile=null){stage={statement:structuredClone(s),newFile,saved:!newFile,movements:structuredClone(state.movements.filter(m=>m.statement===s.id&&!m.postClose)),returnPage:page==='overview'?'overview':'imports'};previewRender();}
function returnFromStatement(){
 const origin=stage?.returnPage||'imports',id=stage?.statement?.id;
 go(origin);
 if(origin==='overview'&&id)document.querySelector(`.monthly-statement-row[data-id="${CSS.escape(id)}"] .monthly-statement-link`)?.focus();
}
function previewRender(){page='statement';render();window.scrollTo(0,0);}
function resultChecks(target){
 const s=target.statement,missing=[];
 for(const [key,label]of [['period','período'],['close','cierre'],['due','vencimiento'],['total','saldo en pesos']])if(s[key]===null||s[key]===undefined||s[key]==='')missing.push(label);
 const rows=target.movements.filter(m=>m.currency==='ARS');
 const cents=value=>Math.round(Number(value)*100);
 const mismatch=['ARS','USD'].some(currency=>{const previous=currency==='ARS'?s.previous:s.extracted?.previousUSD?.value,total=currency==='ARS'?s.total:s.usd,movements=target.movements.filter(m=>m.currency===currency);return previous!=null&&total!=null&&movements.every(m=>m.amount!=null)&&cents(previous)+movements.reduce((sum,m)=>sum+cents(m.amount),0)!==cents(total);});
 const selected=target.cardCreated||s.card,needsCard=!selected||selected==='__new_card__'&&!target.proposedCard;
 const duplicate=state.statements.find(x=>x.id!==s.id&&x.card===selected&&x.period===s.period);
 const monthly=!!(!missing.length&&selected&&selected!=='__new_card__'&&M.continuity(state,{...s,card:selected,movements:target.movements}).some(l=>!l.selected));return {missing,mismatch,needsCard,duplicate,monthly,blocked:!!(missing.length||mismatch||needsCard||duplicate||monthly)};
}
function resultBlockReason(target){
 const checks=resultChecks(target);
 if(checks.missing.length)return 'Falta reconocer '+checks.missing.join(', ')+'.';
 if(checks.needsCard)return 'Elegí la tarjeta de este resumen.';
 if(checks.duplicate)return 'Este período ya está guardado. Abrí el resultado para revisarlo.';
 if(checks.monthly)return 'Elegí la continuidad de los seguros y cuotas antes de guardar.';
 if(checks.mismatch)return 'El saldo no coincide con los movimientos. Revisá el PDF original.';
 return '';
}
function categoryAction(m){return M.canClassify(m)?button(esc(m.category||(M.suggestCategory(m)?'Seguro sugerido':'Clasificar')),'movementcategory',`data-id="${esc(m.id)}" aria-label="Clasificar ${esc(m.concept)}"`,'small ghost'+(!m.category&&M.suggestCategory(m)?' category-suggested':''),'edit'):'—';}
function readingCorrectionModal(id){
 if(!stage||stage.saved||!stage.newFile)return;
 const m=stage.movements.find(m=>m.id===id);if(!m)return;
 dialogContext={readingMovement:id,readingTarget:stage};
 modal('Corregir lectura',`<p><b>${esc(m.concept)}</b> · ${date(m.date)}</p><div class="formgrid">${moneyfield('Importe con signo','amount',m.amount,'required')}${select('Moneda','currency',options([['ARS','ARS'],['USD','USD']],m.currency))}</div><p class="helptext">Compará con el PDF original. Se aplica sólo a esta lectura; todavía no se guarda el resumen.</p>`, '<button type="submit" class="btn primary">Aplicar a la lectura</button>','readingcorrection');
}
function readingCorrections(){
 if(!stage||stage.saved||!stage.newFile)return '';
 return `<details><summary>Corregir lectura</summary><div class="panelbody">${stage.movements.map(m=>`<div class="lineitem"><div><b>${esc(m.concept)}</b><small>${money(m.amount,m.currency)} · ${date(m.date)}</small></div>${button('Corregir','readingcorrection',`data-id="${esc(m.id)}" aria-label="Corregir ${esc(m.concept)}"`,'small ghost','edit')}</div>`).join('')}</div></details>`;
}
function calendarCorrection(target){
 if(!target?.saved||!window.SVPrivateFinancePDF?.calendar)return null;
 const s=target.statement,fields={...s.extracted};
 if(!s.file||!s.extracted?.close?.original)return null;
 for(const key of ['period','close','due'])if(s[key])fields[key]={...fields[key],value:s[key],original:fields[key]?.original||'',page:fields[key]?.page||1};
 let corrected;try{corrected=window.SVPrivateFinancePDF.calendar({fields,movements:target.movements});}catch(_){return null;}
 return ['period','close','due'].some(key=>corrected.fields[key]?.value!==s[key])?corrected:null;
}
async function correctSavedCalendar(){
 const corrected=calendarCorrection(stage);if(!corrected)return;
 // Reutiliza los mismos IDs: el guardado conserva versiones, pagos y vínculos.
 for(const m of stage.movements){const q=state.installments.find(q=>q.movement===m.id);if(q&&(q.current!==m.current||q.total!==m.total||q.amount!==Math.abs(m.amount)))throw Error('Esta compra tiene cuotas corregidas manualmente. Revisalas antes de cambiar el año.');}
 stage.statement={...stage.statement,extracted:corrected.fields,reconciliation:'Corrección del año según el ciclo del resumen, autorizada por el titular.'};
 for(const key of ['period','close','due'])if(corrected.fields[key])stage.statement[key]=corrected.fields[key].value;
 stage.movements=corrected.movements;stage.saved=false;
 await saveResult();
}
function resultCycle(s){return `<div class="pdf-result-period"><span>Próximo cierre: <b>${date(s.nextClose)}</b></span><span>Vencimiento próximo ciclo: <b>${date(s.nextDue)}</b></span></div>`;}
function statementPage(){
 if(!stage)return importsPage();
 const s=stage.statement,checks=resultChecks(stage),c=card(stage.cardCreated||s.card),bank=c?.bank||stage.proposedCard?.bank||s.extracted?.bank?.value||'',brand=c?.brand||stage.proposedCard?.brand||s.extracted?.brand?.value||'';
 const title=[bank,brand].filter(Boolean).join(' ')||'Resumen de tarjeta',filename=stage.newFile?.name||state.documents.find(d=>d.id===s.file)?.name||'',purchases=stage.movements.filter(m=>['Consumo','Cuota','Seguro','Débito a confirmar'].includes(m.kind)),consumed=currency=>sum(purchases.filter(m=>m.currency===currency).map(m=>m.amount));
 const warning=checks.missing.length?'No se reconoció '+checks.missing.join(', ')+'. Volvé a escanear el documento.':checks.mismatch?'El saldo no coincide con los movimientos. Compará el PDF original y usá Corregir lectura si el importe o la moneda se leyó mal.':'';
 const needsCard=checks.needsCard?`<div class="pdf-card-choice">${select('¿A qué tarjeta pertenece?', 'resultCard',cardOptions(s.card))}</div>`:'';
 const rows=stage.movements.map(m=>`<tr><td class="pdf-result-date" data-label="Fecha">${m.date?esc(m.date.slice(8,10)+'/'+m.date.slice(5,7)):'—'}</td><td class="pdf-result-concept"><strong>${esc(m.concept)}</strong>${m.current&&m.total?`<small class="pdf-mobile-quota">Cuota ${m.current} de ${m.total}</small>`:''}${['Consumo','Cuota'].includes(m.kind)?'':`<small>${esc(m.kind==='Pago del período anterior'?'Pago anterior':m.kind)}</small>`}</td><td data-label="Cuotas">${m.current&&m.total?esc(m.current+' / '+m.total):'—'}</td><td class="money ${m.currency==='ARS'?'':'pdf-no-amount'}" data-label="ARS">${m.currency==='ARS'?money(m.amount):'—'}</td><td class="money ${m.currency==='USD'?'':'pdf-no-amount'}" data-label="USD">${m.currency==='USD'?money(m.amount,'USD'):'—'}</td><td class="actions-col pdf-result-category" data-label="Categoría">${categoryAction(m)}</td></tr>`).join('');
 return `<div class="pdf-result"><div class="pdf-result-back">${button('Volver','resultback','','ghost','arrow-left')}</div>${head(esc(title),[s.period?esc(month(s.period)):'Período no reconocido',esc(filename)].filter(Boolean).join(' · '),(stage.newFile?.bytes||s.file?button('Ver PDF original','previeworiginal','','ghost','file'):'')+tag(stage.saved?'Guardado':'Lectura lista',stage.saved?'green':'gold'))}
  ${needsCard}${warning?notice(esc(warning),'pdf-result-warning'):''}
  ${checks.duplicate?notice('Ya hay un resumen guardado para este período. '+button('Usar como revisión','revisionresult',`data-id="${esc(checks.duplicate.id)}"`,'small'),'pdf-result-warning'):''}
  <div class="pdf-result-totals"><article><span>Saldo a pagar · ARS</span><strong>${money(s.total)}</strong>${s.usd?`<small>+ ${money(s.usd,'USD')} en dólares</small>`:''}</article><article><span>Pago mínimo · ${esc(s.minimumCurrency||'ARS')}</span><strong>${money(s.minimum,s.minimumCurrency||'ARS')}</strong></article><article><span>Vencimiento</span><strong>${date(s.due)}</strong></article></div>
  <div class="pdf-result-period"><span>Cierre: <b>${date(s.close)}</b></span>${purchases.length?`<span>Consumos: <b>${money(consumed('ARS'))}${consumed('USD')?' + '+money(consumed('USD'),'USD'):''}</b></span>`:''}</div>
  ${resultCycle(s)}${monthlyReview()}${panel('Movimientos',`<div class="tablewrap pdf-result-table"><table><thead><tr><th>Fecha</th><th>Detalle</th><th>Cuotas</th><th class="money">ARS</th><th class="money">USD</th><th class="actions-col">Categoría</th></tr></thead><tbody>${rows||'<tr><td colspan="6">No se reconocieron movimientos.</td></tr>'}</tbody></table></div>`)}
  ${readingCorrections()}${stage.informationalMovements?.length?`<details><summary>Avisos del PDF · no suman al saldo</summary><div class="panelbody">${stage.informationalMovements.map(m=>`<p>${esc(m.concept)} · ${money(m.amount,m.currency)}</p>`).join('')}</div></details>`:''}
  <div id="resultError" class="error" role="alert"></div>
  ${!stage.saved&&checks.blocked?`<p class="pdf-save-reason" role="status">${esc(resultBlockReason(stage))}</p>`:''}
  <div class="pdf-result-actions"><div>${stage.saved&&calendarCorrection(stage)?button('Corregir año a '+calendarCorrection(stage).fields.period.value.slice(0,4),'correctcalendar','','ghost'):''}${!stage.saved?button('Volver a escanear','analyzepdf','','ghost'):''}${!stage.saved?button(saving?'Guardando…':'Guardar resumen','saveresult',(checks.blocked||saving?'disabled ':'')+(saving?'aria-busy="true"':''),'primary','check'):''}</div></div>
 </div>`;
}
function pendingReading(){return stage&&!stage.saved&&!scanContext&&!importQueue.entries.some(e=>e.result===stage)?panel('Resumen pendiente de guardar',`<div class="panelbody pdf-pending"><span>${esc(stage.newFile?.name||'Lectura del PDF')}</span><div class="actions">${button('Ver resultado','openresult','','primary')}${button('Descartar lectura','discardreading','','ghost')}</div></div>`):'';}
function pdfCardMatches(bank,brand){
 const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,''),entity=s=>norm(s).replace(/^banco/,''),network=s=>/^master(?:card)?(?:gold|platinum|black|standard|internacional)?$/.test(norm(s))?'mastercard':/^visa(?:gold|platinum|signature|classic|internacional)?$/.test(norm(s))?'visa':norm(s);
 return state.cards.filter(c=>entity(c.bank)===entity(bank)&&network(c.brand)===network(brand));
}
function monthlyLinks(){return M.continuity(state,{...stage.statement,card:stage.cardCreated||stage.statement.card,movements:stage.movements});}
function monthlyReview(){if(stage.saved)return '';const links=monthlyLinks();if(!links.length)return '';return panel('Continuidad entre meses',`<div class="panelbody monthly-continuity"><p>Conservá la misma ficha si es el mismo seguro o compra. Si es otro, elegí nuevo.</p>${links.map(l=>{const m=stage.movements.find(m=>m.id===l.movement);return `<div class="lineitem"><div><b>${esc(m.concept)}</b><small>${l.automatic?'Coincide con un registro anterior':l.options.length?'Revisá cuál corresponde':'Primer registro'}</small></div><select aria-label="Continuidad de ${esc(m.concept)}" data-monthly-movement="${esc(m.id)}" data-monthly-type="${l.type}">${options([...(l.locked?[]:[['','Elegir registro'],['new',l.type==='insurance'?'Es otro seguro':'Es otra compra']]),...l.options.map(i=>[i.id,i.name])],l.selected)}</select></div>`;}).join('')}</div>`);}
function readReview(){const s=structuredClone(stage.statement);if(stage.readingCorrections?.length)s.reconciliation=[s.reconciliation,...stage.readingCorrections.map(c=>{const m=stage.movements.find(m=>m.id===c.id);return 'Lectura corregida: '+(m?.concept||'Movimiento')+' · '+money(c.before.amount,c.before.currency)+' → '+money(c.after.amount,c.after.currency);})].filter(Boolean).join('\n');if((s.reconciliation||'').length>1000)throw Error('Hay demasiadas correcciones. Revisá la lectura antes de confirmar.');return {...s,card:stage.cardCreated||s.card,movements:structuredClone(stage.movements),reviewed:true};}
function useAsRevision(id){
 const existing=state.statements.find(s=>s.id===id);if(!existing||!stage||stage.saved)return;
 const original=state.movements.filter(m=>m.statement===id&&!m.postClose),remaining=original.slice();
 stage.statement.id=id;stage.statement.file=existing.file;stage.statement.reconciliation=existing.reconciliation||'';
 stage.movements=stage.movements.map(m=>{const index=remaining.findIndex(x=>['date','concept','currency','amount','kind','current','total'].every(k=>(x[k]??null)===(m[k]??null)));const previous=index<0?null:remaining.splice(index,1)[0];return {...m,id:previous?.id||m.id,statement:id,ref:previous?.ref||m.ref||''};});
 stage.movements.push(...remaining);previewRender();
}
async function saveResult(){
 if(!stage||stage.saved||saving)return;
 if(aiController){toast('Este resumen todavía se está leyendo. Esperá a que termine.');return;}
 const target=stage;if(resultChecks(target).blocked){toast(resultBlockReason(target));return;}
 delete target.saveError;
 saving=true;render();
 try{
  const data=readReview();
  if(data.card==='__new_card__'){
   if(!target.proposedCard)throw Error('No se reconoció la tarjeta del resumen.');
   if(!target.cardCreated){const matches=pdfCardMatches(target.proposedCard.bank,target.proposedCard.brand);if(matches.length>1)throw Error('Hay más de una tarjeta de ese banco y marca. Elegí cuál corresponde.');if(matches.length===1)target.cardCreated=matches[0].id;else{const id=crypto.randomUUID();await mutate('card-save',{id,bank:target.proposedCard.bank,brand:target.proposedCard.brand,masked:'',color:'#dfb767',status:'Activa',policy:'Sin nuevos consumos',note:'Creada al revisar un PDF.'});if(dead||stage!==target)return;target.cardCreated=id;}}
   data.card=target.cardCreated;
  }
  if(M.continuity(state,data).some(l=>!l.selected))throw Error('Revisá la continuidad de los seguros y cuotas antes de guardar.');
  if(target.newFile&&!target.uploaded){const result=await bridge.request('/documentos',{name:target.newFile.name,data:base64(target.newFile.bytes)});if(dead||stage!==target)return;state=M.hydrate(result.state,result.state.ownerUid);target.uploaded=result.document.id;}
  if(target.uploaded)data.file=target.uploaded;
  await mutate('statement-save',data);if(dead||stage!==target)return;
  target.saved=true;target.statement=structuredClone(state.statements.find(s=>s.id===data.id));target.movements=structuredClone(state.movements.filter(m=>m.statement===data.id&&!m.postClose));render();toast('Resumen guardado.');

 }catch(e){if(!dead&&stage===target){target.saveError=e.message;if(page==='imports')toast('No se pudo guardar este resumen: '+e.message);else showError(e);}}finally{saving=false;if(!dead&&stage===target){if(page==='imports')render();else{const b=document.querySelector('[data-action="saveresult"]');if(b){b.disabled=resultChecks(target).blocked;b.removeAttribute('aria-busy');b.textContent='Guardar resumen';}}}}
}
async function saveQueuedResult(id){
 const entry=importQueue.entries.find(e=>e.id===id);
 if(!entry||entry.status!=='ready'||!entry.result||entry.result.saved||saving)return;
 stage=entry.result;page='imports';await saveResult();
}

function renderScan(){
 const zone=document.getElementById('dropzone');if(!zone||!scanContext)return;
 const failed=!!scanContext.error;
 zone.outerHTML=`<section id="dropzone" class="pdfscan ${failed?'pdfscan-error':''}" tabindex="-1" aria-label="Escaneo del documento" aria-busy="${!failed}">
  <div class="pdfscan-art" aria-hidden="true"><div class="pdfscan-sheet"><span></span><span></span><span></span><span></span><span></span></div><div class="pdfscan-beam"></div><i class="pdfscan-corner"></i></div>
  <div role="${failed?'alert':'status'}" aria-live="polite"><h3>${failed?'No pudimos completar el escaneo':'Escaneando documento'}</h3><p>${failed?'Podés reintentar sin volver a cargar el PDF.':'Estamos leyendo los datos y ordenando los movimientos.'}</p></div>
  <span class="pdfscan-filename">${esc(scanContext.name)}</span>
  ${failed?`<p class="error">${esc(scanContext.error)}</p><div class="quick">${stage?.newFile&&!stage.newFile.bytes?'':button('Reintentar','analyzepdf','','primary')}</div>`:'<div class="pdfscan-progress" aria-hidden="true"><span></span></div><small>Podés abrir cada archivo cuando esté listo.</small>'}
  ${button('Cancelar','cancelpdfai','','ghost')}
 </section>`;

}
function queuePanel(){
 const entries=importQueue.entries.filter(e=>!e.result?.ignoredDuplicate);
 if(!entries.length)return panel('Así de simple','<div class="panelbody pdf-import-guide"><p><b>1. Subí tus PDF</b></p><p><b>2. Esperá el escaneo</b></p><p><b>3. Abrí cada resultado y guardá</b></p></div>');
 const labels={waiting:'En espera',reading:'Leyendo…',ready:'Listo para guardar',error:'No se pudo leer',cancelled:'Cancelado'};
 const rows=entries.map(e=>{
  const ready=e.status==='ready'&&e.result,saved=ready&&e.result.saved,reason=ready&&!saved?resultBlockReason(e.result):'',active=saving&&e.result===stage;
  const attrs='data-id="'+e.id+'"'+(saving?' disabled':'');
  let actions=ready?button(reason?'Revisar':'Abrir','queue-open',attrs,'small'):['error','cancelled'].includes(e.status)?button('Reintentar','queue-retry',attrs,'small'):button('Cancelar','queue-cancel',attrs,'small ghost');
  if(ready&&!saved&&!reason)actions+=button(active?'Guardando…':e.result?.saveError?'Reintentar':'Guardar','queue-save',attrs+(active?' aria-busy="true"':''),'small primary');
  if(['ready','error','cancelled'].includes(e.status))actions+=button('Quitar','queue-remove',attrs,'small ghost');
  const hint=active?'Guardando…':saved?'Guardado':e.result?.saveError?'No se pudo guardar':reason?'Necesita revisión':labels[e.status];
  return '<article class="pdf-queue-item is-'+e.status+'"><div class="pdf-queue-symbol" aria-hidden="true">'+(active||e.status==='reading'?'<span class="pdf-queue-spinner"></span>':e.status==='ready'?icon('check'):icon('file'))+'</div><div class="pdf-queue-copy"><b>'+esc(e.name)+'</b><small>'+esc(hint)+'</small>'+(reason?'<small class="error">'+esc(reason)+'</small>':'')+((e.result?.saveError||e.status==='error')?'<small class="error">'+esc(e.result?.saveError||e.error)+'</small>':'')+'</div><div class="pdf-queue-actions">'+actions+'</div></article>';
 }).join('');
 return panel('Tus archivos','<div class="panelbody pdf-queue" aria-label="Cola de PDF"><p class="helptext">'+entries.filter(e=>e.status==='ready').length+' de '+entries.length+' listos · cada archivo se guarda por separado</p>'+rows+'</div>');
}
function queueChanged(){
 const reading=importQueue.entries.find(e=>e.status==='reading');scanContext=reading?{id:reading.id,name:reading.name}:null;
 if(!dead&&page==='imports')render();
}
function ensureReading(signal){if(dead||signal.aborted)throw Object.assign(Error('Lectura cancelada'),{name:'AbortError'});}
function cancelScan(){
 aiController?.abort();aiController=null;importQueue.cancelPending();scanContext=null;
 if(!dead){page='imports';render();toast('Se cancelaron las lecturas pendientes. Los resultados listos se conservan.');}
}
async function processFiles(files){
 if(dead||!files.length)return;if(document.getElementById('dialog').open){toast('Cerrá el formulario antes de agregar archivos.');return;}
 const switching=page!=='imports';page='imports';
 try{
  const done=importQueue.add(files);if(switching)window.scrollTo?.(0,0);
  const completed=await done;if(dead)return;
  const duplicates=completed.filter(e=>e.result?.ignoredDuplicate);
  for(const entry of duplicates)importQueue.remove(entry.id);
  if(duplicates.length===1)toast('PDF omitido porque '+(duplicates[0].result.ignoredDuplicate==='saved'?'ya está guardado.':'ya está en la cola.'));
  if(duplicates.length>1)toast(`Se omitieron ${duplicates.length} PDF duplicados.`);
 }catch(e){toast(e.message);}
 if(!dead&&page==='imports')render();
}
async function readQueuedFile(entry,signal){
 const f=entry.file;ensureReading(signal);
 if(f.size>15*1024*1024)throw Error('El PDF supera 15 MB');
 const bytes=await f.arrayBuffer();ensureReading(signal);
 if(new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw Error('El archivo no es un PDF válido.');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');ensureReading(signal);
 const duplicate=!entry.rescan&&importQueue.entries.find(e=>e!==entry&&e.status==='ready'&&e.result?.hash===hash);
 if(duplicate)return {ignoredDuplicate:'queued'};
 const existingDocument=state.documents.find(d=>d.sha256===hash),existingStatement=existingDocument&&state.statements.find(s=>s.file===existingDocument.id||Object.values(s.files||{}).includes(existingDocument.id));
 if(existingStatement&&!entry.rescan)return {ignoredDuplicate:'saved'};
 entry.rescan=false;
 const target=entry.result||{statement:{id:crypto.randomUUID(),card:'',period:'',close:'',due:'',previous:null,total:null,usd:null,minimum:null,tem:null,file:null,source:'PDF + revisión manual',extracted:{}},movements:[]};
 target.hash=hash;target.newFile={name:f.name,bytes,hash};target.uploaded=existingDocument?.id||null;
 await analyzePDFTarget(target,bytes,signal);return target;
}
async function analyzePDFTarget(target,bytes,signal){
 ensureReading(signal);if(!bridge?.analyzePDF)throw Error('Actualizá SisVentas para habilitar el escaneo.');
 const review={...target.statement,movements:target.movements.slice()},preserveReviewed=target.saved||target.statement.reviewed;target.saved=false;
  const evidenceTask=window.SVPrivateFinancePDF?.extract?Promise.resolve().then(()=>window.SVPrivateFinancePDF.extract(bytes)).catch(()=>null):Promise.resolve(null);
  const reading=await bridge.analyzePDF(base64(bytes),signal);
  const evidence=await evidenceTask;
  const checked=window.SVPrivateFinancePDF?.reconcileEvidence?window.SVPrivateFinancePDF.reconcileEvidence(reading,evidence?.statementEvidence):reading;
  const withCycle=window.SVPrivateFinancePDF?.mergeCycleEvidence?window.SVPrivateFinancePDF.mergeCycleEvidence(checked,evidence?.cycleEvidence):checked;
  const dated=window.SVPrivateFinancePDF?.calendar?window.SVPrivateFinancePDF.calendar(withCycle):withCycle;
  const result=window.SVPrivateFinancePDF?.classifyAutomaticDebits?window.SVPrivateFinancePDF.classifyAutomaticDebits(dated,evidence?.automaticDebits||[]):dated;
  ensureReading(signal);
  target.informationalMovements=structuredClone(result.informationalMovements||[]);
  target.statement={...review,source:'PDF + revisión manual',extracted:{...result.fields}};delete target.statement.movements;
  for(const [key,field]of Object.entries(result.fields))if(['previous','total','usd','minimum','minimumCurrency','close','due','nextClose','nextDue','period','tem','tna','cft'].includes(key))target.statement[key]=field.value;
  const bank=result.fields.bank?.value,brand=result.fields.brand?.value;
  if((!review.card||review.card==='__new_card__')&&bank&&brand){const matches=pdfCardMatches(bank,brand);if(matches.length===1){target.statement.card=matches[0].id;delete target.proposedCard;}else if(!matches.length){target.proposedCard={bank,brand};target.statement.card='__new_card__';}else{target.statement.card='';delete target.proposedCard;}}
  const same=(a,b)=>['date','concept','currency','amount','kind','current','total'].every(k=>(a[k]??null)===(b[k]??null));
  const remaining=review.movements.slice();target.movements=result.movements.map(m=>{let index=remaining.findIndex(old=>same(old,m));if(index<0&&m.kind==='Débito a confirmar'&&m.classificationSource){const candidates=remaining.map((old,i)=>old.kind==='Consumo'&&same({...old,kind:m.kind},m)?i:-1).filter(i=>i>=0);if(candidates.length===1&&result.movements.filter(other=>same(other,m)).length===1)index=candidates[0];}const old=index<0?null:remaining.splice(index,1)[0];return {...m,id:old?.id||crypto.randomUUID(),statement:target.statement.id,ref:old?.ref||m.ref||'',category:old?.category||m.category||''};});
  // Una segunda lectura nunca elimina movimientos previamente revisados.
  const retained=remaining.filter(m=>preserveReviewed||m.ref||m.origin!=='PDF');target.movements.push(...retained);target.warnings=[...result.warnings,...(retained.length?['Se conservaron '+retained.length+' movimientos anteriores sin coincidencia exacta. Revisá posibles duplicados antes de guardar.']:[])];
}
async function analyzeStagePDF(){
 if(!stage||dead||aiController)return;
 const queued=importQueue.entries.find(e=>e.result===stage);
 if(queued){queued.rescan=true;page='imports';await importQueue.retry(queued.id);return;}
 const target=stage,controller=new AbortController();aiController=controller;
 try{const bytes=target.newFile?.bytes||await(await bridge.request('/documentos/'+target.statement.file,undefined,true)).arrayBuffer();await analyzePDFTarget(target,bytes,controller.signal);if(!dead&&stage===target)previewRender();}
 catch(e){if(!dead&&!controller.signal.aborted)toast('No se pudo completar la lectura. Volvé a intentar.');}
 finally{if(aiController===controller)aiController=null;}
}

function base64(bytes){let value='';const array=new Uint8Array(bytes);for(let i=0;i<array.length;i+=8192)value+=String.fromCharCode(...array.subarray(i,i+8192));return btoa(value);}
async function downloadOriginal(id){if(!id){toast('Este resumen no tiene original vinculado');return;}const blob=await bridge.request('/documentos/'+id,undefined,true);if(dead)return;const url=URL.createObjectURL(blob);urls.add(url);const a=document.createElement('a');a.href=url;a.download=state.documents.find(d=>d.id===id)?.name||'resumen.pdf';a.click();setTimeout(()=>{URL.revokeObjectURL(url);urls.delete(url);},60000);}
function paymentTable(ps){return `<div class="tablewrap"><table><thead><tr><th>Fecha / estado</th><th>Tipo / origen</th><th class="money">Importe</th><th>Nota</th><th>Acciones</th></tr></thead><tbody>${ps.map(p=>`<tr><td>${date(p.date)}<small>${esc(p.status)}</small></td><td>${esc(p.type)}<small>${esc(p.origin)}</small></td><td class="money">${money(p.bankReversal?.grossAmount??p.amount,p.currency)}${p.bankReversal?`<small>Reversión bancaria · ${date(p.bankReversal.date)} · ${money(p.bankReversal.amount,p.currency)}</small>`:''}</td><td>${esc(p.note)}</td><td>${p.status==='Anulado'?'Anulación conservada':(p.initial?button('Completar','editpay',`data-id="${p.id}"`,'small'):'')+button('Anular','voidpay',`data-id="${p.id}"`,'small danger')}</td></tr>`).join('')||'<tr><td colspan="5">Sin pagos registrados.</td></tr>'}</tbody></table></div>`;}
function paymentModal(sid){const s=state.statements.find(s=>s.id===sid)||state.statements[0];if(!s){toast('Cargá primero un resumen.');return;}dialogContext={entity:crypto.randomUUID()};modal('Registrar pago',notice('Registra un pago; no envía dinero. No cargues pagos que ya forman parte del saldo al cierre.','info')+`<div class="formgrid">${select('Resumen','statement',options(state.statements.map(x=>[x.id,x.due?cname(x.card)+' · vence '+date(x.due):sname(x)]),s.id))}${select('Tipo','type',options(['Mínimo','Parcial','Extraordinario','Total'].map(x=>[x,x]),'Parcial'))}${field('Fecha real','date',today(),'date')}${select('Moneda','currency',options([['ARS','ARS'],['USD','USD']],'ARS'))}${moneyfield('Importe','amount',null,'required')}${select('Procedencia','declared',options([['no','Pago informado con fecha'],['yes','Mínimo inicial declarado sin fecha']],'no'))}${notes()}${notes('','reconciliation')}<details class="full"><summary>Registrar reversión bancaria</summary><div class="formgrid">${field('Fecha de la reversión','reversalDate','','date')}${moneyfield('Importe revertido','reversalAmount')}</div></details><div class="full" id="paymentHint"></div></div>`,`<button type="submit" class="btn primary">Guardar pago</button>`,'payment');paymentHint();}
function expenseStats(){const ex=state.expenses.filter(e=>!e.linkedMovement),sumFor=(c,status)=>sum(ex.filter(e=>e.currency===c&&(!status||e.status===status)).map(e=>e.amount));return `<div class="metrics">${metric('EXTERNOS ARS',money(sumFor('ARS')),'Sin incluir vínculos a tarjetas','wallet')}${metric('EXTERNOS USD',money(sumFor('USD'),'USD'),'Sin pesificar','wallet')}${metric('PENDIENTES ARS',money(sumFor('ARS','Pendiente')),'Pagarlos no reduce una tarjeta','calendar')}${metric('VINCULADOS',String(state.expenses.filter(e=>e.linkedMovement).length),'Excluidos para evitar duplicación','layers')}</div>`;}
function planPage(){const available=state.cards.filter(c=>latest(c.id)&&balance(latest(c.id))!=null);if(!available.length)return head('Plan de cancelación','Simulaciones independientes de pagos reales.')+empty('Primero necesitás un resumen con saldo conocido','La tasa y el aporte mensual se completan de forma explícita.');return head('Plan de cancelación','Guardá versiones sin modificar pagos ni saldos.',tag('SIMULACIÓN','gold'))+notice('Proyección parcial ARS: otras tarjetas constantes. No determina capital amortizado ni predice tasas, impuestos o nuevos consumos.','info')+`<div class="grid2">`+panel('Armá tu escenario',`<div class="panelbody"><form id="planForm"><div class="formgrid">${select('Tarjeta objetivo','card',options(available.map(c=>[c.id,cname(c.id)]),available[0].id))}${moneyfield('Extraordinario ARS','extra',0,'required')}${field('TEM mensual (%)','rate','','text','inputmode="decimal"')}${field('TEA de financiación del resumen (%)','annualRate','','text','inputmode="decimal" placeholder="Opcional, para calcular la TEM"')}${field('Aporte mensual total ARS (incluye mínimo)','monthly','','text','inputmode="decimal" placeholder="Opcional"')}${select('Prioridad','strategy',options([['accessible','Menor saldo, luego mayor TEM'],['rate','Mayor TEM, luego menor saldo']],'accessible'))}${field('Nombre de esta versión','name','','text','maxlength="100"')}</div><div id="rateSource" class="editnote"></div><button class="btn primary" type="submit">Guardar escenario</button><div id="planError" class="error"></div></form></div>`)+panel('Resultado del extraordinario','<div class="panelbody" id="planResults"></div>')+`</div>`+panel('Evolución simulada','<div class="panelbody" id="planChart"></div>')+panel('Versiones guardadas',`<div class="panelbody">${state.strategies.map(x=>`<div class="lineitem"><div><b>${esc(x.name)}</b><small>${esc(cname(x.card))} · base ${money(x.base)} · TEM ${x.rate==null?'desconocida':x.rate+' %'}</small><small>${esc(x.assumptions)}</small></div><div>${money(x.extra)}${button('Cargar con base actual','loadplan',`data-id="${x.id}"`,'small')}</div></div>`).join('')||'<p class="dim">Sin escenarios guardados.</p>'}</div>`);}
function updateRateSource(origin){const f=document.getElementById('planForm'),note=document.getElementById('rateSource');if(!f||!note)return;if(origin)f.dataset.rateOrigin=origin;const value=f.elements.rate.value.trim();if(!value){note.textContent=f.dataset.rateOrigin==='pdfPending'?'Buscando la TEA de financiación en el PDF…':'Tasa desconocida: no la reemplazamos por cero.';return;}try{M.rate(value);}catch(_){note.textContent='Revisá la TEM ingresada para este escenario.';return;}note.textContent=f.dataset.rateOrigin==='tea'?'TEM calculada desde la TEA de financiación del resumen · solo para esta simulación.':f.dataset.rateOrigin==='statement'?'TEM del resumen; podés cambiarla para este escenario.':'Tasa ingresada para este escenario; no modifica el resumen';}
function monthlyRateFromAnnual(value){
 const text=String(value).trim();
 if(!/^\d+(?:[.,]\d+)?$/.test(text))return null;
 const annual=Number(text.replace(',','.'));
 const monthly=100*Math.expm1(Math.log1p(annual/100)/12);
 return Number.isFinite(monthly)&&monthly<=100?Math.round(monthly*100)/100:null;
}
let planRateRequest=0;
function setRate(){
 const f=document.getElementById('planForm'),s=latest(f.elements.card.value),request=++planRateRequest;
 if(f.elements.annualRate)f.elements.annualRate.value='';
 f.elements.rate.value=s.tem==null?'':s.tem;
 updateRateSource('statement');
 if(s.tem!=null||!s.file||!f.elements.annualRate||typeof bridge==='undefined'||!bridge?.request||!window.SVPrivateFinancePDF?.extract)return;
 updateRateSource('pdfPending');
 const current=()=>!dead&&request===planRateRequest&&document.getElementById('planForm')===f&&latest(f.elements.card.value)?.id===s.id&&f.dataset.rateOrigin==='pdfPending';
 (async()=>{
  try{
   const file=await bridge.request('/documentos/'+s.file,undefined,true);
   if(!current())return;
   const {financingAnnualRate}=await window.SVPrivateFinancePDF.extract(await file.arrayBuffer());
   if(!current())return;
   const monthly=monthlyRateFromAnnual(financingAnnualRate);
   if(monthly==null){updateRateSource('statement');return;}
   f.elements.annualRate.value=String(financingAnnualRate).replace('.',',');
   f.elements.rate.value=monthly;
   updateRateSource('tea');
   recalcPlan();
  }catch(_){if(current())updateRateSource('statement');}
 })();
}
function scenario(){const f=document.getElementById('planForm'),s=latest(f.elements.card.value),base=balance(s),extra=amount(f.elements.extra.value),rate=M.rate(f.elements.rate.value.trim()),monthly=f.elements.monthly.value.trim()===''?null:amount(f.elements.monthly.value);if(base==null||base<0||extra>base)throw Error('Revisá el saldo y el extraordinario');return {card:s.card,base,extra,rate,monthly,strategy:f.elements.strategy.value,name:f.elements.name.value};}
function planProjectionChart(a,b){
 const max=Math.max(1,...a.values,...b.values),points=values=>values.map((v,i)=>(30+i*60)+','+(180-v/max*150)).join(' ');
 // Los meses son períodos de la simulación, no fechas del resumen. Las etiquetas
 // HTML conservan su tamaño al reducir el SVG en celular y siguen cada punto.
 const months=a.values.map((_,i)=>`<span role="listitem" aria-label="${i===0?'Mes 0: saldo inicial':'Mes '+i}" style="position:absolute;left:${i/12*100}%;transform:translateX(-50%);${i===0?'font-size:11px':''}">${i===0?'Inicio':i}</span>`).join('');
 return `<div class="plan-projection-chart"><svg class="chartsvg" viewBox="0 0 800 200" role="img" aria-label="Proyección parcial de la tarjeta objetivo, del mes 0 (saldo inicial) al mes 12"><line x1="30" y1="180" x2="750" y2="180" stroke="var(--line)"/>${a.values.map((_,i)=>`<line x1="${30+i*60}" y1="180" x2="${30+i*60}" y2="187" stroke="var(--muted)"/>`).join('')}<polyline points="${points(a.values)}" stroke="#dfb767" fill="none" stroke-width="2"/><polyline points="${points(b.values)}" stroke="#75b4ff" fill="none" stroke-width="3"/></svg><div class="plan-month-axis" role="list" aria-label="Meses de proyección" style="position:relative;height:22px;margin:0 6.25% 0 3.75%;font-size:12px;line-height:18px;color:var(--muted);font-variant-numeric:tabular-nums">${months}</div><p class="footnote" style="margin-top:0">Meses de proyección · Inicio = mes 0, saldo inicial</p></div>`;
}
function recalcPlan(reset=false){const f=document.getElementById('planForm');if(!f)return;if(!f.dataset.ready||reset){setRate();f.dataset.ready='1';}updateRateSource();try{const x=scenario(),remaining=x.base-x.extra,candidates=state.cards.filter(c=>c.id!==x.card&&latest(c.id)&&balance(latest(c.id))>0).map(c=>({card:c,statement:latest(c.id),balance:balance(latest(c.id))}));candidates.sort((a,b)=>x.strategy==='rate'?((b.statement.tem??-1)-(a.statement.tem??-1)||a.balance-b.balance):(a.balance-b.balance||(b.statement.tem??-1)-(a.statement.tem??-1)));const next=candidates[0],aggregate=totalDebt(),progress=x.base?x.extra/x.base*100:0;document.getElementById('planError').textContent='';document.getElementById('planResults').innerHTML=`<div class="value">${money(remaining)}</div><div class="lineitem"><span>Reducción del saldo</span><b>${money(x.extra)}</b></div><div class="lineitem"><span>Capital amortizado</span><span>No determinable sin imputación bancaria</span></div><div class="lineitem"><span>Interés aproximado evitado, un mes</span><b>${x.rate==null?'Falta TEM':money(M.fee(x.extra,x.rate))}</b></div><div class="lineitem"><span>Deuda ARS después del extraordinario</span><b>${aggregate==null?'Dato pendiente':money(aggregate-x.extra)}</b></div><div class="lineitem"><span>Progreso sobre esta tarjeta</span><b>${progress.toFixed(1).replace('.',',')} %</b></div><div class="progress"><span style="width:${progress}%"></span></div><div class="editnote">Próxima candidata según tu regla: <b>${next?esc(cname(next.card.id)):'Sin otra deuda ARS conocida'}</b>${next?' · '+money(next.balance)+' · TEM '+(next.statement.tem==null?'desconocida':next.statement.tem+' %'):''}<small>Tasas desconocidas al final de la comparación; revisalas antes de decidir.</small></div><p class="footnote">Extraordinario × TEM; un período mensual completo y todo el pago reduciendo saldo financiable. Sin impuestos.</p>`;const chart=document.getElementById('planChart');if(x.rate==null||x.monthly==null){chart.innerHTML=empty('Completá TEM y aporte para proyectar','El aporte incluye mínimo. No se inventa un presupuesto.');return;}const a=M.project(x.base,x.rate,x.monthly),b=M.project(remaining,x.rate,x.monthly);chart.innerHTML=`${planProjectionChart(a,b)}<div class="legend">Dorado: sin extraordinario · Azul: con extraordinario</div><p>Mes 12: ${money(b.values[12])} · interés evitado aproximado: ${money(a.interest-b.interest)}</p>${remaining>0&&x.monthly<=M.fee(remaining,x.rate)?notice('El aporte inicial no cubre los intereses: la deuda puede aumentar.'):''}<details><summary>Importes y supuestos</summary><p>Saldo siguiente = máximo(0, saldo + interés redondeado al centavo − aporte). Solo tarjeta objetivo; las demás no se proyectan.</p><div class="tablewrap"><table><thead><tr><th>Mes</th><th>Sin extraordinario</th><th>Con extraordinario</th></tr></thead><tbody>${a.values.map((v,i)=>`<tr><td>${i}</td><td>${money(v)}</td><td>${money(b.values[i])}</td></tr>`).join('')}</tbody></table></div></details>`;}catch(e){document.getElementById('planError').textContent=e.message;document.getElementById('planResults').textContent='Revisá el escenario';document.getElementById('planChart').innerHTML='';}}
const actionNames={'statement-reassign-card':'Resumen movido a su ficha original','category-save':'Categoría creada','movement-classify':'Categoría del gasto actualizada','card-save':'Tarjeta guardada','statement-save':'Resumen confirmado o revisado','statement-cycle-save':'Fechas del próximo ciclo actualizadas','payment-save':'Pago registrado','payment-edit':'Datos del pago completados','payment-void':'Pago anulado','insurance-save':'Seguro actualizado','charge-save':'Cargo posterior registrado','installment-save':'Proyección de cuotas actualizada','expense-save':'Gasto externo guardado','strategy-save':'Escenario guardado','document-staged':'Original conservado, pendiente de revisión'};
function auditChanges(event){
 const groupNames={cards:'Tarjetas',statements:'Resúmenes',movements:'Movimientos',payments:'Pagos',insurances:'Seguros',installments:'Cuotas',expenses:'Gastos externos',strategies:'Escenarios',documents:'Documentos',categories:'Categorías'};
 const labels={portalUrl:'Portal web',bank:'Entidad',brand:'Marca',masked:'Últimos dígitos',concept:'Concepto',name:'Nombre',date:'Fecha',period:'Período',close:'Cierre',due:'Vencimiento',nextClose:'Próximo cierre',nextDue:'Vencimiento próximo ciclo',cycleSource:'Procedencia de fechas',currency:'Moneda',minimumCurrency:'Moneda del mínimo',status:'Estado',type:'Tipo',decision:'Decisión',classification:'Clasificación',category:'Categoría',card:'Tarjeta',amount:'Importe',total:'Total / cuotas',usd:'Saldo USD',minimum:'Mínimo',previous:'Saldo anterior ARS',tem:'TEM mensual (%)',extra:'Extraordinario ARS',monthly:'Aporte mensual ARS',rate:'TEM del escenario (%)',base:'Base ARS',totalBase:'Base total ARS',current:'Cuota actual',cancelDate:'Fecha de baja',voidReason:'Motivo de anulación',reconciliation:'Conciliación',note:'Observaciones',size:'Tamaño',file:'Original',files:'Originales conservados',movement:'Movimiento vinculado',originMovement:'Movimiento de origen',charges:'Cargos vinculados'};
 const format=(record,key,group)=>{if(!record)return 'No registrado';const v=record[key];if(v==null||v==='')return 'Sin dato';if(['amount','usd','minimum','previous','extra','monthly','base','totalBase'].includes(key)||key==='total'&&group==='statements')return money(v,key==='usd'?'USD':key==='minimum'?record.minimumCurrency||'ARS':key==='amount'?record.currency||'ARS':'ARS');if(key==='card')return cname(v);if(['date','close','due','nextClose','nextDue','cancelDate'].includes(key))return date(v);if(key==='size')return Math.ceil(v/1024)+' KB';if(['file','files'].includes(key))return (Array.isArray(v)?v:Object.values(typeof v==='object'?v:{value:v})).map(id=>state.documents.find(d=>d.id===id)?.name||'Original conservado').join(', ');if(['movement','originMovement'].includes(key)){const m=state.movements.find(x=>x.id===v);return m?m.concept+' · '+date(m.date):'Movimiento conservado en el historial';}if(key==='charges')return Object.values(v).length+' cargos';return typeof v==='number'?v.toLocaleString('es-AR'):String(v);};
 return (event.changes||[]).map(change=>{const before=new Map(Object.values(change.before||{}).map(x=>[x.id,x])),after=new Map(Object.values(change.after||{}).map(x=>[x.id,x])),ids=[...new Set([...before.keys(),...after.keys()])];const rows=[];for(const id of ids){const old=before.get(id),next=after.get(id),title=next?.concept||next?.bank||next?.name||old?.concept||old?.bank||old?.name||groupNames[change.group];for(const [key,label]of Object.entries(labels))if(JSON.stringify(old?.[key])!==JSON.stringify(next?.[key]))rows.push(`<tr><td>${esc(title)}<small>${esc(label)}</small></td><td>${esc(format(old,key,change.group))}</td><td>${esc(format(next,key,change.group))}</td></tr>`);}return `<h3>${esc(groupNames[change.group]||'Registros')}</h3><div class="tablewrap"><table><thead><tr><th>Dato</th><th>Antes</th><th>Después</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="3">Revisión conservada, sin cambios en los valores mostrados.</td></tr>'}</tbody></table></div>`;}).join('')||'<p>Sin cambios de valores.</p>';
}

function historyPage(){return head('Historial y trazabilidad','Pagos, correcciones y escenarios conservan su origen.',button('Exportar datos','backup','','','download'))+panel('Pagos registrados',paymentTable(state.payments))+panel('Cambios y decisiones',`<div class="panelbody timeline">${state.history.map(h=>`<article><time>${esc(new Date(h.at).toLocaleString('es-AR'))} · ${esc(h.origin)}</time><strong>${esc(actionNames[h.action]||'Registro actualizado')}</strong><details><summary>Ver cambios</summary>${auditChanges(h)}</details></article>`).join('')||empty('Sin movimientos todavía','Los registros aparecerán al confirmar cambios.')}</div>`);}
function helpPage(){return head('Tu espacio privado','Misma sesión de SisVentas, acceso solo para el titular.')+panel('Procedencia y límites','<div class="panelbody"><p>Los saldos son estimados según documentos y registros. Importar y registrar un pago no transfiere dinero. Las bajas de seguros se gestionan externamente.</p><p>Los archivos se extraen en tu navegador y se conservan en un almacenamiento privado. Si falta información o requiere OCR, completala contra el original.</p></div>');}
async function backup(){await refresh(true);if(dead)return;const blob=new Blob([JSON.stringify({format:'sisventas-private-finance',version:1,exportedAt:new Date().toISOString(),state},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob);urls.add(url);const a=document.createElement('a');a.href=url;a.download='gastos-personales-'+today()+'.json';a.click();setTimeout(()=>{URL.revokeObjectURL(url);urls.delete(url);},1000);toast('Datos exportados. Los PDF se descargan por separado.');}
async function submit(f){
 const v=Object.fromEntries(new FormData(f)),kind=f.dataset.kind;let data,type;
 if(kind==='readingcorrection'){
  if(stage!==dialogContext?.readingTarget)throw Error('La lectura cambió. Volvé a abrir el movimiento.');
  const next=window.SVPrivateFinancePDF.correctPendingMovement(stage,dialogContext.readingMovement,{amount:amount(v.amount,true),currency:v.currency});
  Object.assign(stage,next);closeModal(false);render();toast('Lectura corregida. El resumen todavía no se guardó.');return;
 }
 if(kind==='movementcategory'){
  if(v.category==='__new_category__'){dialogContext.newCategoryId ||=crypto.randomUUID();await mutate('category-save',{id:dialogContext.newCategoryId,name:v.newCategory||''});v.category=M.resolveCategory(state,v.newCategory);delete dialogContext.newCategoryId;const selector=f.elements.category;selector.innerHTML=options([...M.categoryNames(state).map(c=>[c,c||'Sin clasificar']),['__new_category__','＋ Nueva categoría…']],v.category);f.elements.newCategory.disabled=true;f.elements.newCategory.required=false;document.getElementById('newCategoryFields').hidden=true;}
  if(dialogContext.fromStage){const m=stage?.movements.find(m=>m.id===dialogContext.movement);if(!M.canClassify(m))throw Error('Categoría no disponible');m.category=M.resolveCategory(state,v.category);closeModal(false);render();toast('Categoría preparada. Se guarda al confirmar el resumen.');return;}
  await mutate('movement-classify',{id:dialogContext.movement,category:v.category});if(page==='statement'&&stage?.saved)stage.movements=structuredClone(state.movements.filter(m=>m.statement===stage.statement.id&&!m.postClose));closeModal(false);render();toast('Categoría guardada.');return;
 }
 if(kind==='statementreassign'){type='statement-reassign-card';data={id:dialogContext.statement,target:v.target,verifiedMasked:v.verifiedMasked};}
 if(kind==='cycle'){type='statement-cycle-save';data={id:dialogContext.statement,nextClose:v.nextClose,nextDue:v.nextDue};}
 if(kind==='card'){
type='card-save';data={...v,id:dialogContext.card};}
 if(kind==='payment'){
  type='payment-save';
  const {reversalDate,reversalAmount,...payment}=v;
  if(Boolean(reversalDate)!==Boolean(reversalAmount))throw Error('Completá la fecha y el importe de la reversión.');
  data={...payment,id:dialogContext.entity,amount:amount(v.amount),declared:v.declared==='yes'};
  if(reversalDate)data.bankReversal={date:reversalDate,amount:amount(reversalAmount)};
 }
 if(kind==='editpay'){type='payment-edit';data={id:dialogContext.payment,date:v.date,note:v.note};}
 if(kind==='insurance'){type='insurance-save';data={...v,id:dialogContext.insurance,amount:amount(v.amount),currency:v.currency||'ARS'};}
 if(kind==='charge'){type='charge-save';data={...v,insurance:dialogContext.insurance,amount:amount(v.amount)};}
 if(kind==='installment'){type='installment-save';data={...v,id:dialogContext.installment,amount:amount(v.amount),currency:v.currency||'ARS'};}
 if(kind==='expense'){type='expense-save';data={...v,id:dialogContext.expense,amount:amount(v.amount),currency:v.currency||'ARS'};}
 if(!type)throw Error('Formulario no disponible');await mutate(type,data);closeModal(false);render();toast('Guardado en el espacio privado.');
}
function showError(error){if(dead)return;if(page==='statement'&&!document.getElementById('dialog').open){const box=document.getElementById('resultError');box.textContent=error.status===409?'Los datos cambiaron. Actualizá antes de volver a guardar.':'No se pudo guardar el resumen. Podés reintentar sin volver a cargar el PDF.';if(error.status===409||pendingCommand){const b=document.createElement('button');b.type='button';b.className='btn small';b.textContent='Actualizar';b.onclick=()=>buttonActivity(b,async()=>{try{const previous=pendingCommand;await refresh(true);if(previous&&state.history.some(h=>h.id===previous.id)&&previous.type==='statement-save'){stage.saved=true;stage.statement=structuredClone(state.statements.find(s=>s.id===previous.data.id));}if(previous?.type==='card-save'&&state.cards.some(c=>c.id===previous.data.id))stage.cardCreated=previous.data.id;pendingCommand=null;render();}catch(e){box.textContent='No se pudo actualizar. Revisá la conexión.';}});box.append(' ',b);}return;}const el=(document.getElementById('dialog').open?document.getElementById('formError'):null)||document.getElementById('planError');if(!el){toast(error.message);return;}el.textContent=error.message;if(error.status===409||pendingCommand){const b=document.createElement('button');b.type='button';b.className='btn small';b.textContent='Actualizar base sin cerrar el formulario';b.onclick=()=>buttonActivity(b,async()=>{try{const previous=pendingCommand;await refresh(true);if(previous&&state.history.some(h=>h.id===previous.id)){pendingCommand=null;closeModal();render();toast('La operación ya estaba guardada.');return;}pendingCommand=null;el.textContent='Base actualizada. Revisá los datos actuales antes de guardar otra vez; tu formulario se conserva.';const details=document.createElement('details');details.innerHTML='<summary>Ver registros actuales para comparar</summary>'+auditChanges({changes:['cards','statements','payments','insurances','expenses'].map(group=>({group,before:[],after:state[group]}))});el.append(details);}catch(e){el.textContent=e.message;}});el.append(' ',b);}}
document.addEventListener('submit',async e=>{
 e.preventDefault();if(saving||aiController)return;
 const f=e.target;if(!['modalForm','planForm'].includes(f.id))return;
 const buttons=[...f.querySelectorAll('[type=submit]')],submitter=e.submitter||buttons.find(b=>!b.disabled);
 if(submitter?.disabled)return;
 const previous=buttons.map(b=>[b,b.disabled]);saving=true;
 try{await buttonActivity(submitter,async()=>{buttons.forEach(b=>b.disabled=true);if(f.id==='modalForm')await submit(f);else{const x=scenario();await mutate('strategy-save',x);render();toast('Escenario guardado sin modificar pagos.');}});}
 catch(err){showError(err);}
 finally{saving=false;previous.forEach(([b,disabled])=>b.disabled=disabled);if(f.dataset.kind==='readingcorrection'&&!document.getElementById('dialog').open)render();}
});
const asyncButtonActions=new Set(['correctcalendar','queue-save','queue-retry','saveresult','analyzepdf','original','resume-document','previeworiginal','backup','confirmvoid']);
document.addEventListener('click',async e=>{const b=e.target.closest('[data-action]');if(!b||b.disabled||saving)return;const a=b.dataset.action,id=b.dataset.id;const execute=async()=>{try{
 if(a==='debt-estimate-help'){modal('Saldo estimado, pendiente de conciliación',`<p>${esc(debtEstimateHelp())}</p>`);return;}
 if(a==='quota-list'){quotaList=id;applyFilters();document.querySelector('[data-action="quota-list"][aria-pressed="true"]')?.focus({preventScroll:true});return;}
 if(a==='correctcalendar'){await correctSavedCalendar();return;}
 if(a==='readingcorrection'){readingCorrectionModal(id);return;}
 if(a==='movementcategory'){movementCategoryModal(id);return;}if(a==='queue-save'){await saveQueuedResult(id);return;}if(a==='queue-open'){const entry=importQueue.entries.find(e=>e.id===id);if(entry?.status==='ready'){stage=entry.result;previewRender();}return;}if(a==='queue-retry'){const entry=importQueue.entries.find(e=>e.id===id);if(entry)entry.rescan=true;await importQueue.retry(id);return;}if(a==='queue-cancel'){importQueue.cancel(id);return;}if(a==='queue-remove'){const entry=importQueue.entries.find(e=>e.id===id);if(entry?.result===stage)stage=null;importQueue.remove(id);return;}if(a==='resultback'){returnFromStatement();return;}if(a==='openresult'){previewRender();return;}if(a==='saveresult'){await saveResult();return;}if(a==='revisionresult'){useAsRevision(id);return;}if(a==='discardreading'){const entry=importQueue.entries.find(e=>e.result===stage);if(entry)importQueue.remove(entry.id);stage=null;render();return;}if(a==='cancelpdfai'){cancelScan();return;}if(a==='analyzepdf'){await analyzeStagePDF();return;}
 if(a==='return'){if(bridge)bridge.close();else location.href='./index.html#/dashboard';return;}if(a==='go')go(b.dataset.page);if(a==='menu')toggleNavigation();if(a==='navclose')setNavigation(false);if(a==='close')closeModal();if(a==='cycledit')cycleEdit(id);if(a==='reassignstatement')reassignStatement(id);if(a==='cardedit')cardEdit(id);if(a==='detail')detail(id);if(a==='detailtab')detail(dialogContext.card,dialogContext.statement,id);if(a==='payment')paymentModal(id);if(a==='editpay')editPay(id);if(a==='insuranceedit'){if(!state.cards.length)throw Error('Agregá primero una tarjeta');insuranceEdit(id);}if(a==='charge')chargeModal(id);if(a==='installmentedit'){if(!state.cards.length)throw Error('Agregá primero una tarjeta');installmentEdit(id);}if(a==='expenseedit')expenseEdit(id);if(a==='review')previewModal(state.statements.find(s=>s.id===id));if(a==='original')await original(id);if(a==='resume-document'){const doc=state.documents.find(d=>d.id===id),blob=await bridge.request('/documentos/'+id,undefined,true);if(!dead)await processFiles([new File([blob],doc.name,{type:'application/pdf'})]);}if(a==='previeworiginal'){if(stage?.newFile)await viewPDF(stage.newFile.bytes,stage.newFile.name);else await original(stage?.statement.file);}if(a==='backup')await backup();if(a==='upload'){document.getElementById('pdfInput').value='';document.getElementById('pdfInput').click();}
 if(a==='voidpay'){dialogContext={payment:id};modal('Anular registro de pago',notice('La anulación conserva el registro y deja de descontarlo del saldo. No revierte una transferencia bancaria.')+notes('','reason'),'<button class="btn danger" type="button" data-action="confirmvoid">Confirmar anulación</button>','void');}
 if(a==='confirmvoid'){const reason=document.querySelector('[name=reason]').value;saving=true;try{await mutate('payment-void',{id:dialogContext.payment,reason});closeModal();render();toast('Anulación guardada.');}finally{saving=false;}}
 if(a==='loadplan'){const x=state.strategies.find(x=>x.id===id),f=document.getElementById('planForm');f.elements.card.value=x.card;setRate();for(const n of ['extra','monthly'])f.elements[n].value=raw(x[n]);f.elements.rate.value=x.rate==null?'':x.rate;updateRateSource('scenario');f.elements.strategy.value=x.strategy;f.elements.name.value=x.name;recalcPlan();toast('Escenario cargado con la base actual. La versión anterior se conserva.');}
 }catch(err){showError(err);}};return asyncButtonActions.has(a)?buttonActivity(b,execute):execute();});
document.addEventListener('input',e=>{if(e.target.closest('#planForm')){if(e.target.name==='annualRate'){const form=e.target.closest('#planForm');const monthly=monthlyRateFromAnnual(e.target.value);form.elements.rate.value=monthly??'';updateRateSource('tea');}if(e.target.name==='rate'){const form=e.target.closest('#planForm');if(form.elements.annualRate)form.elements.annualRate.value='';updateRateSource('scenario');}recalcPlan();}if(!['insuranceMonth','quotaMonth'].includes(e.target.id)&&e.target.closest('.toolbar'))applyFilters();if(e.target.closest('#modalForm')?.dataset.kind==='payment'&&['amount','reversalAmount'].includes(e.target.name))paymentHint();});
document.addEventListener('change',e=>{if(e.target.id==='taxesMonth'){if(!e.target.value){e.target.value=taxesMonth;return;}taxesMonth=e.target.value;document.getElementById('taxesResults').innerHTML=taxesResults();return;}if(e.target.id==='quotaMonth'){if(!e.target.value){e.target.value=quotaMonth;return;}quotaMonth=e.target.value;applyFilters();return;}if(e.target.id==='insuranceMonth'){if(!e.target.value){e.target.value=insuranceMonth;return;}insuranceMonth=e.target.value;document.getElementById('insuranceMonthly').innerHTML=insuranceMonthly();applyFilters();return;}if(e.target.dataset?.monthlyMovement&&stage){const m=stage.movements.find(m=>m.id===e.target.dataset.monthlyMovement),type=e.target.dataset.monthlyType;if(!m)return;delete m[type+'Id'];delete m[type+'New'];if(e.target.value==='new')m[type+'New']=true;else if(e.target.value)m[type+'Id']=e.target.value;render();return;}if(e.target.name==='category'&&e.target.closest('#modalForm')?.dataset.kind==='movementcategory'){const f=e.target.form,isNew=e.target.value==='__new_category__';document.getElementById('newCategoryFields').hidden=!isNew;f.elements.newCategory.disabled=!isNew;f.elements.newCategory.required=isNew;f.querySelector('[type=submit]').textContent=isNew?'Crear y aplicar':'Aplicar categoría';if(isNew)f.elements.newCategory.focus();return;}if(e.target.name==='resultCard'&&stage){stage.statement.card=e.target.value;render();return;}if(e.target.id==='detailStatement')detail(e.target.dataset.card,e.target.value,detailTab);if(e.target.closest('#planForm'))recalcPlan(e.target.name==='card');if(e.target.closest('.toolbar'))applyFilters();if(e.target.closest('#modalForm')&&['statement','currency','type'].includes(e.target.name))paymentHint(e.target.name);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.getElementById('sidebar').classList.contains('open'))setNavigation(false);if(e.key==='Escape'&&scanContext&&!pdfDispose){e.preventDefault();cancelScan();}});
window.matchMedia?.('(max-width:700px)').addEventListener('change',e=>setNavigation(!e.matches));
if(window.matchMedia?.('(max-width:700px)').matches)setNavigation(false);
document.getElementById('pdfInput').addEventListener('change',e=>processFiles(e.target.files));
document.addEventListener('dragover',e=>{if(['overview','imports'].includes(page)){e.preventDefault();document.getElementById(page==='overview'?'overviewDropzone':'dropzone')?.classList.add('drag');}});
document.addEventListener('dragleave',()=>document.getElementById(page==='overview'?'overviewDropzone':'dropzone')?.classList.remove('drag'));
document.addEventListener('drop',e=>{if(['overview','imports'].includes(page)){e.preventDefault();document.getElementById(page==='overview'?'overviewDropzone':'dropzone')?.classList.remove('drag');processFiles(e.dataTransfer.files);}});
const cycleClock=setInterval(()=>{if(!dead)document.querySelectorAll('[data-cycle-date]').forEach(el=>el.textContent=cycleStatus(el.dataset.cycleDate,el.dataset.cycleKind));},60000);
let closeBootstrapLoading;
window.SVPrivateFinanceUI={destroy(){closeBootstrapLoading?.();clearInterval(cycleClock);dead=true;aiController?.abort();aiController=null;clearTimeout(toastTimer);state=M.empty('locked');scanContext=null;stage=dialogContext=pendingCommand=null;importQueue.destroy();for(const url of urls)URL.revokeObjectURL(url);urls.clear();pdfDispose?.();document.getElementById('app').replaceChildren();document.getElementById('dialog').replaceChildren();}};
window.addEventListener('pagehide',()=>window.SVPrivateFinanceUI.destroy());
(async()=>{if(!bridge){document.getElementById('app').innerHTML=empty('Acceso privado','Abrí este espacio desde tu sesión propia de SisVentas.');return;}closeBootstrapLoading=window.SVScreenLoading?.start?.(document.getElementById('app'),'Cargando el espacio privado…');if(!closeBootstrapLoading)document.getElementById('app').innerHTML='<div class="private-bootstrap-layer"><div class="panel panelbody private-bootstrap-status" role="status" aria-live="polite" aria-atomic="true"><span class="pdf-queue-spinner" aria-hidden="true"></span><strong>Cargando el espacio privado…</strong></div></div>';try{await refresh();}catch(e){if(dead)return;document.getElementById('app').innerHTML=empty('No se pudo abrir el espacio privado',esc(e.message),button('Volver a SisVentas','return'));}finally{closeBootstrapLoading?.();closeBootstrapLoading=null;}})();

})();

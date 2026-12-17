(function(root,factory){'use strict';if(typeof module==='object'&&module.exports)module.exports=factory();else root.SVAgendaTimeLayout=factory();})(typeof window==='object'?window:globalThis,function(){
'use strict';
// start/end are civil-calendar minutes (ordinal day * 1440), not elapsed UTC timestamps.
// Persisted numeric durations mean hours; explicit text also accepts hours/minutes.
const DAY=1440,MINUTE_MS=60000;
function dateInfo(value){
 if(value instanceof Date){if(!Number.isFinite(value.getTime()))return null;value=value.getFullYear()+'-'+String(value.getMonth()+1).padStart(2,'0')+'-'+String(value.getDate()).padStart(2,'0');}
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const [year,month,day]=value.split('-').map(Number);if(year<1000||year>9999)return null;const stamp=Date.UTC(year,month-1,day),check=new Date(stamp);if(check.getUTCFullYear()!==year||check.getUTCMonth()!==month-1||check.getUTCDate()!==day)return null;
 return {date:value,day:stamp/(DAY*MINUTE_MS)};
}
function dateAt(day){const date=new Date(day*DAY*MINUTE_MS);return date.getUTCFullYear()+'-'+String(date.getUTCMonth()+1).padStart(2,'0')+'-'+String(date.getUTCDate()).padStart(2,'0');}
function time(value,end=false){if(typeof value!=='string')return null;const match=/^(\d{1,2}):([0-5]\d)$/.exec(value.trim());if(!match)return null;const h=Number(match[1]),m=Number(match[2]);return h<24?h*60+m:end&&h===24&&m===0?DAY:null;}
function clock(minutes){const value=Math.round(minutes);return String(Math.floor(value/60)).padStart(2,'0')+':'+String(value%60).padStart(2,'0');}
function durationMinutes(value){
 if(value==null||value==='')return null;
 if(typeof value==='number'){const minutes=value*60;return Number.isSafeInteger(minutes)&&minutes>0?minutes:null;}
 if(typeof value!=='string')return null;
 const text=value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');let match,minutes=null;
 if((match=/^(\d+(?:[.,]\d+)?)\s*(?:h|hs|hora|horas)?$/.exec(text)))minutes=Number(match[1].replace(',','.'))*60;
 else if((match=/^(\d+(?:[.,]\d+)?)\s*(?:m|min|mins|minuto|minutos)$/.exec(text)))minutes=Number(match[1].replace(',','.'));
 else if((match=/^(\d+)\s*(?:h|hs|hora|horas)\s*(\d+)\s*(?:m|min|mins|minuto|minutos)$/.exec(text)))minutes=Number(match[1])*60+Number(match[2]);
 else if((match=/^(\d+):([0-5]\d)$/.exec(text)))minutes=Number(match[1])*60+Number(match[2]);
 return Number.isSafeInteger(minutes)&&minutes>0?minutes:null;
}
function durationLabel(minutes){if(!Number.isFinite(minutes)||minutes<=0)return 'No indicada';const hours=Math.floor(minutes/60),remainder=minutes%60;return (hours?hours+' h':'')+(hours&&remainder?' ':'')+(remainder?remainder+' min':'');}
function interval(input={}){
 if(!input||typeof input!=='object'||Array.isArray(input))input={};
 const info=dateInfo(input.fecha),startMinute=time(input.hora),hasEnd=input.horaFin!=null&&String(input.horaFin).trim()!=='',explicitEnd=hasEnd?time(input.horaFin,true):null;
 const allDay=typeof input.duracion==='string'&&/^dia\s+completo$/i.test(input.duracion.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,''))&&!hasEnd;
 const declared=durationMinutes(input.duracion),result={valid:!!info,scheduled:false,allDay,date:info?.date||null,start:null,end:null,startMinute,endMinute:null,durationMinutes:allDay?null:declared,known:false,durationLabel:allDay?'Día completo':durationLabel(declared),timeLabel:startMinute===null?'Sin hora':clock(startMinute),source:allDay?'all-day':'unknown'};
 if(!info)return {...result,valid:false};
 if(allDay)return {...result,startMinute:null,timeLabel:'Día completo'};
 if(startMinute===null){if(input.hora!=null&&String(input.hora).trim()!=='')result.valid=false;return result;}
 result.scheduled=true;result.start=info.day*DAY+startMinute;
 let endMinute=null;
 if(hasEnd){if(explicitEnd===null||explicitEnd===startMinute)return {...result,valid:false,durationMinutes:null,durationLabel:'No indicada'};endMinute=explicitEnd<startMinute?explicitEnd+DAY:explicitEnd;result.source='end';}
 else if(declared!==null){endMinute=startMinute+declared;result.source='duration';}
 if(endMinute===null)return {...result,valid:result.valid&&(input.duracion==null||String(input.duracion).trim()===''),durationMinutes:null,durationLabel:'No indicada'};
 if(!Number.isSafeInteger(endMinute)||!Number.isSafeInteger(info.day*DAY+endMinute))return {...result,valid:false,durationMinutes:null,durationLabel:'No indicada'};
 const elapsed=endMinute-startMinute,days=Math.floor(endMinute/DAY),endClock=endMinute%DAY;
 return {...result,end:info.day*DAY+endMinute,endMinute,durationMinutes:elapsed,known:true,durationLabel:durationLabel(elapsed),timeLabel:clock(startMinute)+'–'+clock(endClock)+(days?' (+'+days+' '+(days===1?'día':'días')+')':''),endDate:dateAt(info.day+days),durationMismatch:hasEnd&&declared!==null&&elapsed!==declared};
}
function asInterval(value){return value&&Object.hasOwn(value,'known')&&Object.hasOwn(value,'start')&&Object.hasOwn(value,'date')?value:interval(value);}
function overlaps(first,second){
 const a=asInterval(first),b=asInterval(second);if(!a?.valid||!b?.valid||!a.date||!b.date)return false;
 function dayOverlap(allDay,other){const day=dateInfo(allDay.date).day*DAY;if(other.allDay||other.start===null)return other.date===allDay.date;return other.known?other.start<day+DAY&&other.end>day:other.start>=day&&other.start<day+DAY;}
 if(a.allDay)return dayOverlap(a,b);if(b.allDay)return dayOverlap(b,a);
 if(a.start===null||b.start===null)return false;
 if(a.known&&b.known)return a.start<b.end&&b.start<a.end;
 if(a.start===b.start)return true;
 if(a.known)return a.start<=b.start&&b.start<a.end;
 if(b.known)return b.start<=a.start&&a.start<b.end;
 return false;
}
function segmentOverlap(a,b){if(a.known&&b.known)return a.startMinute<b.endMinute&&b.startMinute<a.endMinute;if(a.startMinute===b.startMinute)return true;if(a.known)return a.startMinute<=b.startMinute&&b.startMinute<a.endMinute;if(b.known)return b.startMinute<=a.startMinute&&a.startMinute<b.endMinute;return false;}
function lanes(segments){
 const sorted=[...segments].sort((a,b)=>a.startMinute-b.startMinute||(b.endMinute??b.startMinute)-(a.endMinute??a.startMinute)||a.index-b.index),parents=sorted.map((_,i)=>i),placed=[];
 function find(i){while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}return i;}
 for(let i=0;i<sorted.length;i++){
  const row=sorted[i],used=new Set();for(let j=0;j<i;j++)if(segmentOverlap(row,sorted[j])){used.add(sorted[j].lane);parents[find(i)]=find(j);}
  let lane=0;while(used.has(lane))lane++;row.lane=lane;placed.push(row);
 }
 const counts=new Map();for(let i=0;i<sorted.length;i++){const group=find(i);counts.set(group,Math.max(counts.get(group)||0,sorted[i].lane+1));}
 for(let i=0;i<sorted.length;i++)sorted[i].laneCount=counts.get(find(i));return placed;
}
function layout(events,dates,options={}){
 if(!Array.isArray(events)||!Array.isArray(dates)||!dates.length)throw Error('Los eventos y las fechas deben ser listas y se necesita una fecha.');
 if(options.startMinute!==undefined&&(!Number.isInteger(options.startMinute)||options.startMinute<0||options.startMinute>=DAY)||options.endMinute!==undefined&&(!Number.isInteger(options.endMinute)||options.endMinute<=0||options.endMinute>DAY)||(options.startMinute??480)>=(options.endMinute??960))throw Error('Revisá los límites horarios.');
 const dateList=dates.map(dateInfo);if(dateList.some(date=>!date)||new Set(dateList.map(date=>date.date)).size!==dateList.length)throw Error('Revisá las fechas de la agenda.');
 const pixelsPerMinute=typeof options.pixelsPerMinute==='number'&&Number.isFinite(options.pixelsPerMinute)&&options.pixelsPerMinute>0?options.pixelsPerMinute:1.5;
 const days=dateList.map(date=>({date:date.date,segments:[],untimed:[],allDay:[]})),invalid=[];let startMinute=Number.isFinite(options.startMinute)?options.startMinute:480,endMinute=Number.isFinite(options.endMinute)?options.endMinute:960;
 events.forEach((event,index)=>{
  const range=interval(event),base={event,index,interval:range,known:range.known,durationLabel:range.durationLabel,timeLabel:range.timeLabel};
  if(!range.date){invalid.push(base);return;}
  for(const day of days){const ordinal=dateInfo(day.date).day*DAY;
   if(range.allDay){if(day.date===range.date)day.allDay.push(base);continue;}
   if(range.start===null||!range.valid){if(day.date===range.date)day.untimed.push(base);continue;}
   if(!range.known){if(day.date===range.date){day.segments.push({...base,startMinute:range.startMinute,endMinute:range.startMinute,height:0,lane:0,laneCount:1,continuesBefore:false,continuesAfter:false});startMinute=Math.min(startMinute,range.startMinute);endMinute=Math.max(endMinute,range.startMinute);}continue;}
   if(range.start>=ordinal+DAY||range.end<=ordinal)continue;
   const start=Math.max(0,range.start-ordinal),end=Math.min(DAY,range.end-ordinal),continuesBefore=range.start<ordinal,continuesAfter=range.end>ordinal+DAY;
   day.segments.push({...base,startMinute:start,endMinute:end,continuesBefore,continuesAfter,timeLabel:clock(start)+'–'+clock(end),segmentDurationMinutes:end-start,segmentDurationLabel:durationLabel(end-start)});startMinute=Math.min(startMinute,start);endMinute=Math.max(endMinute,end);
  }
 });
 startMinute=Math.max(0,Math.floor(startMinute/30)*30);endMinute=Math.min(DAY,Math.ceil(endMinute/30)*30);if(endMinute<=startMinute)endMinute=Math.min(DAY,startMinute+30);
 for(const day of days){day.segments=lanes(day.segments).map(row=>({...row,top:(row.startMinute-startMinute)*pixelsPerMinute,height:row.known?(row.endMinute-row.startMinute)*pixelsPerMinute:0}));}
 return {startMinute,endMinute,pixelsPerMinute,height:(endMinute-startMinute)*pixelsPerMinute,days,invalid};
}
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const cssColor=(value,fallback)=>typeof value==='string'&&/^(?:#[a-f\d]{3,8}|var\(--[a-z\d-]+\)|rgba?\([\d.,% ]+\))$/i.test(value)?value:fallback;
function colors(event,options){const color=options.colors?.[event.tipo]||options.colors?.interno||{};return {background:cssColor(color.bg,'var(--bg3)'),border:cssColor(color.border,'var(--blue)'),text:cssColor(color.text,'var(--text)')};}
function button(row,options={},style=''){
 const event=row.event||{},color=colors(event,options),id=String(event.fbKey||event.id||''),type=String(event.tipo||'interno'),continuation=row.continuesBefore?' · continuación':row.continuesAfter?' · continúa':'';
 const duration=row.interval?.allDay?'':(row.continuesBefore||row.continuesAfter?'Total: ':'')+row.durationLabel,label=[event.titulo||'Evento',row.timeLabel+continuation,duration,event.subtitulo||''].filter(Boolean).join(' · ');
 const action=id?' onclick="'+escape('agVerEvento('+JSON.stringify(id)+','+JSON.stringify(type)+')')+'"':' disabled';
 return '<button type="button" class="sv-ag-time-event" data-event-key="'+escape(id)+'"'+action+' aria-label="'+escape(label)+'" title="'+escape(label)+'" style="text-align:left;box-sizing:border-box;min-width:0;overflow:hidden;border:1px solid var(--border);border-left:3px solid '+color.border+';border-radius:6px;background:'+color.background+';color:'+color.text+';font:inherit;cursor:pointer;display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;padding:5px 7px;'+style+'"><span style="display:block;font-size:10px;line-height:1.15;overflow-wrap:anywhere">'+escape(row.timeLabel+continuation)+'</span><strong style="display:block;font-size:12px;line-height:1.2;overflow-wrap:anywhere">'+escape(event.titulo||'Evento')+'</strong>'+(duration?'<span style="display:block;font-size:10px;line-height:1.15;color:var(--text2);overflow-wrap:anywhere">'+escape(duration)+'</span>':'')+'</button>';
}
function dateLabel(value){const date=dateInfo(value);return ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'][new Date(date.day*DAY*MINUTE_MS).getUTCDay()]+' '+Number(value.slice(-2))+'/'+Number(value.slice(5,7));}
const styles='<style>.sv-ag-time-week-grid{display:block}.sv-ag-time-mobile{display:none}.sv-ag-time-event:focus-visible{outline:2px solid var(--blue);outline-offset:1px;z-index:2}.sv-ag-time-list{display:grid;gap:6px;padding:8px}.sv-ag-time-list .sv-ag-time-event{width:100%;min-height:44px}.sv-ag-time-grid-scroll{overflow:auto;overscroll-behavior:contain;max-height:72vh;border:1px solid var(--border);border-radius:var(--radius,10px)}@media(max-width:900px){.sv-ag-time-week-grid{display:none}.sv-ag-time-mobile{display:block}}</style>';
function bands(day,options){let html='';if(day.allDay.length)html+='<div aria-label="Día completo" class="sv-ag-time-list">'+day.allDay.map(row=>button(row,options)).join('')+'</div>';const points=day.untimed.concat(day.segments.filter(row=>!row.known));if(points.length)html+='<div aria-label="Horario o duración no indicados" class="sv-ag-time-list">'+points.map(row=>button(row,options)).join('')+'</div>';return html;}
function grid(model,options){
 const count=model.days.length;let html='<div class="sv-ag-time-grid-scroll"><div style="display:grid;grid-template-columns:48px repeat('+count+',minmax(0,1fr));min-width:'+(count>1?'650px':'0')+'"><div style="position:sticky;top:0;z-index:2;background:var(--bg3)"></div>';
 for(const day of model.days)html+='<div style="position:sticky;top:0;z-index:2;padding:8px 4px;text-align:center;background:var(--bg3);color:'+(day.date===options.today?'var(--blue)':'var(--text)')+';border-left:1px solid var(--border);font-size:12px;font-weight:600">'+escape(dateLabel(day.date))+'</div>';
 html+='<div style="position:relative;height:'+model.height+'px;background:var(--bg3)">';for(let minute=model.startMinute;minute<model.endMinute;minute+=30)html+='<span style="position:absolute;top:'+((minute-model.startMinute)*model.pixelsPerMinute)+'px;right:5px;font-size:10px;color:var(--text3)">'+clock(minute)+'</span>';html+='</div>';
 for(const day of model.days){html+='<div data-ag-date="'+day.date+'" style="position:relative;min-width:0;height:'+model.height+'px;background:repeating-linear-gradient(to bottom,var(--bg2) 0px,var(--bg2) '+(30*model.pixelsPerMinute-1)+'px,var(--border) '+(30*model.pixelsPerMinute-1)+'px,var(--border) '+(30*model.pixelsPerMinute)+'px);border-left:1px solid var(--border)">';for(const row of day.segments.filter(row=>row.known)){const width=100/row.laneCount,left=row.lane*width;html+=button(row,options,'position:absolute;top:'+row.top+'px;height:'+row.height+'px;left:calc('+left+'% + 2px);width:calc('+width+'% - 4px)');}html+='</div>';}
 return html+'</div></div>';
}
function mobile(model,options){let html='<div class="sv-ag-time-mobile">';for(const day of model.days){const rows=day.allDay.concat(day.untimed,day.segments).sort((a,b)=>(a.startMinute??-1)-(b.startMinute??-1)||a.index-b.index);html+='<section style="border:1px solid var(--border);border-radius:var(--radius,10px);margin-bottom:8px;background:var(--bg2)"><h3 style="margin:0;padding:10px 12px;font-size:13px;background:var(--bg3);border-radius:var(--radius,10px) var(--radius,10px) 0 0">'+escape(dateLabel(day.date))+'</h3><div class="sv-ag-time-list">'+(rows.length?rows.map(row=>button(row,options)).join(''):'<span style="font-size:12px;color:var(--text3)">Sin eventos</span>')+'</div></section>';}
 return html+'</div>';
}
function render(events,dates,options={}){const model=layout(events,dates,options);let desktop='<div class="'+(options.day?'sv-ag-time-day-grid':'sv-ag-time-week-grid')+'">';const bandDays=model.days.filter(day=>day.allDay.length||day.untimed.length||day.segments.some(row=>!row.known));for(const day of bandDays)desktop+='<section style="border:1px solid var(--border);border-radius:8px;margin-bottom:8px;background:var(--bg2)"><h3 style="margin:0;padding:8px 12px;font-size:12px">'+escape(dateLabel(day.date))+'</h3>'+bands(day,options)+'</section>';desktop+=grid(model,options)+'</div>';const invalid=model.invalid.length?'<section class="sv-ag-time-list" aria-label="Eventos sin fecha válida"><strong style="font-size:12px;color:var(--amber)">Eventos sin fecha válida</strong>'+model.invalid.map(row=>button(row,options)).join('')+'</section>':'';return styles+'<div class="sv-ag-time-layout"'+(options.mobile?' style="--sv-ag-mobile:1"':'')+'>'+(options.day?desktop:options.mobile?mobile(model,options).replace('class="sv-ag-time-mobile"','class="sv-ag-time-mobile" style="display:block"'):desktop+mobile(model,options))+invalid+'</div>';}
function renderWeek(events,dates,options){return render(events,dates,options);}
function renderDay(events,date,options={}){return render(events,[date],{...options,day:true});}
// Identidad de la ficha abierta y de los cruces que el operador pudo confirmar.
function scheduleKey(row){
 return JSON.stringify([row.fbKey,row.tecnicoFbKey||'',row.tecnico||'',row.fecha||'',row.hora||'',row.horaFin||'',row.duracion||'']);
}
function scheduleConflicts(events,key,proposed){
 return events.filter(e=>!(e.ref&&String(e.fbKey)===key)&&overlaps(proposed,e))
  .map(e=>JSON.stringify([!!e.ref,e.tipo,e.ref?.tecnicoFbKey,e.titulo,scheduleKey(e)])).sort().join('\n');
}
return Object.freeze({interval,overlaps,scheduleKey,scheduleConflicts,layout,renderWeek,renderDay,durationMinutes,durationLabel});
});

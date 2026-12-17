(function(){
  function e(id){ return document.getElementById(id); }
  function arr(v){ return Array.isArray(v) ? v : Object.values(v || {}); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  function hoyISO(){ return typeof window.svFechaLocalISO === 'function' ? window.svFechaLocalISO() : new Date().toLocaleDateString('en-CA'); }
  function fechaISO(v){
    if(!v) return '';
    var s = String(v).trim();
    if(/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0,10);
    var m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if(m) return m[3] + '-' + String(m[2]).padStart(2,'0') + '-' + String(m[1]).padStart(2,'0');
    return s.slice(0,10);
  }
  function inicioSemana(d){
    var x = new Date(d + 'T00:00:00');
    var day = x.getDay();
    var diff = (day === 0 ? -6 : 1 - day);
    x.setDate(x.getDate() + diff);
    return typeof window.svFechaLocalISO === 'function' ? window.svFechaLocalISO(x) : x.toLocaleDateString('en-CA');
  }
  function finSemana(d){
    var x = new Date(inicioSemana(d) + 'T00:00:00');
    x.setDate(x.getDate() + 6);
    return typeof window.svFechaLocalISO === 'function' ? window.svFechaLocalISO(x) : x.toLocaleDateString('en-CA');
  }
  function matchPeriodoOT(o, periodo){
    if(!periodo || periodo === 'todos') return true;
    var f = fechaISO(o && o.fecha);
    if(!f) return false;
    var h = hoyISO();
    if(periodo === 'hoy') return f === h;
    if(periodo === 'mes') return f.slice(0,7) === h.slice(0,7);
    if(periodo === 'semana') return f >= inicioSemana(h) && f <= finSemana(h);
    return true;
  }
  function estadoNormal(o){ return String(o && o.estado || '').toLowerCase(); }
  function esCompletada(o){
    return typeof window.otEstaCerrada === 'function'
      ? window.otEstaCerrada(o)
      : ['completada','completado','con_observaciones','finalizada','finalizado','cerrada','cerrado','terminada','terminado'].indexOf(estadoNormal(o)) >= 0;
  }

  function empleadoEsTecnico(emp){
    if(!emp || emp.activo === false) return false;
    if(typeof window.spEmpleadoEsTecnico === 'function') return window.spEmpleadoEsTecnico(emp);
    var perfil = [emp.categoriaBase, emp.cargo, emp.categoria, emp.tipoEmpleado, emp.rol]
      .filter(Boolean).join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    return perfil.indexOf('TECNICO') >= 0;
  }

  function nombresTecnicos(){
    return Array.from(new Set(arr(window.empData)
      .filter(empleadoEsTecnico)
      .map(function(emp){ return String(emp.nombre || emp.nombreCompleto || '').trim(); })
      .filter(function(nombre){ return nombre && !/^(?:sin|no)\s+asignar$/i.test(nombre); }))).sort(function(a,b){ return a.localeCompare(b, 'es'); });
  }

  function cargarSelectorTecnicos(selector){
    if(!selector) return;
    var actual = selector.value || '';
    var nombres = nombresTecnicos();
    var firma = nombres.join('|');
    if(selector.dataset.otTecnicosFirma === firma) return;
    selector.innerHTML = '<option value="">Todos los técnicos</option>';
    nombres.forEach(function(nombre){
      var opt = document.createElement('option'); opt.value = nombre; opt.textContent = nombre; selector.appendChild(opt);
    });
    selector.dataset.otTecnicosFirma = firma;
    selector.value = nombres.indexOf(actual) >= 0 ? actual : '';
  }

  window.otFiltroRapido315 = function(tipo){
    var est = e('ot-filtro-estado');
    var per = e('ot-filtro-periodo');
    var tec = e('ot-filtro-tecnico');
    var busq = e('ot-busq');
    if(busq) busq.value = '';
    if(tec) tec.value = '';
    window._otFiltroEspecial315 = '';
    if(tipo === 'abiertas') { if(est) est.value = 'abiertas'; if(per) per.value = 'todos'; window._otFiltroEspecial315 = 'abiertas'; }
    if(tipo === 'hoy') { if(est) est.value = 'abiertas'; if(per) per.value = 'hoy'; window._otFiltroEspecial315 = 'abiertas'; }
    if(tipo === 'completadas') { if(est) est.value = 'completada'; if(per) per.value = 'todos'; }
    if(tipo === 'vencidas') { if(est) est.value = ''; if(per) per.value = 'todos'; window._otFiltroEspecial315 = 'vencidas'; }
    if(tipo === 'sin_tecnico') { if(est) est.value = ''; if(per) per.value = 'todos'; window._otFiltroEspecial315 = 'sin_tecnico'; }
    if(tipo === 'completadas_mes') { if(est) est.value = 'completada'; if(per) per.value = 'mes'; }
    if(typeof window.renderOTTabla === 'function') window.renderOTTabla();
  };

  var prevRenderAdmin = window._renderOTVistaAdmin;
  if(typeof prevRenderAdmin === 'function' && !prevRenderAdmin._sv315){
    window._renderOTVistaAdmin = function(filtro, hoy){
      var tbody = e('ot-tbody');
      if(!tbody) return prevRenderAdmin.apply(this, arguments);
      var busq = (e('ot-busq') || {}).value || '';
      var filtroTec = (e('ot-filtro-tecnico') || {}).value || '';
      var periodo = (e('ot-filtro-periodo') || {}).value || 'todos';
      var selTec = e('ot-filtro-tecnico');
      cargarSelectorTecnicos(selTec);
      var especial = window._otFiltroEspecial315 || '';
      var rows = arr(window.otData).filter(function(o){
        if(!o) return false;
        var est = estadoNormal(o);
        var mostrarAbiertas = especial === 'abiertas' || String(filtro || '').toLowerCase() === 'abiertas';
        var filtroNormal = String(filtro || '').toLowerCase();
        var matchFiltro = especial === 'vencidas'
          ? (!esCompletada(o) && !!fechaISO(o.fecha) && fechaISO(o.fecha) < hoy)
          : especial === 'sin_tecnico'
            ? (!esCompletada(o) && !String(o.tecnico || '').trim())
            : mostrarAbiertas
              ? !esCompletada(o)
              : (!filtro || (filtroNormal === 'completada' ? esCompletada(o) : est === filtroNormal));
        var matchTec = !filtroTec || String(o.tecnico || '') === String(filtroTec);
        var t = (String(o.id||'') + ' ' + String(o.cliente||'') + ' ' + String(o.tecnico||'')).toLowerCase();
        var matchBusq = !busq || t.indexOf(String(busq).toLowerCase()) >= 0;
        return matchFiltro && matchTec && matchBusq && matchPeriodoOT(o, periodo);
      });
      hoy = hoy || hoyISO();
      rows.sort(function(a,b){
        function score(o){
          var f = fechaISO(o && o.fecha);
          if(o && o.prioridad) return 0;
          if(f && f < hoy && !esCompletada(o)) return 1;
          if(f === hoy) return 2;
          if(f && f > hoy) return 3;
          return 4;
        }
        return score(a)-score(b) || String(fechaISO(a.fecha)||'9999').localeCompare(String(fechaISO(b.fecha)||'9999'));
      });
      var puedeEliminarOT = typeof window.tienePermiso === 'function'
        ? window.tienePermiso('ot.eliminar')
        : false;
      tbody.innerHTML = rows.map(function(o){
        var f = fechaISO(o.fecha);
        var esPrioridad = o.prioridad === true || o.prioridad === 'true';
        var esAtrasada = f && f < hoy && !esCompletada(o);
        var rowColor = esPrioridad || esAtrasada ? 'background:rgba(239,68,68,.06)' : f === hoy ? 'background:rgba(245,158,11,.04)' : '';
        var visitasPrev = (typeof window._contarVisitasPrevias === 'function') ? window._contarVisitasPrevias(o.cliente, o.dir, o.fbKey || o.id) : 0;
        var iconoRep = visitasPrev > 0 ? '<i class="ti ti-repeat" style="font-size:12px;color:var(--amber);margin-right:4px" title="Visita N°'+(visitasPrev+1)+'"></i>' : '';
        var key = esc(o.fbKey || o.id || '');
        return '<tr data-ot-row-key="'+key+'" style="'+rowColor+'">' +
          '<td style="text-align:center">'+(esPrioridad?'<i class="ti ti-flame" style="color:var(--red);font-size:14px"></i>':'')+(esAtrasada&&!esPrioridad?'<i class="ti ti-clock" style="color:var(--amber);font-size:14px"></i>':'')+'</td>' +
          '<td style="font-weight:500;font-family:monospace;font-size:12px">'+iconoRep+esc(o.id||'')+'</td>' +
          '<td>'+esc(o.cliente||'—')+'</td>' +
          '<td style="font-size:12px;color:var(--text3)">'+esc(o.tecnico||'Sin asignar')+'</td>' +
          '<td style="font-size:12px;color:'+(esAtrasada?'var(--red)':f===hoy?'var(--amber)':'var(--text3)')+'">'+esc(o.fecha ? (typeof window._mostrarFecha === 'function' ? window._mostrarFecha(o.fecha) : o.fecha) : 'Sin fecha')+(o.hora?' '+esc(o.hora):'')+'</td>' +
          '<td style="font-size:12px;color:var(--text3)">'+esc(o.tipoVisita||o.tipo||'—')+'</td>' +
          '<td data-ot-checklist-key="'+key+'" style="min-width:80px"><div class="progress-bar" style="margin:0"><div data-ot-checklist-bar class="progress-fill" style="width:'+(o.progreso||0)+'%"></div></div><div data-ot-checklist-pct style="font-size:10px;color:var(--text3);margin-top:2px">'+(o.progreso||0)+'%</div></td>' +
          '<td>'+ (typeof window.otBadge === 'function' ? window.otBadge(o) : esc(o.estado||'')) +'</td>' +
          '<td style="white-space:nowrap"><button class="btn btn-sm btn-icon" type="button" title="Abrir orden de trabajo" aria-label="Abrir orden de trabajo" data-ot-return-key="'+key+'" onclick="abrirOTConCarga(this.dataset.otReturnKey)"><i class="ti ti-eye" style="font-size:14px"></i></button>' +
            (puedeEliminarOT ? '<button class="btn btn-sm btn-icon" type="button" title="Eliminar orden de trabajo" aria-label="Eliminar orden de trabajo" onclick="eliminarOT(\''+key+'\',this)"><i class="ti ti-trash" style="font-size:14px"></i></button>' : '') +
          '</td>' +
        '</tr>';
      }).join('');
      if(!rows.length) tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;color:var(--text3);padding:20px">Sin órdenes</td></tr>';
    };
    window._renderOTVistaAdmin._sv315 = true;
  }

  window.filtrarOT = function(v){ window._otFiltroEspecial315 = ''; if(typeof window.renderOTTabla === 'function') window.renderOTTabla(v); };
  window.buscarOT = function(){ if(typeof window.renderOTTabla === 'function') window.renderOTTabla(); };
  window.filtrarOTTecnico = function(){ if(typeof window.renderOTTabla === 'function') window.renderOTTabla(); };
})();

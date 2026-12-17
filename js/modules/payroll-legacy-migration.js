// Fecha del alta SAC y eliminación de marcas recuperadas de períodos anteriores.
(function(){
  function sv347Today(){
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
  }
  var oldEliminar = window.eliminarRegistro;
  window.eliminarRegistro = async function(coleccion, fbKey){
    if (coleccion === 'gastos' && String(fbKey||'').indexOf('aguinaldo_recuperado__') === 0) {
      var m = String(fbKey).match(/^aguinaldo_recuperado__(.+)__(\d{4}_S[12])$/);
      if (!m) { notify('No se pudo identificar el aguinaldo recuperado'); return; }
      if (!await window.svConfirm('¿Eliminar esta marca de aguinaldo recuperada? Esto la quitará de sisventas/aguinaldos.')) return;
      if (!window.fbDB) { notify('Sin conexión'); return; }
      window.fbRemove(window.fbRef(window.fbDB, 'sisventas/aguinaldos/' + m[1] + '/' + m[2]))
        .then(function(){ notify('Aguinaldo recuperado eliminado'); })
        .catch(function(e){ notify('Error al eliminar: ' + e.message); });
      return;
    }
    return oldEliminar ? oldEliminar.apply(this, arguments) : undefined;
  };

  function sv347InjectFecha(){
    var modal = document.getElementById('modal-aguinaldo');
    if (!modal || document.getElementById('agu-fecha-registro')) return;
    var semSel = document.getElementById('agu-sem-sel');
    if (!semSel || !semSel.parentElement) return;
    var box = document.createElement('div');
    box.id = 'agu-fecha-box-347';
    box.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap';
    box.innerHTML = '<label style="font-size:13px;color:var(--text2);white-space:nowrap">Fecha de registro:</label>' +
      '<input type="date" id="agu-fecha-registro" value="' + sv347Today() + '" ' +
      'style="padding:6px 10px;border:0.5px solid var(--border2);border-radius:var(--radius);background:var(--bg);color:var(--text);font-size:13px;font-family:inherit">';
    semSel.parentElement.insertBefore(box, semSel.nextSibling);
  }
  document.addEventListener('sisventas:payroll-modal-opened',function(){ setTimeout(sv347InjectFecha,0); });

})();

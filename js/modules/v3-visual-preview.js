(function(){
  'use strict';
  function preparar(){
    var novedades=document.querySelector('.nav-item[onclick*="abrirHistorialActualizaciones"]');
    if(novedades && !novedades.dataset.v3Novedades){
      novedades.dataset.v3Novedades='1';
      var pill=document.createElement('span');
      pill.className='v3-release-pill';
      pill.textContent='V3';
      novedades.appendChild(pill);
    }
    if(typeof window.aplicarVersionSisVentas==='function') window.aplicarVersionSisVentas(document);
    var mensaje=document.getElementById('loading-msg');
    if(mensaje && /verificando sesión/i.test(mensaje.textContent||'')) mensaje.textContent='Preparando tu espacio de trabajo...';
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',preparar,{once:true});
  else preparar();
})();

'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const read=file=>fs.readFileSync(file,'utf8');
test('Marca 4 en arranque, acceso, menú, instalación y caché',()=>{
 const html=read('index.html'),css=read('css/v3-preview.css'),sw=read('sw.js');
 for(const brand of ['sv-boot-brand','login-brand','s-brand']){
  assert.ok(html.includes('class="'+brand+'">SisVentas <b class="sv-major">4</b>'));
 }
 assert.equal(JSON.parse(read('manifest.webmanifest')).short_name,'SisVentas 4');
 assert.doesNotMatch(css,/\.(?:s|login)-brand::?after\s*\{[^}]*content:\s*['"]\s*3/);
 for(const leaf of ['css/v3-preview.css','js/modules/v3-launch.js','js/modules/v3-visual-preview.js']){
  const url='./'+leaf+'?v=4.0.0';
  assert.ok(html.includes(url)&&sw.includes(url),leaf);
 }
});
for(const major of [3,4])test('Novedades indica V'+major+' una sola vez',()=>{
 const badges=[],item={dataset:{},appendChild:el=>badges.push(el)};
 const ctx={window:{SISVENTAS_PWA_VERSION:'v'+major+'.0.0'},document:{readyState:'complete',querySelector:()=>item,createElement:()=>({}),getElementById:()=>null}};
 for(let i=0;i<2;i++)vm.runInNewContext(read('js/modules/v3-visual-preview.js'),ctx);
 assert.deepEqual(badges.map(x=>x.textContent),['V'+major]);
});

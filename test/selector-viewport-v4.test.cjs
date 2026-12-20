'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
for(const [width,height,top,left] of [[1280,720,590,950],[390,844,200,30],[1280,720,100,50]]){
  test('La búsqueda rápida mide la lista llena antes de enfocar '+width+' y='+top,()=>{
    let content=0,renders=0,focused=false;
    const drop={style:{display:'none'},getBoundingClientRect(){
      const x=parseFloat(this.style.left),y=parseFloat(this.style.top);
      return {width:340,height:42+content,right:x+340,bottom:y+42+content};
    }};
    const fields={'prod-drop-global':drop,'prod-drop-inp':{focus(){focused=true;}}};
    const c={document:{getElementById:id=>fields[id],body:{}},innerWidth:width,innerHeight:height,
      _svLegacySelection:null,_prodDropTR:null,_crearDropGlobal(){},_renderDropGlobal(){renders++;content=240;}};
    c.window=c;
    load(c,['abrirSelectorProducto']);
    c.abrirSelectorProducto({closest:()=>({}),getBoundingClientRect:()=>({top,left,bottom:top+36})});
    assert.equal(renders,1);assert.equal(focused,true);
    assert.ok(drop.getBoundingClientRect().bottom<=height-8,'El último botón queda fuera de pantalla');
    assert.ok(drop.getBoundingClientRect().right<=width-8);
    assert.equal(parseFloat(drop.style.top),top+40+282<=height-8?top+40:top-286);
  });
}

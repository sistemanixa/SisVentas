'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');
const planner=require('../js/modules/exterior-preparation');

test('quita avisos anteriores y mantiene importes guardados y los cuatro tramos editables',()=>{
  const source=readFileSync(join(__dirname,'../js/modules/exterior-preparation.js'),'utf8');
  const labels=source.match(/^  const tripLabels=.*$/m)?.[0];
  const start=source.indexOf('    function expenseForm('),end=source.indexOf('    function equivalentHTML(',start);
  assert.ok(labels&&start>=0&&end>start);
  const render=vm.runInNewContext(labels+'\n'+source.slice(start,end)+'\nexpenseForm',{
    remoteLabels:[],remoteTotal:planner.remoteTotal,hotelTotal:planner.hotelTotal,foodTotal:planner.foodTotal,
    num:Number,valid:value=>value!=null&&value!==''&&Number.isFinite(Number(value)),esc:String,money:String
  });
  const saved={bus:12000,airport:3500,tripTotalARS:15500};
  const markup=render(saved,'onsite');
  assert.doesNotMatch(markup,/data-legacy-trip|ep-legacy-trip|total anterior ida y vuelta/);
  for(const field of ['busOutbound','busReturn','airportOutbound','airportReturn']){
    assert.match(markup,new RegExp('data-param="'+field+'"'));
  }
  assert.doesNotMatch(markup,/data-param="tripTotalARS"|ep-trip-total/);
  assert.equal(planner.tripTotal(saved),15500);
  assert.equal(planner.tripTotal({...saved,busOutbound:7000,busReturn:8000}),18500);
  assert.equal(planner.tripTotal({...saved,busOutbound:7000,busReturn:8000,airportOutbound:2000,airportReturn:2500}),19500);
  assert.deepEqual(saved,{bus:12000,airport:3500,tripTotalARS:15500});
});

const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./helpers/sales-search-retention.cjs');
const Reader=require('../js/core/commercial-pages-reader.v1');
const {create}=require('./helpers/commercial-reader-metrics.cjs');
test('annual summary crosses 50, stops at January and preserves older matches',async()=>{
 const f=await create({count:720}),reader=Reader.create({sdk:f.sdk,capture:()=>f.session});
 const rev=f.data[Reader.ROOT+'/coverage'].revision;
 const year=await reader.yearSales('2026',rev);
 assert.equal(year.rows.length,700);assert.equal(year.all,false);
 const first=reader.localSales(year,{},null),second=reader.localSales(year,{},first.cursor);
 assert.equal(second.rows.length,50);assert.equal(new Set([...first.rows,...second.rows].map(r=>r.key)).size,100);
 assert.equal(reader.localSales(year,{text:'Gerardo'},null).conclusive,false);
 assert.equal(reader.localSales(year,{text:'Gerardo',month:'2026-11'},null).conclusive,true);
 assert.equal((await reader.searchSales({text:'Gerardo'})).rows.length,20);
});
test('a cancelled annual reader never returns partial results',async()=>{
 const f=await create({count:130}),reader=Reader.create({sdk:f.sdk,capture:()=>f.session});
 await assert.rejects(reader.yearSales('2026',f.data[Reader.ROOT+'/coverage'].revision,()=>reader.reset()),{name:'AbortError'});
});
test('a repeated exact search uses memory until revision changes',async()=>{
 const x=await fixture({live:true});
 await x.search('Gerardo');await x.search('');
 const before=x.f.calls.length;await x.search('Gerardo');
 assert.equal(x.rows().length,20);assert.equal(x.f.calls.length,before);
 const coverage=x.f.data[Reader.ROOT+'/coverage'];coverage.revision++;x.coverage(coverage);await x.host.ensure();
 assert.ok(x.f.calls.length>before);
});
test('another authorized reader reuses sales summaries only on the same revision and role',async()=>{
 const f=await create({count:140}),opts={sdk:f.sdk,capture:()=>f.session};
 const coverage=f.data[Reader.ROOT+'/coverage'];
 await Reader.create(opts).yearSales('2026',coverage.revision);
 f.session.route='dashboard';
 const rows=()=>f.calls.filter(c=>c.query).length,first=rows();
 await Reader.create(opts).page('sales',{take:5});
 assert.equal(rows(),first);
 coverage.revision++;
 await Reader.create(opts).page('sales',{take:5});
 assert.equal(rows(),first+1);
 coverage.revision--;f.session.permissionRevision=2;
 await Reader.create(opts).page('sales',{take:5});
 assert.equal(rows(),first+2);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { fovFromLens, nominalTireSize, planParameterDiscovery } from '../tools/parameter-discovery.mjs';
test('a car brief expands work without requesting technical numbers or pretending they are known',()=>{
 const p=planParameterDiscovery({profile:'vehicle',goal:'mobile arcade car'});
 const ids=p.tasks.map(x=>x.id);
 assert.ok(ids.includes('vehicle.dimensions')&&ids.includes('vehicle.tire.nominalRadius'));
 assert.ok(!ids.includes('vehicle.tire.force-curves'));
 assert.ok(ids.indexOf('vehicle.tire.code')<ids.indexOf('vehicle.tire.nominalRadius'));
 assert.ok(p.tasks.every(t=>t.value===null&&t.source===null&&t.status==='NOT_RESEARCHED'));
 assert.ok(!p.userDecisionOnly.includes('technical-parameter'));
});
test('dynamic vehicle research adds simulation sources, preserving source identity',()=>{
 const p=planParameterDiscovery({profile:'vehicle',goal:'credible cornering',vehicleModel:'dynamic',reference:{name:'reference car',modelYear:2022,variant:'sport',market:'JP'}});
 assert.equal(p.identity,'reference car 2022 sport JP');
 assert.ok(p.tasks.some(t=>t.id==='vehicle.tire.force-curves'));
 assert.ok(p.tasks.find(t=>t.id==='world.gravity').find.includes('不能覆盖'));
});
test('roughness and optical water are scoped to the renderer presentation',()=>{
 const p=planParameterDiscovery({profile:'render',goal:'match shore water in motion',wet:true});
 assert.ok(p.tasks.find(x=>x.id==='material.baseColor').find.includes('sRGB'));
 assert.ok(p.tasks.find(x=>x.id==='light.environment').find.includes('近似'));
 assert.ok(p.tasks.find(x=>x.id==='water.ior').find.includes('波段'));
 assert.ok(!planParameterDiscovery({profile:'render',goal:'opaque prop'}).tasks.some(x=>x.id.startsWith('water.')));
});
test('reject invalid custom graphs instead of silently leaving unexplained values',()=>{
 const a={id:'a',unit:'m',depends:['b'],find:'source',validate:'measure'};
 const b={...a,id:'b',depends:['a']};
 const brief={profile:'custom',goal:'test geometry'};
 assert.throws(()=>planParameterDiscovery({...brief,extra:[a,b]}),/cyclic/);
 assert.throws(()=>planParameterDiscovery({...brief,extra:[a]}),/missing/);
 assert.throws(()=>planParameterDiscovery({...brief,extra:[a,{...a,depends:[]}]}),/duplicate/);
});
test('derive tire geometry, not effective rolling radius, and reject invalid conversions',()=>{
 const t=nominalTireSize('235/45R18');
 assert.ok(Math.abs(t.nominalUnloadedRadiusM-.33435)<1e-12);
 assert.equal(t.effectiveRollingRadiusM,null);
 assert.equal(t.exactOriginal,false);
 assert.throws(()=>nominalTireSize('235/45R99'),/outside/);
 assert.ok(Math.abs(fovFromLens(36,50)-39.5977527)<1e-6);
 assert.throws(()=>fovFromLens(36,0));
});

// SPDX-License-Identifier: Apache-2.0
// Compare the exact released source against the candidate on one Node runtime.
// No timing threshold: correctness and structural allocation contracts are gates.
import {execFileSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, cpSync, rmSync, realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {Session} from 'node:inspector';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';

const BASE='db28c4b743f41b9192abacf1fb519034a7d233352c0b1173e4f10bf895d82d04';
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const git=(...args)=>execFileSync('git',args,{cwd:ROOT});
const digest=s=>createHash('sha256').update(s).digest('hex');
const N=1200;
const output=process.argv[2];
if(!output||process.argv.length!==3)throw Error('usage: node scripts/profile_gc.mjs NEW_OUTPUT_DIR');
const out=resolve(output);
const head=git('rev-parse','HEAD^{commit}').toString().trim();
if(process.env.FPSJS_EXPECTED_HEAD)assert.equal(head,process.env.FPSJS_EXPECTED_HEAD,'unexpected measured HEAD');
function assertClean(){
  assert.equal(git('rev-parse','HEAD^{commit}').toString().trim(),head,'measured HEAD changed');
  assert.equal(git('status','--porcelain','--untracked-files=all').toString(),'','dirty checkout');
  assert.equal(git('status','--porcelain','--ignored','--untracked-files=all','--','modules','vendor','scripts/profile_gc.mjs','scripts/profile-sites.mjs','package.json').toString(),'','dirty or ignored measured sources');
}
assertClean();
const {summarizeSites,profileURLNormalizer}=await import('./profile-sites.mjs');
mkdirSync(out); // refuse overwrite
const temporary=mkdtempSync(join(tmpdir(),'fpsjs-gc-baseline-'));
try {
  const normalizeURL=profileURLNormalizer(realpathSync(temporary),realpathSync(ROOT));
  assert.equal(git('rev-parse',BASE+'^{commit}').toString().trim(),BASE);
  git('diff','--exit-code',BASE,'--','vendor/vanillajs');
  for(const file of ['package.json','modules/proving-ground/index.js','modules/proving-ground/render.js']){
    const path=join(temporary,file);mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,git('show',BASE+':'+file));
  }
  cpSync(join(ROOT,'vendor'),join(temporary,'vendor'),{recursive:true});
  const candidate=await import('../modules/proving-ground/index.js');
  const {ReplayLog}=await import('../modules/proving-ground/replay-log.js');
  const {FrameSamples:CandidateSamples}=await import('../modules/proving-ground/render.js');
  const old=await import(pathToFileURL(join(temporary,'modules/proving-ground/index.js')).href);
  const {FrameSamples:OldSamples}=await import(pathToFileURL(join(temporary,'modules/proving-ground/render.js')).href);

  function workload(kind,count=N,observe=null){
    const legacy=kind==='baseline',api=legacy?old:candidate;
    const world=new api.ProvingGround(),samples=legacy?new OldSamples():new CandidateSamples();
    const events=legacy?[]:null,tape=legacy?null:new ReplayLog(world),cmd=[...api.NEUTRAL];
    let cancellations=0;
    // Keep the workload's target selection away from a completed range:
    // rotating/crouching/movement, hits, reloads and cancellations are real.
    for(let i=0;i<count;i++){
      cmd[0]=i%240<80?1:i%240<160?-1:0;
      cmd[1]=i%180<60?-1:i%180<120?1:0;
      cmd[2]=i%2?.013:-.011;cmd[3]=i%2?.0007:-.0006;
      cmd[4]=+(i%97===0);cmd[5]=+(i%53<12);cmd[6]=+(i%29<5);
      cmd[7]=+(i%31===0);cmd[8]=+(i%181===0);cmd[9]=+(i%67<13);
      // First neutral interval exercises confirmed hits before the movement
      // stress; the rest of the range must remain playable for all samples.
      if(i<60){cmd.fill(0);cmd[7]=+(i===2||i===24);cmd[8]=+(i===48);}
      const accepted=legacy?world.step(cmd):tape.step(cmd);
      assert.equal(accepted,true,'fixture ended early');
      if(legacy)events.push(cmd.slice());
      if(observe)observe('step',world.tick,world.snapshot());
      if(i%113===112){
        if(legacy){world.cancel();events.push(null);}else tape.cancel();cancellations++;
        if(observe)observe('cancel',world.tick,world.snapshot());
      }
      samples.add(10+(i*17)%23/10);
      if(i%60===59){const p95=samples.p95();if(observe)observe('p95',world.tick,p95);}
    }
    return {world,tape,events,cancellations,samples};
  }
  function finish(kind,w){
    const snapshot=w.world.snapshot();
    const json=kind==='baseline'?JSON.stringify({format:old.REPLAY_FORMAT,pin:old.PIN,events:w.events,result:snapshot}):w.tape.serialize();
    return {snapshot,json,storage:kind==='baseline'?
      {ticks:w.world.tick,cancellations:w.cancellations,recordedCommandArrays:w.events.filter(Array.isArray).length}:
      w.tape.stats()};
  }
  // Independent v0.1.0 oracle, every tick including cancellation boundaries.
  const expected=[];
  const reference=finish('baseline',workload('baseline',N,(phase,tick,value)=>expected.push({phase,tick,value})));
  let index=0;
  const actual=finish('candidate',workload('candidate',N,(phase,tick,value)=>{
    assert.deepEqual({phase,tick,value},expected[index++],`parity mismatch: ${phase} at tick ${tick}`);
  }));
  assert.equal(index,expected.length);
  assert.equal(expected.filter(e=>e.phase==='step').length,N);
  assert.equal(expected.filter(e=>e.phase==='cancel').length,Math.floor(N/113));
  assert.equal(expected.filter(e=>e.phase==='p95').length,Math.floor(N/60));
  assert.ok(reference.snapshot.hits>=2,'fixture must exercise confirmed damage');assert.equal(actual.json,reference.json);
  assert.deepEqual(candidate.verifyReplay(reference.json),reference.snapshot);
  // Recorder-reported structure, not independent heap-retention evidence.
  assert.equal(actual.storage.chunks,Math.ceil(N/256));
  assert.equal(actual.storage.typedBytes,candidate.MAX_TICKS+1+Math.ceil(N/256)*256*24);
  expected.length=0;

  // Warm each implementation; alternate order for uninstrumented elapsed-time samples.
  for(const kind of ['baseline','candidate'])workload(kind,240);
  const timing=[];
  for(const order of [['baseline','candidate'],['candidate','baseline']]){
    for(const kind of order){
      const cpuStart=process.cpuUsage(),start=performance.now();
      const w=workload(kind);const elapsedMs=performance.now()-start,cpu=process.cpuUsage(cpuStart);
      const result=finish(kind,w);assert.equal(result.json,reference.json);
      timing.push({kind,elapsedMs,cpuUserMs:cpu.user/1000,cpuSystemMs:cpu.system/1000});
    }
  }

  // Sampling is observational and separated from timing. Sampled live
  // allocations are not all allocated bytes, retained heap size or GC pauses.
  async function sample(kind){
    const session=new Session();session.connect();
    const post=(method,params={})=>new Promise((ok,fail)=>session.post(method,params,(err,result)=>err?fail(err):ok(result)));
    let w,profile;
    try{
      await post('HeapProfiler.startSampling',{samplingInterval:1024});
      w=workload(kind);
      ({profile}=await post('HeapProfiler.stopSampling'));
    }finally{session.disconnect();}
    assert.equal(finish(kind,w).json,reference.json);
    const {sampledBytes,topSites}=summarizeSites(profile.head,normalizeURL);
    return {kind,samplingInterval:1024,sampledBytes,sampleCount:profile.samples.length,topSites};
  }
  const allocations=[await sample('baseline'),await sample('candidate')];
  // Our own staging directory may be inside the checkout (TMPDIR).
  // Remove it before checking provenance; never ignore arbitrary dirty files.
  rmSync(temporary,{recursive:true,force:true});
  assertClean();
  const report={format:'fpsjs.gc.001.v2',baseline:BASE,head,cleanCheckout:true,
    node:process.version,v8:process.versions.v8,platform:process.platform,arch:process.arch,ticks:N,
    combat:{shots:reference.snapshot.shots,hits:reference.snapshot.hits,remaining:reference.snapshot.remaining},
    parity:{everyTick:true,everyCancellation:true,replayBytes:true,quantiles:true,replaySHA256:digest(reference.json),
      finalSnapshotSHA256:digest(JSON.stringify(reference.snapshot))},
    storage:{baseline:reference.storage,candidate:actual.storage},
    timing,allocations,limitations:['Node simulation and replay recording: elapsed wall time and process CPU usage, not browser frame delivery or GPU time',
      'Recorder storage statistics are implementation-reported; candidate retained array count is not independently measured',
      'No explicit GC in uninstrumented trials; V8 sampling may trigger collection',
      'V8 statistical sampled live allocations; not cumulative allocations or GC pause duration',
      'Top sites aggregate sampled bytes by displayed function, URL and line across all caller stacks before ranking',
      'small alternating trials; no performance threshold or general speedup claim',
      'export deliberately outside timed/sampled loop; arrays materialised on demand']};
  const reportText=JSON.stringify(report,null,2)+'\n';
  writeFileSync(join(out,'report.json'),reportText);
  writeFileSync(join(out,'SHA256SUMS'),digest(reportText)+'  report.json\n');
  console.log(reportText);
} finally {rmSync(temporary,{recursive:true,force:true});}

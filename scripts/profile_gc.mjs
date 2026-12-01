// SPDX-License-Identifier: Apache-2.0
// Compare the exact released source against the candidate on one Node runtime.
// No timing threshold: correctness and structural allocation contracts are gates.
import {execFileSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, cpSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {Session} from 'node:inspector';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import * as candidate from '../modules/proving-ground/index.js';
import {ReplayLog} from '../modules/proving-ground/replay-log.js';
import {FrameSamples as CandidateSamples} from '../modules/proving-ground/render.js';

const BASE='db28c4b743f41b9192abacf1fb519034a7d233352c0b1173e4f10bf895d82d04';
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const git=(...args)=>execFileSync('git',args,{cwd:ROOT});
const digest=s=>createHash('sha256').update(s).digest('hex');
const N=1200;
const output=process.argv[2];
if(!output||process.argv.length!==3)throw Error('usage: node scripts/profile_gc.mjs NEW_OUTPUT_DIR');
const out=resolve(output);
mkdirSync(out); // refuse overwrite
const temporary=mkdtempSync(join(tmpdir(),'fpsjs-gc-baseline-'));
try {
  assert.equal(git('rev-parse',BASE+'^{commit}').toString().trim(),BASE);
  git('diff','--exit-code',BASE,'--','vendor/vanillajs');
  for(const file of ['package.json','modules/proving-ground/index.js','modules/proving-ground/render.js']){
    const path=join(temporary,file);mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,git('show',BASE+':'+file));
  }
  cpSync(join(ROOT,'vendor'),join(temporary,'vendor'),{recursive:true});
  const old=await import(pathToFileURL(join(temporary,'modules/proving-ground/index.js')).href);
  const {FrameSamples:OldSamples}=await import(pathToFileURL(join(temporary,'modules/proving-ground/render.js')).href);

  function workload(kind,count=N,observe=null){
    const legacy=kind==='baseline',api=legacy?old:candidate;
    const world=new api.ProvingGround(),samples=legacy?new OldSamples():new CandidateSamples();
    const events=legacy?[]:null,tape=legacy?null:new ReplayLog(world),cmd=[...api.NEUTRAL];
    let quantile=0,cancellations=0;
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
      if(i%113===112){if(legacy){world.cancel();events.push(null);}else tape.cancel();cancellations++;}
      samples.add(10+(i*17)%23/10);
      if(i%60===59)quantile+=samples.p95();
      if(observe)observe(world.snapshot());
    }
    return {world,tape,events,quantile,cancellations,samples};
  }
  function finish(kind,w){
    const snapshot=w.world.snapshot();
    const json=kind==='baseline'?JSON.stringify({format:old.REPLAY_FORMAT,pin:old.PIN,events:w.events,result:snapshot}):w.tape.serialize();
    return {snapshot,json,quantile:w.quantile,storage:kind==='baseline'?
      {ticks:w.world.tick,cancellations:w.cancellations,retainedCommandArrays:w.world.tick}:
      w.tape.stats()};
  }
  // Independent v0.1.0 oracle, every tick including cancellation boundaries.
  const expected=[];
  const reference=finish('baseline',workload('baseline',N,s=>expected.push(s)));
  let index=0;
  const actual=finish('candidate',workload('candidate',N,s=>assert.deepEqual(s,expected[index++])));
  assert.equal(index,N);assert.ok(reference.snapshot.hits>=2,'fixture must exercise confirmed damage');assert.equal(actual.json,reference.json);assert.equal(actual.quantile,reference.quantile);
  assert.deepEqual(candidate.verifyReplay(reference.json),reference.snapshot);
  assert.equal(actual.storage.retainedCommandArrays,0);
  assert.equal(actual.storage.chunks,Math.ceil(N/256));
  expected.length=0;

  // Warm each implementation; alternate order for uninstrumented CPU samples.
  for(const kind of ['baseline','candidate'])workload(kind,240);
  const timing=[];
  for(const order of [['baseline','candidate'],['candidate','baseline']]){
    for(const kind of order){
      const start=performance.now();const w=workload(kind);const elapsedMs=performance.now()-start;
      const result=finish(kind,w);assert.equal(result.json,reference.json);
      timing.push({kind,elapsedMs});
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
    const sites=[];
    function walk(node){
      if(node.selfSize>0){const frame=node.callFrame;sites.push({
        function:frame.functionName,url:frame.url.replace(temporary,'<baseline>').replace(ROOT,'<candidate>'),
        line:frame.lineNumber+1,sampledBytes:node.selfSize});}
      for(const child of node.children??[])walk(child);
    }
    walk(profile.head);sites.sort((a,b)=>b.sampledBytes-a.sampledBytes);
    return {kind,samplingInterval:1024,sampledBytes:sites.reduce((n,s)=>n+s.sampledBytes,0),
      sampleCount:profile.samples.length,topSites:sites.slice(0,25)};
  }
  const allocations=[await sample('baseline'),await sample('candidate')];
  const report={format:'fpsjs.gc.001.v1',baseline:BASE,head:git('rev-parse','HEAD').toString().trim(),
    node:process.version,v8:process.versions.v8,platform:process.platform,arch:process.arch,ticks:N,
    combat:{shots:reference.snapshot.shots,hits:reference.snapshot.hits,remaining:reference.snapshot.remaining},
    parity:{everyTick:true,replayBytes:true,quantiles:true,replaySHA256:digest(reference.json),
      finalSnapshotSHA256:digest(JSON.stringify(reference.snapshot))},
    storage:{baseline:reference.storage,candidate:actual.storage},
    timing,allocations,limitations:['Node CPU simulation and replay recording, not browser frame delivery or GPU time',
      'V8 statistical sampled live allocations; not cumulative allocations or GC pause duration',
      'small alternating trials; no performance threshold or general speedup claim',
      'export deliberately outside timed/sampled loop; arrays materialised on demand']};
  const reportText=JSON.stringify(report,null,2)+'\n';
  writeFileSync(join(out,'report.json'),reportText);
  writeFileSync(join(out,'SHA256SUMS'),digest(reportText)+'  report.json\n');
  console.log(reportText);
} finally {rmSync(temporary,{recursive:true,force:true});}

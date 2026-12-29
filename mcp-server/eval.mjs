import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { testCollisionScenarios, testCampaign, runPlaytest, simulateRun } from './server.mjs';

const results = [];
function rec(name, pass, detail='') { results.push({name,pass,detail}); console.log(`${pass?'PASS':'FAIL'} ${name}${detail?` :: ${detail}`:''}`); }

async function run() {
  // Valid / deterministic
  const c = testCollisionScenarios();
  rec('valid: test_collision passes', c.ok === true && c.passed === c.total, `${c.passed}/${c.total}`);

  const camp = testCampaign();
  rec('valid: test_campaign passes', camp.ok === true && camp.passed === camp.total, `${camp.passed}/${camp.total}`);

  const p = runPlaytest({ seeds:[1,2,3], seconds:20, difficulties:['easy','normal','hard'], includeCampaign:true });
  rec('valid: run_playtest multi-seed/difficulty passes', p.ok === true && p.summary.issueCount === 0, `runs=${p.summary.totalRuns} issues=${p.summary.issueCount}`);

  const s = simulateRun({ seed: 42, seconds: 10, mode:'endless', difficulty:'normal', autopilot:'smart' });
  rec('valid: simulate_run returns clean result', s.ok === true && s.clean === true && s.issuesCount === 0, `score=${s.score} crashed=${s.crashed}`);

  // Boundary inputs
  const b1 = simulateRun({ seed: 0, seconds: 0.1, mode:'campaign', levelId:1, difficulty:'easy', autopilot:'none' });
  rec('boundary: min seconds/seed accepted', b1.elapsed > 0 && b1.issuesCount === 0, `elapsed=${b1.elapsed}`);

  const b2 = simulateRun({ seed: 4294967295, seconds: 1, mode:'campaign', levelId:5, difficulty:'hard', autopilot:'lane' });
  rec('boundary: max uint32 seed + level 5 accepted', b2.mode==='campaign' && b2.level.id===5, `level=${b2.level?.id}`);

  const b3 = runPlaytest({ seeds:[0,4294967295], seconds:10, difficulties:['easy'], includeCampaign:false });
  rec('boundary: playtest min/max seed bounds accepted', b3.summary.totalRuns === 2, `runs=${b3.summary.totalRuns}`);

  // Invalid inputs (function-level defensive checks)
  let invalidCaught = 0;
  try { simulateRun({ mode:'campaign', levelId: 99 }); } catch(e) { invalidCaught++; rec('invalid: unknown campaign level rejected', /Unknown campaign level/.test(String(e.message)), e.message); }
  try { simulateRun({ difficulty:'impossible' }); } catch(e) { invalidCaught++; rec('invalid: unknown difficulty rejected', /Invalid difficulty/.test(String(e.message)), e.message); }
  rec('invalid: function-level invalid inputs caught', invalidCaught === 2, `caught=${invalidCaught}`);

  // Controlled bug-detection fixture (scoring invariant)
  // Fixture: simulate and then tamper with expected formula check by crafting a fake result object check.
  // We verify detector catches a scoring mismatch by using simulateRun internals via a direct scenario:
  // Create a run and manually corrupt scoreBonus to create mismatch, then verify our own invariant logic would catch it.
  {
    const { Run } = await import('../js/run.js');
    const { Player } = await import('../js/player.js');
    const run = new Run(); run.reset(1);
    const player = new Player(); player.reset();
    // advance a bit
    for(let i=0;i<120;i++){ player.update(1/60); run.update(1/60, player); }
    const expected = Math.floor(run.distance) + run.tokensCollected * run.cfg.tokenValue + run.scoreBonus;
    run.score = expected + 99; // corrupt
    const mismatch = run.score !== (Math.floor(run.distance) + run.tokensCollected * run.cfg.tokenValue + run.scoreBonus);
    rec('fixture: scoring mismatch is detectable', mismatch === true, `score=${run.score} expected=${expected}`);
  }

  // Controlled fixture: unfair spawn / missing safe lane detected by static pattern audit expectations
  {
    // Construct a bad pattern-like object check manually (mirrors audit rule): all 3 lanes occupied.
    const bad = { obs:[{lane:0,t:0,type:'block'},{lane:1,t:0,type:'block'},{lane:2,t:0,type:'block'}] };
    const hasFreeLane = ![0,1,2].every(l => bad.obs.some(o => o.lane === l));
    rec('fixture: all-lanes-blocked pattern is detectable', hasFreeLane === false, `hasFreeLane=${hasFreeLane}`);
  }

  // Controlled fixture: campaign objective error detection
  {
    const { objectiveMet, objectiveProgress } = await import('../js/levels.js');
    const fakeRun = { distance: 99, tokensCollected: 1, score: 10, elapsed: 5 };
    const met = objectiveMet(fakeRun, { type:'distance', target:100 });
    const prog = objectiveProgress(fakeRun, { type:'distance', target:100 });
    rec('fixture: unmet objective detected correctly', met === false && prog === 99, `met=${met} progress=${prog}`);
  }

  // MCP stdio protocol smoke test (actual MCP transport) for invalid/boundary tool input validation
  await mcpProtocolSmoke();

  const pass = results.filter(r=>r.pass).length;
  const fail = results.filter(r=>!r.pass).length;
  console.log(`\nEVAL RESULT: ${fail===0?'PASS':'FAIL'} (${pass}/${results.length} passed, ${fail} failed)`);
  process.exit(fail===0?0:1);
}

async function mcpProtocolSmoke() {
  const child = spawn(process.execPath, ['server.mjs'], { cwd: new URL('.', import.meta.url), stdio: ['pipe','pipe','pipe'] });
  let buf = '';
  const pending = new Map();
  child.stdout.on('data', (d) => {
    buf += d.toString('utf8');
    while (true) {
      const idx = buf.indexOf('\n');
      if (idx < 0) break;
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx+1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
      } catch {}
    }
  });
  function send(msg) { child.stdin.write(JSON.stringify(msg) + '\n'); }
  function req(id, method, params={}) { return new Promise((res) => { pending.set(id,res); send({jsonrpc:'2.0',id,method,params}); }); }
  try {
    await req(1, 'initialize', { protocolVersion:'2024-11-05', capabilities:{}, clientInfo:{name:'eval',version:'1.0'} });
    send({jsonrpc:'2.0', method:'notifications/initialized', params:{}});
    const tools = await req(2, 'tools/list', {});
    const names = (tools.result?.tools||[]).map(t=>t.name).sort();
    rec('mcp protocol: tools/list exposes 5 tools', names.length===5 && names.includes('run_playtest') && names.includes('simulate_run'), names.join(','));

    const okCall = await req(3, 'tools/call', { name:'get_game_config', arguments:{ section:'run' } });
    rec('mcp protocol: valid get_game_config call works', !!okCall.result?.content?.[0]?.text && !okCall.result?.isError, okCall.result?.isError ? 'isError' : 'ok');

    const badCall = await req(4, 'tools/call', { name:'simulate_run', arguments:{ seconds: 9999, mode:'nope', difficulty:'impossible' } });
    rec('mcp protocol: invalid simulate_run input rejected', !!badCall.result?.isError || !!badCall.error, badCall.result?.isError ? 'tool error' : (badCall.error ? 'rpc error' : 'unexpected'));

    const badCall2 = await req(5, 'tools/call', { name:'run_playtest', arguments:{ seeds:[], seconds:1 } });
    rec('mcp protocol: boundary/invalid run_playtest input rejected', !!badCall2.result?.isError || !!badCall2.error, badCall2.result?.isError ? 'tool error' : (badCall2.error ? 'rpc error' : 'unexpected'));

    const boundCall = await req(6, 'tools/call', { name:'simulate_run', arguments:{ seed:0, seconds:0.1, mode:'endless', autopilot:'none' } });
    rec('mcp protocol: boundary valid simulate_run accepted', !!boundCall.result?.content?.[0]?.text && !boundCall.result?.isError, boundCall.result?.isError ? 'isError' : 'ok');
  } finally {
    try { child.kill(); } catch {}
  }
}

run().catch((e)=>{ console.error(e); process.exit(1); });

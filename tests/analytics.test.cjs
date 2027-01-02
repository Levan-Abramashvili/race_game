const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
assert(process.env.ANALYTICS_TEST_BUILD, 'Use npm run test:analytics');
const root = require('node:fs').realpathSync(process.env.ANALYTICS_TEST_BUILD);

function setup({ dev = false, host = 'game.example', consent, counter = 12345678, loaded = true, brokenStorage = false } = {}) {
  for (const key of Object.keys(require.cache)) if (key.startsWith(root + path.sep)) delete require.cache[key];
  global.__ANALYTICS_DEV__ = dev;
  const values = new Map(consent ? [['racer_analytics_consent_v1', consent]] : []);
  global.localStorage = {
    getItem(key) { if (brokenStorage) throw Error('blocked'); return values.get(key) ?? null; },
    setItem(key, value) { if (brokenStorage) throw Error('blocked'); values.set(key, value); },
  };
  const calls = [], scripts = [], elements = new Map();
  const element = () => ({ hidden: true, addEventListener() {} });
  for (const id of ['analytics-notice', 'analytics-allow', 'analytics-deny']) elements.set(id, element());
  global.window = { addEventListener() {}, location: { hostname: host }, ...(loaded ? { ym: (...args) => calls.push(args) } : {}) };
  global.document = { hidden: false, getElementById: id => elements.get(id), createElement: element, head: { appendChild: s => scripts.push(s) } };
  global.requestAnimationFrame = () => {};
  const config = require(path.join(root, 'analytics-config.js')).ANALYTICS_CONFIG;
  config.counterId = counter;
  const analytics = require(path.join(root, 'analytics.js'));
  return { ...analytics, calls, scripts, elements, values };
}

test('No script or goals after previous refusal; refusal does not prevent playing', () => {
  const a = setup({ loaded: false, consent: "denied" }); a.initAnalytics();
  assert.equal(a.scripts.length, 0); assert.equal(a.track('game_start', { run_id: 'a' }), false);
  assert.equal(a.elements.get('analytics-notice').hidden, true);
  a.setAnalyticsConsent('denied'); assert.equal(a.scripts.length, 0);
});

test('Automatic startup initializes once, sends safe context, and can be withdrawn', () => {
  const a = setup(); a.initAnalytics(); a.initAnalytics(); assert.equal(a.values.size, 0);
  assert.equal(a.calls.filter(x => x[1] === 'init').length, 1);
  assert.equal(a.calls[0][2].webvisor, false); assert.equal(a.calls[0][2].clickmap, false);
  assert(a.track('game_over', { run_id: 'a', score: 25, email: 'not-sent', x: 100, bad: Infinity }));
  const goal = a.calls.find(x => x[1] === 'reachGoal');
  assert.deepEqual(goal.slice(0,3), [12345678, 'reachGoal', 'game_over']);
  assert.deepEqual(goal[3], { game_version: '0.5.0', run_id: 'a', score: 25 });
  a.setAnalyticsConsent('denied'); assert.equal(a.calls.at(-1)[1], 'destruct');
  assert.equal(a.track('game_start'), false);
});

test('Async queue is bounded and blocked script never crashes gameplay', () => {
  const a = setup({ loaded: false, consent: 'granted' }); a.initAnalytics();
  assert.equal(a.scripts.length, 1); assert.equal(a.scripts[0].async, true);
  assert.equal(a.scripts[0].src, 'https://mc.yandex.ru/metrika/tag.js');
  for (let i=0;i<1000;i++) a.track('game_start', { run_id: String(i) });
  assert.equal(window.ym.a.length, 64);
  a.scripts[0].onerror(); assert.equal(window.ym.a.length, 0); assert.equal(a.track('game_start'), false);
});

test('Counter missing, localhost, storage restrictions and ym failures are safe', () => {
  for (const options of [{ counter:0 }, { host:'localhost' }, { host:'127.0.0.1' }, { host:'[::1]' }]) {
    const a=setup({ ...options, consent:'granted' }); a.initAnalytics();
    assert.equal(a.calls.length,0); assert.equal(a.track('game_start'),false);
  }
  const a=setup({ brokenStorage:true }); assert.doesNotThrow(()=>a.initAnalytics());
  assert.doesNotThrow(()=>a.setAnalyticsConsent('granted'));
  window.ym=()=>{throw Error('blocked')}; assert.equal(a.track('game_start'),false);
});

test('Run lifecycle deduplicates phases/results and links defeat to new attempt', () => {
  setup(); const {RunTelemetry}=require(path.join(root,'game/telemetry.js'));
  const events=[];let id=0;const t=new RunTelemetry((event,p)=>{events.push([event,p]);return true},()=>String(++id));
  t.begin({mode:'levels',level:1}); t.phase(2,{score:10});t.phase(2,{score:10});t.phase(3,{score:20});
  t.finish('defeat',{score:42,phase:3,duration_sec:12});t.finish('defeat',{});t.phase(3,{});
  t.begin({mode:'levels',level:1});
  assert.deepEqual(events.map(x=>x[0]),['game_start','phase_2_reached','phase_3_reached','game_over','restart','game_start']);
  for(const [,p] of events.slice(0,5))assert.equal(p.run_id,'1');
  assert.equal(events[4][1].next_run_id,'2');assert.equal(events[5][1].run_id,'2');
  t.finish('victory',{score:80});t.begin({mode:'levels',level:2});
  assert.equal(events.filter(x=>x[0]==='restart').length,1);
});

test('Consent granted mid-run does not create orphan phase/result events', () => {
  setup();const {RunTelemetry}=require(path.join(root,'game/telemetry.js'));
  const events=[];let permitted=false;const t=new RunTelemetry((event,p)=>{if(permitted)events.push([event,p]);return permitted});
  t.begin({});permitted=true;t.phase(2,{});t.finish('defeat',{});assert.equal(events.length,0);
  t.begin({});assert.deepEqual(events.map(x=>x[0]),['game_start']);
});

function gameFixture() {
  setup({dev:true,host:'localhost'});
  const {RacerGame}=require(path.join(root,'game/RacerGame.js'));
  const game=new RacerGame({width:500,height:820,getContext:()=>({})});
  const events=[];const debug=console.debug;
  console.debug=(tag,event,params)=>{if(tag==='[analytics]')events.push([event,params])};
  return {game,events,cleanup(){console.debug=debug;game.saveCoins()}};
}

test('Actual defeat and restart capture result before reset, including a menu detour', () => {
  const {game:g,events,cleanup}=gameFixture();
  try {
    g.startGame();g.score=42;g.lives=1;g.enemies=[{...g.player,lane:1,own:0,kind:'car',accent:'#fff'}];
    g.update();assert(g.gameOver);g.update();
    const result=events.find(x=>x[0]==='game_over')[1];assert.equal(result.score,42);assert.equal(result.outcome,'defeat');
    g.returnToMenu();g.startGame();
    assert.deepEqual(events.map(x=>x[0]),['game_start','game_over','restart','game_start']);
    assert.notEqual(events[0][1].run_id,events[3][1].run_id);
    assert.equal(events[2][1].next_run_id,events[3][1].run_id);
  } finally {cleanup()}
});

test('Pause time excluded; confirmed exit emitted once; phase event emitted once', () => {
  const {game:g,events,cleanup}=gameFixture();
  try {
    let now=0;g.telemetry.clock=()=>now;
    g.startGame();g.frame=120;now=2000;g.enterPhase(2);g.enterPhase(2);g.pauseGame();
    now=62000;for(let i=0;i<60;i++)g.update();
    g.pauseAction(true);assert(!events.some(x=>x[0]==='game_over'));
    g.pauseAction(false);assert(!events.some(x=>x[0]==='game_over'));
    g.pauseAction(true);g.pauseAction(true);g.returnToMenu();
    const endings=events.filter(x=>x[0]==='game_over');assert.equal(endings.length,1);
    assert.equal(endings[0][1].outcome,'abandoned');assert.equal(endings[0][1].duration_sec,2);
    assert.equal(events.filter(x=>x[0]==='phase_2_reached').length,1);
  } finally {cleanup()}
});

test('Victory contains final bonus and stars; next level is not defeat restart', () => {
  const {game:g,events,cleanup}=gameFixture();
  try {
    g.startGame();g.score=42;g.completeLevel();g.nextLevel();
    const end=events.find(x=>x[0]==='game_over')[1];assert.equal(end.outcome,'victory');assert.equal(end.score,542);
    assert(end.stars>=1&&end.stars<=3);assert(!events.some(x=>x[0]==='restart'));
    assert.equal(events.at(-1)[1].level,2);
  } finally {cleanup()}
});

test('Garage tracks confirmed changes only; pickups and frames do not spam goals', () => {
  const {game:g,events,cleanup}=gameFixture();
  try {
    g.totalCoins=0;g.chooseCar(1);assert.equal(events.length,0);
    g.totalCoins=10000;g.chooseCar(1);g.chooseCar(1);g.chooseCar(0);
    assert.equal(events.length,2);assert.equal(events[0][1].purchased,true);assert.equal(events[1][1].purchased,false);
    assert(!('run_id' in events[0][1]));assert.equal(events[0][1].screen,'garage');
    g.startGame();events.length=0;g.spawnEnemy=g.spawnBonus=g.spawnCoinLine=()=>{};
    for(let i=0;i<120;i++)g.update();
    g.bonuses=[{...g.player,kind:'coin',pulse:0}];g.update();
    assert.equal(g.coins,1);assert.equal(events.length,0);
  } finally {cleanup()}
});


test('Active duration uses monotonic time and excludes pauses/hidden intervals', () => {
  setup();const {RunTelemetry}=require(path.join(root,'game/telemetry.js'));
  const events=[];let now=0;const t=new RunTelemetry((e,p)=>{events.push([e,p]);return true},()=> 'timed',()=>now);
  t.begin({});now=2500;t.pause();now=62500;t.pause();t.resume();now=63500;
  t.phase(2,{});assert.equal(events.at(-1)[1].elapsed_sec,3.5);
  t.finish('defeat',{});now=999999;t.resume();t.finish('defeat',{});
  assert.equal(events.at(-1)[1].duration_sec,3.5);
});

test('Saved choice hides prompt until privacy link is opened', () => {
  for (const consent of [undefined, 'granted', 'denied']) {
    const a = setup({ consent });
    a.initAnalytics();
    assert.equal(a.elements.get('analytics-notice').hidden, true);
    const b = setup({ consent });
    window.location.hash = '#privacy';
    window.history = { replaceState() {} };
    b.initAnalytics();
    assert.equal(b.calls.length, 0);
    assert.equal(b.elements.get('analytics-notice').hidden, false);
  }
});

'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const ENV=require('../src/real-world-environment.js');

test('weather codes map to the game weather vocabulary without inventing snow support',()=>{
 assert.equal(ENV.weatherKind(0),'clear');
 assert.equal(ENV.weatherKind(3),'clear');
 assert.equal(ENV.weatherKind(45),'mist');
 assert.equal(ENV.weatherKind(61),'rain');
 assert.equal(ENV.weatherKind(95),'rain');
 assert.equal(ENV.weatherKind(null),'unknown');
 assert.equal(ENV.weatherKind(999),'unknown');
});

test('Mount Vernon local time is normalized to a 0-24 game clock',()=>{
 const date=new Date('2026-11-28T18:45:00Z');
 const value=ENV.hourInZone(date,'America/Indiana/Tell_City');
 assert.ok(value>=12&&value<14);
 assert.equal(ENV.hourInZone(new Date('invalid'),'America/Indiana/Tell_City'),null);
});

test('sync is opt-in, exposes provider status, and stops its timers',async()=>{
 const timers=[];
 const events=[];
 const current={current:{temperature_2m:8.4,relative_humidity_2m:91,precipitation:1.2,weather_code:61,wind_speed_10m:14}};
 const sync=ENV.createEnvironmentSync({
  fetchImpl:async url=>({ok:true,json:async()=>current, url}),
  now:()=>new Date('2026-11-28T18:45:00Z'),
  setIntervalImpl:(fn,ms)=>{const t={fn,ms,cleared:false};timers.push(t);return t;},
  clearIntervalImpl:t=>{t.cleared=true;},
  onTime:v=>events.push(['time',v]),
  onWeather:(kind,details)=>events.push(['weather',kind,details.temperature]),
  onStatus:v=>events.push(['status',v.state])
 });
 assert.equal(sync.snapshot().enabled,false);
 sync.configure({timeEnabled:true,weatherEnabled:true});
 await sync.refresh();
 assert.equal(sync.snapshot().enabled,true);
 assert.ok(events.some(e=>e[0]==='time'));
 assert.ok(events.some(e=>e[0]==='weather'&&e[1]==='rain'&&e[2]===8.4));
 assert.equal(timers.length,2);
 sync.stop();
 assert.ok(timers.every(t=>t.cleared));
 assert.equal(sync.snapshot().enabled,false);
});

test('weather provider failure leaves game controls usable and reports offline',async()=>{
 const statuses=[];
 const sync=ENV.createEnvironmentSync({
  fetchImpl:async()=>{throw new Error('offline');},
  onStatus:v=>statuses.push(v.state)
 });
 sync.configure({weatherEnabled:true});
 await sync.refresh();
 assert.ok(statuses.includes('offline'));
 sync.stop();
});

test('main game exposes opt-in time and weather controls without making the provider mandatory',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const base=path.resolve(__dirname,'..');
 const html=fs.readFileSync(path.join(base,'index.html'),'utf8');
 const game=fs.readFileSync(path.join(base,'src/game.js'),'utf8');
 assert.ok(html.includes('src="src/real-world-environment.js"'));
 assert.ok(html.includes('id="syncRealTime"'));
 assert.ok(html.includes('id="syncLiveWeather"'));
 assert.ok(html.includes('id="environmentSyncStatus"'));
 assert.ok(game.includes('river-valley-real-world-sync-v1'));
 assert.ok(game.includes('environmentController.configure(environmentPreferences)'));
 assert.ok(game.includes('environmentController.stop()'));
 assert.ok(game.includes("+(liveWeather?' · '+Math.round(liveWeather.temperature)+'°C':'' )")||game.includes("+(liveWeather?' · '+Math.round(liveWeather.temperature)+'°C':'' )"));
});

test('title menu exposes the Mount Vernon and river-valley feature hierarchy',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
 assert.ok(html.includes('2026 title-screen refresh'));
 assert.ok(html.includes('menu-feature-grid'));
 assert.ok(html.includes('MOUNT VERNON'));
 assert.ok(html.includes('OHIO RIVER COUNTRY'));
 assert.ok(html.includes('@media(max-width:620px)'));
});

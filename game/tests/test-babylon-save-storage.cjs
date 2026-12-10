'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const load=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/save-storage.mjs')));

function fakeIndexedDB(){
 const databases=new Map();
 class FakeObjectStore{
  constructor(records){this.records=records;}
  getAll(){const request={};queueMicrotask(()=>{request.result=[...this.records.values()].map(x=>({...x}));request.onsuccess?.();});return request;}
  put(record){const request={};queueMicrotask(()=>{this.records.set(record.key,{...record});request.result=record.key;request.onsuccess?.();});return request;}
 }
 class FakeDatabase{
  constructor(records){this.records=records;this.objectStoreNames={contains:name=>name==='slots'};}
  createObjectStore(){return new FakeObjectStore(this.records);}
  transaction(){
   const tx={objectStore:()=>new FakeObjectStore(this.records),oncomplete:null,onerror:null,onabort:null};
   queueMicrotask(()=>queueMicrotask(()=>tx.oncomplete?.()));
   return tx;
  }
  close(){}
 }
 return {open(name,version){
  const request={};
  queueMicrotask(()=>{
   let records=databases.get(name);
   const created=!records;if(!records){records=new Map();databases.set(name,records);}
   const db=new FakeDatabase(records);
   if(created){request.result=db;request.onupgradeneeded?.();}else request.result=db;
   request.onsuccess?.();
  });
  return request;
 }};
}
function memoryStorage(seed={}){
 const values=new Map(Object.entries(seed));
 return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),
  dump:()=>Object.fromEntries(values)};
}

test('IndexedDB save storage opens a versioned database and persists three independent slots',async()=>{
 const {openSaveStorage}=await load,storage=memoryStorage();
 const saves=await openSaveStorage({indexedDB:fakeIndexedDB(),localStorage:storage});
 assert.equal(saves.backend,'indexeddb');
 saves.setItem('river-family-adventure-v1-slot-0','{"coins":10}');
 saves.setItem('river-family-adventure-v1-slot-1','{"coins":20}');
 saves.setItem('river-family-adventure-v1-slot-2','{"coins":30}');
 await saves.flush();
 assert.equal(saves.getItem('river-family-adventure-v1-slot-0'),'{"coins":10}');
 assert.equal(saves.getItem('river-family-adventure-v1-slot-1'),'{"coins":20}');
 assert.equal(saves.getItem('river-family-adventure-v1-slot-2'),'{"coins":30}');
 await saves.close();
});

test('legacy localStorage saves migrate to IndexedDB without changing save payloads',async()=>{
 const {openSaveStorage}=await load;
 const key='river-family-adventure-v1-slot-1',legacy='{"version":1,"coins":775,"completed":["dock"]}';
 const local=memoryStorage({[key]:legacy});
 const idb=fakeIndexedDB();
 const first=await openSaveStorage({indexedDB:idb,localStorage:local});
 assert.equal(first.getItem(key),legacy);
 await first.flush();await first.close();
 const second=await openSaveStorage({indexedDB:idb,localStorage:memoryStorage()});
 assert.equal(second.getItem(key),legacy);
 await second.close();
});

test('unavailable IndexedDB falls back to localStorage and then memory without throwing',async()=>{
 const {openSaveStorage}=await load,local=memoryStorage();
 const fallback=await openSaveStorage({indexedDB:null,localStorage:local});
 assert.equal(fallback.backend,'localstorage');
 fallback.setItem('slot','saved');assert.equal(fallback.getItem('slot'),'saved');
 await fallback.close();
 const memory=await openSaveStorage({indexedDB:null,localStorage:null});
 assert.equal(memory.backend,'memory');
 memory.setItem('slot','memory');assert.equal(memory.getItem('slot'),'memory');
 await memory.close();
});

test('blocked or failed IndexedDB open degrades to localStorage',async()=>{
 const {openSaveStorage}=await load,local=memoryStorage();
 const broken={open(){const request={};queueMicrotask(()=>request.onerror?.());return request;}};
 const saves=await openSaveStorage({indexedDB:broken,localStorage:local});
 assert.equal(saves.backend,'localstorage');
 saves.setItem('slot','fallback');assert.equal(local.getItem('slot'),'fallback');
 await saves.close();
});

test('Babylon activity bootstrap awaits durable storage and releases it on pagehide',()=>{
 const fs=require('node:fs'),root=path.resolve(__dirname,'../babylon-preview');
 const ui=fs.readFileSync(path.join(root,'activities-ui.mjs'),'utf8');
 const main=fs.readFileSync(path.join(root,'main.js'),'utf8');
 assert.match(ui,/openSaveStorage/);
 assert.match(ui,/await openSaveStorage/);
 assert.match(ui,/saveStorage\.close/);
 assert.match(main,/await installSharedActivities/);
});


test('immediate localStorage backup wins over an older IndexedDB write after reload',async()=>{
 const {openSaveStorage}=await load;
 const key='river-family-adventure-v1-slot-1',idb=fakeIndexedDB();
 const oldPayload='{"coins":10,"pet":false}',newPayload='{"coins":500,"pet":true}';
 const first=await openSaveStorage({indexedDB:idb,localStorage:memoryStorage()});
 first.setItem(key,oldPayload);await first.flush();await first.close();
 const reload=await openSaveStorage({indexedDB:idb,localStorage:memoryStorage({[key]:newPayload})});
 assert.equal(reload.getItem(key),newPayload);
 await reload.flush();await reload.close();
 const recovered=await openSaveStorage({indexedDB:idb,localStorage:memoryStorage()});
 assert.equal(recovered.getItem(key),newPayload);
 await recovered.close();
});

test('legacy family minigame key remains readable for one-time canonical save migration',async()=>{
 const {openSaveStorage,LEGACY_SHARED_SAVE_KEY}=await load;
 const legacy='{"version":1,"inventory":{"coins":375,"fish":2},"scout":{"bond":8}}';
 const local=memoryStorage({[LEGACY_SHARED_SAVE_KEY]:legacy});
 const saves=await openSaveStorage({indexedDB:null,localStorage:local});
 assert.equal(saves.getItem(LEGACY_SHARED_SAVE_KEY),legacy);
 assert.equal(saves.getItem('river-family-adventure-v1-slot-0'),null);
 await saves.close();
});


test('one-time legacy migration marker survives IndexedDB reload without localStorage',async()=>{
 const {openSaveStorage,LEGACY_SHARED_SAVE_MIGRATION_KEY}=await load;
 const idb=fakeIndexedDB();
 const first=await openSaveStorage({indexedDB:idb,localStorage:memoryStorage()});
 assert.equal(first.setItem(LEGACY_SHARED_SAVE_MIGRATION_KEY,'1'),true);
 await first.flush();
 await first.close();
 const second=await openSaveStorage({indexedDB:idb,localStorage:memoryStorage()});
 assert.equal(second.getItem(LEGACY_SHARED_SAVE_MIGRATION_KEY),'1');
 await second.close();
});

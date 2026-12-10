/**
 * IndexedDB-first browser save storage with transparent localStorage migration.
 * Synchronous getItem/setItem keeps the canonical ValleyCore save adapter stable;
 * writes are mirrored to localStorage immediately and durably committed to IndexedDB.
 */
export const SAVE_DATABASE_NAME='river-valley-family-adventure';
export const SAVE_DATABASE_VERSION=1;
export const SAVE_OBJECT_STORE='slots';
export const SAVE_SLOT_KEYS=Object.freeze([0,1,2].map(slot=>'river-family-adventure-v1-slot-'+slot));
export const LEGACY_SHARED_SAVE_KEY='rv-family-progress-v1';
export const LEGACY_SHARED_SAVE_MIGRATION_KEY='rv-family-progress-v1-migrated';

function safeGet(storage,key){
 try{return storage?.getItem(key)??null;}catch{return null;}
}
function safeSet(storage,key,value){
 try{storage?.setItem(key,value);return true;}catch{return false;}
}
function requestValue(request){
 return new Promise((resolve,reject)=>{
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||new Error('IndexedDB request failed'));
 });
}
function openDatabase(factory){
 return new Promise((resolve,reject)=>{
  let request;
  try{request=factory.open(SAVE_DATABASE_NAME,SAVE_DATABASE_VERSION);}
  catch(error){reject(error);return;}
  request.onupgradeneeded=()=>{
   const db=request.result;
   if(!db.objectStoreNames.contains(SAVE_OBJECT_STORE))
    db.createObjectStore(SAVE_OBJECT_STORE,{keyPath:'key'});
  };
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||new Error('IndexedDB open failed'));
  request.onblocked=()=>reject(new Error('IndexedDB upgrade is blocked by another open tab'));
 });
}
function writeRecord(db,key,value){
 return new Promise((resolve,reject)=>{
  let transaction;
  try{
   transaction=db.transaction(SAVE_OBJECT_STORE,'readwrite');
   transaction.objectStore(SAVE_OBJECT_STORE).put({key,value,updatedAt:Date.now()});
  }catch(error){reject(error);return;}
  transaction.oncomplete=()=>resolve(true);
  transaction.onerror=()=>reject(transaction.error||new Error('IndexedDB transaction failed'));
  transaction.onabort=()=>reject(transaction.error||new Error('IndexedDB transaction aborted'));
 });
}

export async function openSaveStorage(options={}){
 let factory=options.indexedDB,localStorage=options.localStorage;
 const onStatus=typeof options.onStatus==='function'?options.onStatus:()=>{};
 if(!Object.hasOwn(options,'indexedDB')){try{factory=globalThis.indexedDB;}catch{factory=null;}}
 if(!Object.hasOwn(options,'localStorage')){try{localStorage=globalThis.localStorage;}catch{localStorage=null;}}
 const values=new Map(),pending=new Set();
 let db=null,backend='memory',closed=false;
 for(const key of SAVE_SLOT_KEYS){const value=safeGet(localStorage,key);if(value!==null)values.set(key,value);}
 const legacyValue=safeGet(localStorage,LEGACY_SHARED_SAVE_KEY);
 if(legacyValue!==null)values.set(LEGACY_SHARED_SAVE_KEY,legacyValue);
 const migrationValue=safeGet(localStorage,LEGACY_SHARED_SAVE_MIGRATION_KEY);
 if(migrationValue!==null)values.set(LEGACY_SHARED_SAVE_MIGRATION_KEY,migrationValue);
 if(localStorage)backend='localstorage';
 if(factory&&typeof factory.open==='function'){
  try{
   db=await openDatabase(factory);
   const tx=db.transaction(SAVE_OBJECT_STORE,'readonly');
   const records=await requestValue(tx.objectStore(SAVE_OBJECT_STORE).getAll());
   const durableValues=new Map();
   for(const record of records||[]){
    if(typeof record?.key==='string'&&typeof record.value==='string')
     durableValues.set(record.key,record.value);
   }
   backend='indexeddb';
   // localStorage is mirrored synchronously before IndexedDB commits. On a
   // reload during an outstanding transaction, prefer that newer backup and
   // reconcile the durable record instead of restoring stale progress.
   for(const key of [...SAVE_SLOT_KEYS,LEGACY_SHARED_SAVE_MIGRATION_KEY]){
    const backup=safeGet(localStorage,key);
    const durable=durableValues.get(key);
    const preferred=backup!==null?backup:durable;
    if(preferred!==undefined&&preferred!==null)values.set(key,preferred);
    if(backup!==null&&backup!==durable){
     const promise=writeRecord(db,key,backup).catch(error=>{
      backend=localStorage?'localstorage':'memory';
      onStatus({backend,error:String(error?.message||error),phase:'reconcile'});
      return false;
     });
     pending.add(promise);promise.finally(()=>pending.delete(promise));
    }
   }
  }catch(error){
   try{db?.close();}catch{}
   db=null;backend=localStorage?'localstorage':'memory';
   onStatus({backend,error:String(error?.message||error),phase:'open'});
  }
 }
 onStatus({backend});
 function getItem(key){return values.has(String(key))?values.get(String(key)):null;}
 function setItem(key,value){
  if(closed)return false;
  key=String(key);value=String(value);values.set(key,value);
  safeSet(localStorage,key,value);
  if(!db)return true;
  const promise=writeRecord(db,key,value).catch(error=>{
   backend=localStorage?'localstorage':'memory';
   onStatus({backend,error:String(error?.message||error),phase:'write'});
   return false;
  });
  pending.add(promise);promise.finally(()=>pending.delete(promise));
  return true;
 }
 async function flush(){
  while(pending.size)await Promise.all([...pending]);
  return true;
 }
 async function close(){
  if(closed)return;
  await flush();closed=true;
  try{db?.close();}catch{}
  db=null;
 }
 return Object.freeze({
  get backend(){return backend;},
  getItem,setItem,flush,close,
  snapshot(){return Object.freeze({backend,keys:[...values.keys()],pendingWrites:pending.size});}
 });
}

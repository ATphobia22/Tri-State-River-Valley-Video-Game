// Optional Cesium ion metadata bridge for licensed fictional game-art packs.
// Ion metadata is discovery information only; it is never survey or registration authority.
// Fail-open for gameplay: missing/invalid optional packs are skipped; the town keeps playing.
import {assessTilesetGameArt} from './game-art-admission.mjs';

export const ASSETS=Object.freeze({6204792:'3DTILES',6155964:'TERRAIN'});

export const FAIL_OPEN_POLICY=Object.freeze({
  mode:'fail-open',
  optionalPacks:true,
  onAdmissionFailure:'skip-pack',
  neverBlocksPlay:true,
});

export function validateCandidate(manifest){
 if(!manifest||!Object.hasOwn(ASSETS,manifest.assetId))throw Error('asset not in approved discovery inventory');
 if(manifest.type!==ASSETS[manifest.assetId])throw Error('ion type mismatch');
 if(manifest.status!=='ION_COMPLETE_METADATA_ONLY')throw Error('ion metadata not verified');
 return Object.freeze({
  assetId:manifest.assetId,type:manifest.type,metadataOnly:true,
  surveyAuthority:false,registrationRequired:false
 });
}

export function createTileController({loader,maxTiles=70}={}){
 if(typeof loader!=='function')throw Error('Babylon-compatible loader required');
 if(!Number.isSafeInteger(maxTiles)||maxTiles<1||maxTiles>250)throw Error('invalid tile budget');
 let active=null,pending=null,generation=0;
 async function unload(){
  generation++;
  const loading=pending;pending=null;
  if(loading){loading.controller.abort();loading.cleanup();}
  const old=active;active=null;
  if(old){old.controller.abort();old.cleanup();await old.resource.dispose();}
 }
 async function load(candidate,{asset,signal}={}){
  const item=validateCandidate(candidate);
  if(item.type!=='3DTILES')throw Error('Babylon 3D Tiles controller only accepts 3DTILES assets');
  if(signal?.aborted)throw Error('aborted');
  if(!asset||asset.ionAssetId!==item.assetId){
   // Fail-open: optional ion identity mismatch skips the pack.
   return Object.freeze({loaded:false,skipped:true,reason:'ion asset identity mismatch',policy:FAIL_OPEN_POLICY.mode});
  }
  const admission=assessTilesetGameArt(asset);
  if(!admission.admitted){
   return Object.freeze({
    loaded:false,skipped:true,
    reason:'game-art admission skipped: '+admission.reasons.join(', '),
    admission,policy:FAIL_OPEN_POLICY.mode
   });
  }
  const id=++generation;
  const previousPending=pending;pending=null;
  if(previousPending){previousPending.controller.abort();previousPending.cleanup();}
  const previousActive=active;active=null;
  if(previousActive){
   previousActive.controller.abort();previousActive.cleanup();
   await previousActive.resource.dispose();
  }
  if(id!==generation||signal?.aborted)throw Error('aborted or superseded');
  const controller=new AbortController();
  const cancel=()=>{
   controller.abort();
   if(active?.id===id){
    void unload().catch(error=>globalThis.console?.error?.('tile disposal failed',error));
   }
  };
  signal?.addEventListener('abort',cancel,{once:true});
  const session={id,controller,cleanup:()=>signal?.removeEventListener('abort',cancel)};
  pending=session;
  try{
   const resource=await loader(item,{signal:controller.signal,maxTiles,asset,admission});
   if(!resource||typeof resource.dispose!=='function')throw Error('disposable loader resource required');
   if(controller.signal.aborted||id!==generation){
    await resource.dispose();
    throw Error('aborted or superseded');
   }
   active={...session,resource};
   if(pending===session)pending=null;
   return Object.freeze({
    assetId:item.assetId,maxTiles,gameArtAdmitted:true,
    surveyAuthority:false
   });
  }catch(error){
   if(pending===session)pending=null;
   session.cleanup();
   const msg=String(error?.message||error);
   // Abort/supersede stays a rejection for lifecycle callers; other loader
   // failures fail-open so optional ion never takes down the valley.
   if(/aborted|superseded/i.test(msg))throw error;
   return Object.freeze({loaded:false,skipped:true,reason:msg,policy:FAIL_OPEN_POLICY.mode});
  }
 }
 return Object.freeze({load,unload,get isLoaded(){return Boolean(active);}});
}

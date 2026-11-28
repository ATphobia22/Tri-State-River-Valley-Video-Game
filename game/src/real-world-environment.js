/* Explicit opt-in Mount Vernon real-world clock and weather bridge.
 * Weather provider: Open-Meteo forecast API, no API key. The game remains fully
 * playable when disabled or offline; no background request occurs by default.
 */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.ValleyRealWorldEnvironment=api;
})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const LOCATION=Object.freeze({name:'Mount Vernon, Indiana',latitude:37.9321,longitude:-87.8950,timezone:'America/Indiana/Tell_City'});
 const WEATHER_URL='https://api.open-meteo.com/v1/forecast';
 function weatherKind(code){
  if(!Number.isInteger(code))return 'unknown';
  if(code===0||[1,2,3].includes(code))return 'clear';
  if(code===45||code===48)return 'mist';
  if((code>=51&&code<=67)||(code>=80&&code<=82)||(code>=95&&code<=99))return 'rain';
  return 'unknown';
 }
 function hourInZone(date,zone=LOCATION.timezone){
  if(!(date instanceof Date)||!Number.isFinite(date.getTime()))return null;
  try{
   const parts=new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
    .formatToParts(date);
   const hour=Number(parts.find(p=>p.type==='hour')?.value);
   const minute=Number(parts.find(p=>p.type==='minute')?.value);
   if(!Number.isInteger(hour)||!Number.isInteger(minute))return null;
   return hour+minute/60;
  }catch(_){return null;}
 }
 function createEnvironmentSync(options={}){
  const fetchImpl=options.fetchImpl??(typeof fetch==='function'?fetch.bind(globalThis):null);
  const now=options.now??(()=>new Date());
  const setIntervalImpl=options.setIntervalImpl??setInterval;
  const clearIntervalImpl=options.clearIntervalImpl??clearInterval;
  const onTime=options.onTime??(()=>{});
  const onWeather=options.onWeather??(()=>{});
  const onStatus=options.onStatus??(()=>{});
  let timeEnabled=false,weatherEnabled=false,timeTimer=null,weatherTimer=null,controller=null;
  let lastWeather=null,state='disabled',lastError=null;
  function status(next,extra={}){
   state=next;
   onStatus(Object.freeze({state,provider:'Open-Meteo',location:LOCATION.name,timezone:LOCATION.timezone,
    timeEnabled,weatherEnabled,lastWeather,lastError,...extra}));
  }
  function syncTimers(){
   if(timeTimer!==null){clearIntervalImpl(timeTimer);timeTimer=null;}
   if(weatherTimer!==null){clearIntervalImpl(weatherTimer);weatherTimer=null;}
   if(timeEnabled)timeTimer=setIntervalImpl(()=>emitTime(),30000);
   if(weatherEnabled)weatherTimer=setIntervalImpl(()=>{void refreshWeather();},900000);
   if(!timeEnabled&&!weatherEnabled)status('disabled');
   else status('enabled');
  }
  function emitTime(){
   const value=hourInZone(now(),LOCATION.timezone);
   if(value!==null)onTime(value);
   return value;
  }
  async function refreshWeather(){
   if(!weatherEnabled)return null;
   if(typeof fetchImpl!=='function'){lastError='Fetch is unavailable in this browser';status('offline');return null;}
   controller?.abort();
   controller=typeof AbortController==='function'?new AbortController():null;
   const params=new URLSearchParams({latitude:String(LOCATION.latitude),longitude:String(LOCATION.longitude),
    current:'temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m',
    timezone:LOCATION.timezone});
   try{
    const response=await fetchImpl(WEATHER_URL+'?'+params.toString(),{signal:controller?.signal,headers:{Accept:'application/json'}});
    if(!response?.ok)throw new Error('Weather provider returned HTTP '+(response?.status??'error'));
    const payload=await response.json(),current=payload?.current;
    if(!current||!Number.isFinite(current.temperature_2m)||!Number.isFinite(current.weather_code))
     throw new Error('Weather provider response is incomplete');
    const kind=weatherKind(current.weather_code);
    if(kind==='unknown')throw new Error('Weather code is not supported by the game weather model');
    lastWeather=Object.freeze({temperature:current.temperature_2m,humidity:current.relative_humidity_2m??null,
     precipitation:current.precipitation??null,windSpeed:current.wind_speed_10m??null,
     weatherCode:current.weather_code,kind,observedAt:current.time??null,provider:'Open-Meteo'});
    lastError=null;onWeather(kind,lastWeather);status('live');return lastWeather;
   }catch(error){
    if(error?.name==='AbortError')return null;
    lastError=String(error?.message||error);status('offline');return null;
   }
  }
  function configure(next={}){
   if(Object.prototype.hasOwnProperty.call(next,'timeEnabled'))timeEnabled=Boolean(next.timeEnabled);
   if(Object.prototype.hasOwnProperty.call(next,'weatherEnabled'))weatherEnabled=Boolean(next.weatherEnabled);
   syncTimers();
   if(timeEnabled)emitTime();
   if(weatherEnabled)void refreshWeather();
   return snapshot();
  }
  function stop(){
   timeEnabled=false;weatherEnabled=false;syncTimers();controller?.abort();controller=null;
  }
  function snapshot(){return Object.freeze({enabled:timeEnabled||weatherEnabled,timeEnabled,weatherEnabled,state,lastWeather,lastError});}
  return Object.freeze({configure,refresh:async()=>{if(timeEnabled)emitTime();return refreshWeather();},stop,snapshot});
 }
 return Object.freeze({LOCATION,WEATHER_URL,weatherKind,hourInZone,createEnvironmentSync});
});

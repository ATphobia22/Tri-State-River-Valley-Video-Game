let engine, renderBackend, engineWarning=null;
try {
  ({engine, backend:renderBackend, warning:engineWarning}=await createProductionEngine(canvas,{
    preferWebGPU:rendererPreference==='webgpu',
  }));
} catch (error) {
  loadingScreen.hide();
  canvas.style.display='none';
  const fallback=document.getElementById('map-fallback');
  if(fallback){
    fallback.hidden=false;
    const questsData=await fetch('./data/quests.json',{credentials:'same-origin',cache:'force-cache'})
      .then((r)=>r.json()).catch(()=>({quests:[]}));
    renderMapFallback(fallback,{
      quests:questsData.quests||[],
      shopUrl:'./babylon-preview.html?activity=shop',
      minigames:[
        {href:'./babylon-preview.html?activity=fish',label:'Fishing'},
        {href:'./babylon-preview.html?activity=cook',label:'Cooking'},
        {href:'./babylon-preview.html?activity=scout',label:'Scout training'},
      ],
      onQuest:(id)=>{ const q=(questsData.quests||[]).find((x)=>x.id===id); if(q) alert(q.title+' — '+q.direction); },
    });
  }
  const noGl=error instanceof NoWebGLError || error?.code === 'NO_WEBGL';
  status.textContent=noGl
    ?'2D map mode — this device has no WebGL. The town, jobs and shop are all here.'
    :'2D map mode — 3D engine could not start. The town, jobs and shop are still here.';
  await new Promise(()=>{});
}

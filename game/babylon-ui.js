(()=>{"use strict";
const $=id=>document.getElementById(id);
const menu=$("main-menu"),settings=$("settings-dialog"),controls=$("controls-dialog"),library=$("library-dialog"),panel=$("control-panel");
let started=false;
function showDialog(dialog){if(dialog&&!dialog.open)dialog.showModal();}
function closeDialog(dialog){if(dialog?.open)dialog.close();}
// Settings pause: while the settings dialog is open the render loop is
// paused (main.js listens for this event), so the #quality select never
// fights a shader-compiling render loop for the main thread (Row 20
// race: the browser suite's select_option timed out under SwiftShader
// because the main thread was saturated).
function announceSettings(open){window.dispatchEvent(new CustomEvent('river-settings-open',{detail:{open}}));}
settings?.addEventListener('close',()=>announceSettings(false));
function setPanelCollapsed(collapsed){
 if(!panel)return;
 panel.classList.toggle("collapsed",collapsed);
 const toggle=$("panel-toggle");
 if(toggle){
  toggle.setAttribute("aria-expanded",String(!collapsed));
  toggle.setAttribute("aria-label",collapsed?"Open adventure panel":"Close adventure panel");
 }
}
function start(){
 // Every title-menu round trip returns gameplay to the accessible collapsed drawer.
 // Settings shortcuts explicitly reopen their target section after this transition.
 setPanelCollapsed(true);
 started=true;document.body.classList.add("is-playing");menu.hidden=true;$("menu-resume").hidden=false;$("babylon-world").focus({preventScroll:true});
}
function openMenu(){
 // Returning to the title menu also leaves the adventure drawer in its closed
 // default state. This keeps visible and accessible state consistent across pause/resume.
 setPanelCollapsed(true);
 menu.hidden=false;document.body.classList.remove("is-playing");
 $("menu-start").textContent=started?"Return to Valley":"Explore the Valley";
 $("menu-resume").hidden=!started;
 requestAnimationFrame(()=>$(started?"menu-resume":"menu-start")?.focus());
}
function togglePanel(){if(!panel)return;setPanelCollapsed(false);panel.scrollIntoView?.({block:"nearest"});}
$("menu-start")?.addEventListener("click",start);
$("menu-resume")?.addEventListener("click",start);
$("open-menu")?.addEventListener("click",openMenu);
$("menu-settings")?.addEventListener("click",()=>{showDialog(settings);announceSettings(true);});
$("open-settings")?.addEventListener("click",()=>{showDialog(settings);announceSettings(true);});
$("menu-controls")?.addEventListener("click",()=>showDialog(controls));
$("menu-library")?.addEventListener("click",()=>showDialog(library));
$("settings-world-layers")?.addEventListener("click",()=>{closeDialog(settings);start();togglePanel();const node=$("world-layers");if(node)node.open=true;node?.scrollIntoView({block:"nearest"});});
$("settings-media")?.addEventListener("click",()=>{closeDialog(settings);start();togglePanel();const node=$("media-panel");if(node)node.open=true;node?.scrollIntoView({block:"nearest"});});
$("clear-downloaded-data")?.addEventListener("click",async()=>{
  try{
    const names=await caches.keys();
    for(const name of names)await caches.delete(name);
    alert("Downloaded town data cleared. Your saves stay on this device.");
  }catch{
    alert("Nothing downloaded to clear yet — the offline package lives in your Downloads folder.");
  }
});

document.addEventListener("keydown",event=>{if(event.key==="Escape"){if(settings.open||controls.open||library.open)return;if(!menu.hidden){start();return;}if(started)openMenu();}if(event.key==="Tab"&&!menu.hidden){const items=[...menu.querySelectorAll("button:not([hidden])")].filter(node=>!node.disabled);if(!items.length)return;const first=items[0],last=items[items.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}});
for(const dialog of [settings,controls,library])dialog?.addEventListener("click",event=>{if(event.target===dialog)closeDialog(dialog);});
try{const savedQuality=localStorage.getItem("river-valley-quality");if(["low","medium","high","ultra","cinematic"].includes(savedQuality))$("quality").value=savedQuality;}catch{}
$("quality")?.addEventListener("change",event=>{try{localStorage.setItem("river-valley-quality",event.target.value);}catch{}});
// Headless by default on every screen (2026-12-09): the adventure panel
// starts collapsed and the gear toggle re-opens it.
setPanelCollapsed(true);
requestAnimationFrame(()=>$("menu-start")?.focus());
window.__RIVER_UI_READY__ = true;
})();
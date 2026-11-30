(()=>{"use strict";
const $=id=>document.getElementById(id);
const menu=$("main-menu"),settings=$("settings-dialog"),controls=$("controls-dialog"),library=$("library-dialog"),panel=$("control-panel");
let started=false;
function showDialog(dialog){if(dialog&&!dialog.open)dialog.showModal();}
function closeDialog(dialog){if(dialog?.open)dialog.close();}
function start(){started=true;document.body.classList.add("is-playing");menu.hidden=true;$("menu-resume").hidden=false;$("babylon-world").focus({preventScroll:true});}
function openMenu(){menu.hidden=false;document.body.classList.remove("is-playing");$("menu-start").textContent=started?"Return to Valley":"Explore the Valley";$("menu-resume").hidden=!started;}
function togglePanel(){if(!panel)return;panel.classList.remove("collapsed");panel.scrollIntoView?.({block:"nearest"});}
$("menu-start")?.addEventListener("click",start);
$("menu-resume")?.addEventListener("click",start);
$("open-menu")?.addEventListener("click",openMenu);
$("menu-settings")?.addEventListener("click",()=>showDialog(settings));
$("open-settings")?.addEventListener("click",()=>showDialog(settings));
$("menu-controls")?.addEventListener("click",()=>showDialog(controls));
$("menu-library")?.addEventListener("click",()=>showDialog(library));
$("settings-world-layers")?.addEventListener("click",()=>{closeDialog(settings);togglePanel();const node=$("world-layers");if(node)node.open=true;node?.scrollIntoView({block:"nearest"});});
$("settings-media")?.addEventListener("click",()=>{closeDialog(settings);togglePanel();const node=$("media-panel");if(node)node.open=true;node?.scrollIntoView({block:"nearest"});});
$("panel-toggle")?.addEventListener("click",()=>{const collapsed=panel.classList.toggle("collapsed");$("panel-toggle").setAttribute("aria-expanded",String(!collapsed));$("panel-toggle").textContent=collapsed?"Show adventure panel":"Hide adventure panel";});
document.addEventListener("keydown",event=>{if(event.key==="Escape"){if(settings.open||controls.open||library.open)return;if(!menu.hidden){start();return;}if(started)openMenu();}});
for(const dialog of [settings,controls,library])dialog?.addEventListener("click",event=>{if(event.target===dialog)closeDialog(dialog);});
if(window.matchMedia("(max-width: 760px)").matches){panel?.classList.add("collapsed");const toggle=$("panel-toggle");if(toggle){toggle.setAttribute("aria-expanded","false");toggle.textContent="Show adventure panel";}}
})();
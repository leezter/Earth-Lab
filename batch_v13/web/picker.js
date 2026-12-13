import './app.js?v=13.1';
import {worldMap} from './world-map.js';
const $=id=>document.getElementById(id),button=$('generate'),message=$('generation');
let selected=null,poll=0,selection=0,searchVersion=0,searchAbort=null;
const map=worldMap(choose);
async function request(url,options){const r=await fetch(url,options),d=await r.json();if(!r.ok)throw Error(d.error||r.statusText);return d;}
function choose(p,focus=true){
 clearTimeout(poll);selection++;searchVersion++;sessionStorage.removeItem('earth-region-pending');
 if(!Number.isFinite(+p.lat)||!Number.isFinite(+p.lon)||Math.abs(+p.lat)>85.04||Math.abs(+p.lon)>180){selected=null;button.hidden=true;message.textContent='Choose coordinates within 85.04 degrees latitude and 180 degrees longitude.';return;}
 selected={...p,lat:+p.lat,lon:+p.lon};map.select(selected,focus);button.hidden=false;button.disabled=false;button.textContent='Generate 384 m area';button.onclick=generate;
 message.textContent=`Selected: ${p.label}. The outlined area stays centred here. Driving becomes available after geometry validation; detailed scenery follows tile by tile.`;
}
async function watch(id,version=selection){
 clearTimeout(poll);
 try{const d=await request('/api/job?id='+encodeURIComponent(id));if(version!==selection)return;
  if(d.status==='failed'){selected.retry=true;throw Error(d.error||'Preparation failed');}
  if(d.geometry_ready){button.hidden=false;button.disabled=false;button.textContent='Drive area';button.onclick=()=>drive(d);message.textContent=`Map ready. Switching trips deletes the previous trip and its drive save. Bookmarks stay.${d.road_closure_count?` ${d.road_closure_count} road section(s) omitted from traffic. Free drive follows the available terrain.`:''}${d.render_status?' Detailed scenery '+d.ready_tiles+'/36.':' You can start driving.'}`;if(d.ready_tiles<36&&d.render_status)poll=setTimeout(()=>watch(id,version),2000);return;}
  message.textContent=`${d.name}: ${d.status}. Your current drive remains available.`;poll=setTimeout(()=>watch(id,version),2000);
 }catch(e){if(version!==selection)return;message.textContent=e.message+' — retry preparation or choose another location.';button.disabled=false;button.textContent='Retry generation';button.onclick=generate;}
}
async function drive(d){
 const lab=window.earthLab,previous=lab.scene,source=previous?.bake?.region_id;
 const leave=source&&!previous.world_cell.frame.fixture&&previous.world_cell.frame.id!==d.world_cell.frame.id;
 clearTimeout(poll);button.disabled=true;
 try{
  await lab.addSite(d);
  if(lab.scene?.bake.region_id!==d.id||!lab.car||lab.state.loading)throw Error('Area could not be opened');
  map.close?.();
  if(lab.state.paused)$('pause').click();
  if(!$('menu-panel')?.hidden)$('hide-menu')?.click();
  $('world').tabIndex=0;$('world').focus({preventScroll:true});
  sessionStorage.removeItem('earth-region-pending');
  if(leave){
   try{
    const result=await request('/api/world/depart',{method:'POST',keepalive:true,
     headers:{'Content-Type':'application/json'},body:JSON.stringify({source,destination:d.id})});
    lab.forgetTrip(result.retired,previous.world_cell.frame.id);
    message.textContent='Previous trip removed. Active jobs finish before their files are released.';
   }catch(error){message.textContent='Drive loaded. Previous trip cleanup could not be confirmed. '+error.message;}
  }
 }catch(e){message.textContent=e.message;}finally{button.disabled=false;}
}
async function generate(){if(!selected)return;const version=selection;button.disabled=true;message.textContent='Requesting shared region…';try{const d=await request('/api/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({lat:selected.lat,lon:selected.lon,retry:!!selected.retry})});if(version!==selection)return;selected.retry=false;sessionStorage.setItem('earth-region-pending',JSON.stringify({selected,jobId:d.id}));watch(d.id,version);}catch(e){if(version===selection){message.textContent=e.message;button.disabled=false;}}}
$('query').placeholder='Search a street, town or landmark…';
$('query').oninput=()=>{searchVersion++;searchAbort?.abort();$('results').replaceChildren();message.textContent='Press Find place or Enter to search.';};
$('search').onsubmit=async e=>{
 e.preventDefault();const q=$('query').value.trim();if(!q)return;clearTimeout(poll);selection++;
 const version=++searchVersion;searchAbort?.abort();const controller=new AbortController();searchAbort=controller;
 message.textContent='Searching…';$('results').replaceChildren();
 const coords=q.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);if(coords)return choose({lat:+coords[1],lon:+coords[2],label:q});
 const timeout=setTimeout(()=>controller.abort(),15000);
 try{const results=await request('/api/search?q='+encodeURIComponent(q),{signal:controller.signal});if(version!==searchVersion)return;
  message.textContent=results.length?'Choose the exact result below.':'No results. Include the town or country.';
  for(const p of results){const b=document.createElement('button');b.type='button';b.textContent=p.label;b.onclick=()=>{$('results').replaceChildren();choose(p);};$('results').append(b);}
 }catch(e){if(version===searchVersion)message.textContent=controller.signal.aborted?'Search timed out. Try again, or enter latitude, longitude.':'Search unavailable: '+e.message;}
 finally{clearTimeout(timeout);if(searchAbort===controller)searchAbort=null;}
};
let pending=null;try{pending=JSON.parse(sessionStorage.getItem('earth-region-pending'));}catch{}
if(pending?.selected&&pending.jobId){selected=pending.selected;map.select(selected,false);button.hidden=false;button.disabled=true;watch(pending.jobId);}

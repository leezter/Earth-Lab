import {geo as locationAt} from './projection.js';
import {routeTo} from './navigation.js';
// Leaflet is vendored locally; only the visible basemap tiles need the network.
export function worldMap(onSelect) {
 const panel=document.createElement('details');panel.id='map-picker';panel.open=!window.earthLab?.state.loading;
 panel.innerHTML=`<summary>Choose on world map</summary>
  <p class="map-help">Zoom to a street, then click to select. Or move with arrow keys and select the centre.</p>
  <div id="location-map" role="region" aria-label="World location map"></div>
  <div class="row map-actions"><button type="button" id="map-world">World view</button><button type="button" id="map-centre">Select map centre</button></div>
  <p id="map-notice" class="map-help" aria-live="polite">Map tiles need internet. You can also search or enter latitude, longitude above.</p>`;
 document.getElementById('results').before(panel);
 if(!window.L){document.getElementById('map-notice').textContent='Map unavailable. Search or enter latitude, longitude above.';return {select(){}};}
 const map=L.map('location-map',{worldCopyJump:true,minZoom:1,maxZoom:19}).setView([20,0],1);
 const streets=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
  maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'
 }).on('tileerror',()=>{document.getElementById('map-notice').textContent='Some map tiles could not load. Pan or zoom to retry, or use search / coordinates.';}).addTo(map);
 const satellite=L.tileLayer('https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg',{
  maxZoom:19,maxNativeZoom:14,attribution:'Sentinel-2 cloudless 2016 by <a href="https://maps.eox.at/">EOX</a> · Copernicus Sentinel data · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>'
 });
 satellite.on('tileerror',()=>{document.getElementById('map-notice').textContent='Satellite tile unavailable. Switch to Map or use the local road overlay.';});
 const layers=L.control.layers({Map:streets,Satellite:satellite},{},{collapsed:false}).addTo(map);
 if(localStorage.earthBasemap==='Satellite'){map.removeLayer(streets);satellite.addTo(map);}
 map.on('baselayerchange',e=>{localStorage.earthBasemap=e.name;});
 const overlay=L.layerGroup().addTo(map);
 let waypoint,selected;
 const actions=panel.querySelector('.map-actions');
 actions.insertAdjacentHTML('beforeend','<button id="centre-car">My car</button><button id="pin">Set waypoint</button><button id="save-place">Save place</button><select id="bookmarks" aria-label="Saved places"><option value="">Saved places</option></select>');
 const $=id=>document.getElementById(id);
 function position(){
  const lab=window.earthLab;if(!lab?.car)return;
  return lab.position;
 }
 function follow(focus=false){
  const lab=window.earthLab,pos=position();if(!pos)return;
  overlay.clearLayers();
  for(const entry of lab.stream.entries.values()){
   if(!entry.scene||!lab.stream.connected(entry))continue;
   const s=entry.scene;
   const geo=([x,y])=>{
    const [lat,lon]=locationAt(s,x,y);
    return [lat,lon+360*Math.round((pos[1]-lon)/360)];
   };
   for(const road of s.surface_network.surfaces){
    if(road.points.some(p=>Math.max(Math.abs(p[0]),Math.abs(p[1]))<200))L.polyline(road.points.map(geo),{color:'#228c8d',weight:2,opacity:.48,interactive:false}).addTo(overlay);
   }
   for(const c of s.road_closures||[])for(const part of c.parts)L.polygon(part.map(r=>r.map(geo)),{color:'#ff6744',weight:2,interactive:false}).addTo(overlay);
  }
  const path=routeTo(lab,lab.waypoint);
  if(path)L.polyline(path.geo,{color:'#ff9a37',weight:5,interactive:false}).addTo(overlay);
  const carIcon=L.divIcon({className:'car-pin',html:'<span style="transform:rotate('+(lab.car.angle+Math.PI/2)+'rad)">▲</span>',iconSize:[24,24]});
  L.marker(pos,{icon:carIcon,interactive:false}).addTo(overlay);
  if(focus)map.setView(pos,map.hasLayer(satellite)?14:17);
 }
 $('centre-car').onclick=()=>follow(true);
 const saved=JSON.parse(localStorage.earthPlaces||'[]');
 const option=p=>$('bookmarks').add(new Option(p.label,saved.indexOf(p)));
 saved.forEach(option);
 $('bookmarks').onchange=()=>{const p=saved[$('bookmarks').value];if(p)onSelect(p,true);};
 $('save-place').onclick=()=>{
  const pos=position(),p=selected||(pos&&{lat:pos[0],lon:pos[1],label:pos.map(n=>n.toFixed(5)).join(', ')});
  if(!p||saved.some(t=>t.lat===p.lat&&t.lon===p.lon))return;
  saved.push(p);localStorage.earthPlaces=JSON.stringify(saved);option(p);$('bookmarks').value=saved.length-1;
 };
 function pin(p){
  if(waypoint)map.removeLayer(waypoint);waypoint=null;
  localStorage.earthWaypoint=JSON.stringify(p);
  if(p)waypoint=L.marker([p.lat,p.lon],{icon:L.divIcon({className:'waypoint',html:'◆',iconSize:[20,20]})}).addTo(map);
  $('pin').textContent=p?'Clear waypoint':'Set waypoint';
  window.earthLab.waypoint=p;if(document.body.classList.contains('atlas'))follow();
 }
 pin(JSON.parse(localStorage.earthWaypoint||'null'));
 $('pin').onclick=()=>{if(waypoint||selected)pin(waypoint?null:selected);else $('map-notice').textContent='Select a waypoint on the map first.';};
 let resume=false,wasHidden=false;
 function toggle(open=!document.body.classList.contains('atlas')){
  if(open){
   wasHidden=$('menu-panel').hidden;resume=!!window.earthLab?.car&&!window.earthLab.state.paused;
   if(resume)$('pause').click();
   if(wasHidden)$('reopen-menu').click();
   panel.open=true;
  }
  document.body.classList.toggle('atlas',open);
  if(open){map.invalidateSize();follow(true);map.getContainer().focus();requestAnimationFrame(()=>map.invalidateSize());}
  else{
   if(resume&&window.earthLab?.state.paused)$('pause').click();
   if(wasHidden&&!$('menu-panel').hidden)$('hide-menu').click();
   $('world').focus();
  }
 }
 $('atlas-button').onclick=()=>toggle();
 $('close-atlas').onclick=()=>toggle(false);
 document.addEventListener('keydown',e=>{
  if(e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
  if((e.code==='KeyM'&&!e.target.matches('input,textarea,select'))||(e.key==='Escape'&&document.body.classList.contains('atlas'))){
   e.preventDefault();e.stopImmediatePropagation();toggle();
  }
 },true);
 // Stop map navigation from reaching the driving keyboard listener.
 const container=map.getContainer();
 container.addEventListener('keydown',e=>e.stopPropagation());
 container.addEventListener('pointerdown',()=>window.dispatchEvent(new Event('blur')));
 let marker,area;
 function select(p,focus=true){
  selected=p;const point=[p.lat,p.lon];
  if(!marker)marker=L.circleMarker(point,{radius:7,color:'#14212c',weight:3,fillColor:'#00cbb4',fillOpacity:1}).addTo(map);
  else marker.setLatLng(point);
  const dlat=192/111320,dlon=dlat/Math.cos(p.lat*Math.PI/180);
  const bounds=[[p.lat-dlat,p.lon-dlon],[p.lat+dlat,p.lon+dlon]];
  if(!area)area=L.rectangle(bounds,{color:'#008d80',weight:2,fillOpacity:.15,interactive:false}).addTo(map);
  else area.setBounds(bounds);
  if(focus){panel.open=true;map.invalidateSize();map.setView(point,16);}
 }
 function pick(point){
  const p=point.wrap();
  if(Math.abs(p.lat)>85.04){document.getElementById('map-notice').textContent='Generation supports latitudes from 85.04°S to 85.04°N. Choose a point closer to the equator.';return;}
  onSelect({lat:+p.lat.toFixed(6),lon:+p.lng.toFixed(6),label:`Map location ${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`},false);
  document.getElementById('results').replaceChildren();
 }
 map.on('click',e=>pick(e.latlng));
 document.getElementById('map-centre').onclick=()=>pick(map.getCenter());
 document.getElementById('map-world').onclick=()=>map.setView([20,0],1);
 panel.addEventListener('toggle',()=>{if(panel.open)map.invalidateSize();});
 new ResizeObserver(()=>map.invalidateSize()).observe(container);
 return {select,close(){if(document.body.classList.contains('atlas'))toggle(false);}};
}

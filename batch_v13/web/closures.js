export function drawClosures(ctx,scene){
 ctx.save();ctx.beginPath();ctx.rect(-192,-192,384,384);ctx.clip();
 for(const closure of scene.road_closures||[]){
  ctx.save();ctx.beginPath();
  for(const part of closure.parts)for(const ring of part){ring.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();}
  ctx.fillStyle='rgba(225,55,45,.38)';ctx.fill('evenodd');ctx.strokeStyle='#ffca61';ctx.lineWidth=.22;ctx.stroke();ctx.clip('evenodd');
  ctx.strokeStyle='rgba(255,235,180,.85)';ctx.lineWidth=.3;
  for(let x=-800;x<800;x+=3){ctx.beginPath();ctx.moveTo(x,-192);ctx.lineTo(x+384,192);ctx.stroke();}ctx.restore();
 }ctx.restore();
}
export function closureSummary(scene){
 const local=(scene.road_closures||[]).filter(c=>c.visible_in_cell);
 return local.length?`${local.length} closed road section(s). Red/yellow hatching marks unavailable routes; these are generation limits, not mapped barriers. `+[...new Set(local.map(c=>c.reason))].join('; '):'';
}

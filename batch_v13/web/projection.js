// Match projection.py. Keep legacy/synthetic frames linear.
const R=6378137, rad=Math.PI/180,unit=R*rad;
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const rotated=s=>s.world_cell.frame.projection==='oblique-mercator-sphere-v1';
export function geo(s,x,y){
 const c=s.world_cell,[a,b]=c.frame.origin;
 if(!rotated(s))return [s.origin[0]-y/unit,s.origin[1]+x/(unit*Math.cos(a*rad))];
 const lat=a*rad,A=(x+c.x*384)/R,B=-(y+c.y*384)/R;
 const u=Math.cos(A)/Math.cosh(B),v=Math.sin(A)/Math.cosh(B),w=Math.tanh(B);
 return [Math.asin(Math.sin(lat)*u+Math.cos(lat)*w)/rad,
  b+Math.atan2(v,Math.cos(lat)*u-Math.sin(lat)*w)/rad];
}
export function local(s,lat,lon){
 const c=s.world_cell,[a,b]=c.frame.origin;
 if(!rotated(s))return [wrap((lon-s.origin[1])*rad)*R*Math.cos(a*rad),(s.origin[0]-lat)*unit];
 const d=(lon-b)*rad,h=Math.cos(lat*rad),u=h*Math.cos(d),v=h*Math.sin(d),w=Math.sin(lat*rad);
 const cs=Math.cos(a*rad),sn=Math.sin(a*rad);
 return [R*wrap(Math.atan2(v,cs*u+sn*w)-c.x*384/R),-R*Math.atanh(cs*w-sn*u)-c.y*384];
}
export function direct([lat,lon],pin){
 const d=(pin.lon-lon)*rad,a=lat*rad,b=pin.lat*rad;
 const x=Math.sin(d)*Math.cos(b),y=Math.cos(a)*Math.sin(b)-Math.sin(a)*Math.cos(b)*Math.cos(d);
 const dot=Math.sin(a)*Math.sin(b)+Math.cos(a)*Math.cos(b)*Math.cos(d);
 return {metres:R*Math.atan2(Math.hypot(x,y),dot),bearing:(Math.round(Math.atan2(x,y)/rad)+360)%360};
}

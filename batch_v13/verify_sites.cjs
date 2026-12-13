// Test-only lookup across the paged local catalog, including synthetic roads.
// Keep long drives from pushing the origin and acceptance fixtures out of scope.
async function sitesFor(url,match){
 const found=[];
 for(let offset=0;;offset+=80){
  const res=await fetch(url+'/api/sites?offset='+offset);
  if(!res.ok)throw Error('Local catalog unavailable, HTTP '+res.status);
  const page=await res.json();
  found.push(...page.filter(match));
  if(page.length<80)return found;
 }
}
async function gridStart(url){
 const [first]=await sitesFor(url,s=>s.world_cell.frame.fixture==='grid'&&!s.world_cell.x&&!s.world_cell.y&&s.geometry_ready&&s.world_cell.frame.origin[0]===0&&s.world_cell.frame.origin[1]===179.99);
 if(!first)throw Error('Prepare the synthetic grid at 0, 179.99 for this test.');
 return first;
}
module.exports={sitesFor,gridStart};

// Synthetic valley, local metres. No real coordinates or commands for an aircraft.
export const targets=[[-210,-180],[165,-115],[10,35],[-110,225]].map(([x,z])=>({x,z}));
export const sensor={width:13.2,height:8.8,focal:8.8,px:5472};
export const SURVEY_DEFAULTS={pattern:'grid',height:70,side:60,front:75,shutter:800};
const square=500, n=100, cell=square/n;
export function planSurvey(cfg,ground,estimateError=0){
  const {height:h,front,side,pattern,speed,shutter}=cfg;
  const swath=h*sensor.width/sensor.focal, depth=h*sensor.height/sensor.focal;
  const gsd=100*swath/sensor.px, spacing=swath*(1-side/100), stride=depth*(1-front/100);
  const smear=speed/shutter*100/gsd;
  // A symmetric one-RMS projection trim is a sensitivity scenario, not a confidence bound.
  const margin=h*Math.tan(Math.min(60,Math.abs(estimateError))*Math.PI/180);
  const width=Math.max(0,swath-2*margin);
  let t=0,length=0,climb=0,lines=0,x=0,z=305,y=ground(x,z)+h;
  const points=[{x,y,z,t,imaging:false}],frames=[];
  function leg(X,Z,imaging=false) {
    const dx=X-x,dz=Z-z,dist=Math.hypot(dx,dz);
    if(dist<1e-6)return;
    const startX=x,startZ=z;
    // Interpolate terrain-following altitude every ≤10 m and capture at both ends.
    const shots=Math.ceil(dist/stride);
    const divisions=imaging?shots*Math.ceil(dist/shots/10):Math.ceil(dist/10);
    function expose(){frames.push({t,x,z,y,dx:dx/dist,dz:dz/dist});}
    if(imaging)expose();
    for(let i=1;i<=divisions;i++){
      x=startX+dx*i/divisions;z=startZ+dz*i/divisions;
      const next=ground(x,z)+h;
      climb+=Math.max(0,next-y);y=next;
      t+=dist/divisions/speed;
      points.push({x,y,z,t,imaging});
      if(imaging&&i%(divisions/shots)===0)expose();
    }
    length+=dist;
  }
  function grid(across){
    const span=square-swath,count=Math.ceil(span/spacing)+1,edge=(square-depth)/2;
    for(let i=0;i<count;i++){
      const a=span*(i/(count-1)-.5),b=i%2?edge:-edge;
      leg(...(across?[b,a]:[a,b]));leg(...(across?[-b,a]:[a,-b]),true);lines++;
    }
  }
  if(pattern==='rescue'){
    for(const i of [3,2,1,0]){const p=targets[i];leg(p.x,p.z,true);lines++;}
  }else{
    grid(false);if(pattern==='cross')grid(true);
  }
  leg(0,305);
  // Rasterise only actual photo centres and their oriented footprints, including return exclusions.
  const first=new Float64Array(n*n).fill(Infinity),hits=targets.map(()=>Infinity);
  const r=Math.hypot(width,depth)/2;
  for(const f of frames){
    const inside=(u,v)=>Math.abs((u-f.x)*f.dz-(v-f.z)*f.dx)<=width/2&&
      Math.abs((u-f.x)*f.dx+(v-f.z)*f.dz)<=depth/2;
    if(!width)continue;
    const minX=Math.max(0,Math.floor((f.x-r+250)/cell)),maxX=Math.min(n-1,Math.floor((f.x+r+250)/cell));
    const minZ=Math.max(0,Math.floor((f.z-r+250)/cell)),maxZ=Math.min(n-1,Math.floor((f.z+r+250)/cell));
    for(let j=minZ;j<=maxZ;j++)for(let i=minX;i<=maxX;i++){
      const k=j*n+i;
      if(first[k]===Infinity&&inside((i+.5)*cell-250,(j+.5)*cell-250))first[k]=f.t;
    }
    targets.forEach(({x,z},i)=>{if(!isFinite(hits[i])&&inside(x,z))hits[i]=f.t;});
  }
  const seen=Array.from(first).filter(Number.isFinite).sort((a,b)=>a-b);
  const at=time=>seen.filter(v=>v<=time).length/100;
  return {points,frames,targets,hits,first,at,coverage:seen.length/100,lines,length,climb,swath,width,gsd,margin,smear,seconds:t};
}
export function interpolate(rows,key,t){
  let lo=0,hi=rows.length-1;
  if(t<=rows[lo][key])return rows[lo];
  if(t>=rows[hi][key])return rows[hi];
  while(hi-lo>1){const m=(lo+hi)>>1;if(rows[m][key]<=t)lo=m;else hi=m;}
  const a=rows[lo],b=rows[hi],q=(t-a[key])/(b[key]-a[key]||1);
  return Object.fromEntries(Object.keys(a).map(k=>[k,a[k]+(b[k]-a[k])*q]));
}

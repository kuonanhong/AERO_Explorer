import * as T from 'three';

const {sin, cos, abs, min, max, hypot, exp, PI} = Math;
const bound = (v, a, b) => max(a, min(b, v));
const smooth = x => { x = bound(x, 0, 1); return x*x*(3-2*x); };
const river = z => 67*sin(z/114) - 21*cos(z/54);
const bank = z => 29 + 5*sin(z/69) + 2*cos(z/39);
const hill = (x,z,w,d) => exp(-(x*x/(w*w)+z*z/(d*d)));
const TAU = 2*PI;
const span = 1200;

// Synthetic river basin, metres above the water surface. Rendering and route
// planning deliberately share this continuous elevation function.
export function terrain(x,z) {
  const shore = abs(x-river(z))-bank(z);
  if (shore <= 0) return 0;
  const relief = 62*hill(x+329,z+163,145,185) + 43*hill(x+265,z-227,110,150)
    + 36*hill(x-370,z+301,140,215) + 29*hill(x-321,z-277,155,106);
  const folds = sin(x/39+z/62)*3 + 2.5*cos(z/26-x/45) + 1.4*sin(x/19-z/28);
  return min(84, 3.8*smooth(shore/17) + smooth(shore/105) *
    (4 + relief + (0.32 + relief/55)*folds));
}

function randomSequence() {
  let seed = 2318;
  return () => ((seed = (1664525*seed+1013904223) >>> 0) / 4294967296);
}

function bitmap(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

// Bake contour tint, illumination, rice plots and water into one shared map.
// The software view uses this same map without loading any remote map tiles.
function landscape() {
  const rng = randomSequence(), size = 512, base = bitmap(size);
  const ctx = base.getContext('2d'), raster = ctx.createImageData(size, size);
  const elevations = new Float32Array(size*size);
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
    elevations[row*size + col] = terrain((col/size-0.5)*span, (row/size-0.5)*span);
  }
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
    const i = row*size + col, h = elevations[i], z = (row/size-0.5)*span;
    const side = abs((col/size-0.5)*span-river(z))-bank(z);
    let rgb;
    if (side <= 0) {
      const depth = smooth(-side/12);
      rgb = [94-68*depth,185-55*depth,184-28*depth];
    } else if (side < 5) rgb = [211,197,147];
    else {
      const f = smooth((h-7)/38), g = smooth((h-52)/23);
      rgb = [145-77*f+55*g,176-46*f+23*g,104-8*f+30*g];
    }
    const slope = (elevations[i+1] - elevations[i-1] + elevations[i+size] - elevations[i-size]) || 0;
    const shade = bound(slope*13,-47,44) + rng()*9 - 4 + (h > 12 && h%10 < 0.38 ? -9 : 0);
    for (let n=0;n<3;n++) raster.data[4*i+n] = rgb[n]+shade;
    raster.data[4*i+3] = 255;
  }
  ctx.putImageData(raster,0,0);
  const map = bitmap(1536), c = map.getContext('2d');
  c.drawImage(base, 0, 0, map.width, map.height);
  c.translate(map.width/2, map.height/2);
  c.scale(map.width/span, map.height/span);
  const rect = (color,x,z,a,b) => {c.fillStyle=color; c.fillRect(x,z,a,b);};
  const features = [];
  function line(points, color, width) {
    c.beginPath();
    points.forEach(([x,z])=>c.lineTo(x,z));
    c.strokeStyle = color; c.lineWidth = width; c.stroke();
  }
  for (let i=0;i<1150;i++) {
    const z=rng()*span-600;
    rect('#9af6f44a',river(z)+(rng()-0.5)*bank(z)*1.6,z,0.9,1+rng()*7);
  }
  for (let ix=-10;ix<=11;ix++) for (let iz=-14;iz<=14;iz++) {
    const x = ix*33, z = iz*31;
    if (abs(x-river(z))<67 || terrain(x,z)>12 || rng()<0.24) continue;
    rect(['#d4c372aa','#a3b85fa8','#77ab6f99','#ced584a8','#4d995fa6'][Math.floor(rng()*5)],
      x-15.4,z-14.5,30.8,29);
    for (let k=-12;k<=12;k+=4) rect('#fffec526',x+k,z-14,0.6,28);
  }
  const bridgeZ=35, bridgeX=river(bridgeZ);
  for (const side of [-1,1]) {
    const road = Array.from({length:121},(_,i)=>{
      const z = i*10-600;
      return [river(z)+side*(bank(z)+43),z];
    });
    line(road,'#d8c69e',7.8); line(road,'#838b84',4.6);
  }
  line([[-430,72],[-240,35],[222,35],[367,-47],[600,-47]],'#d5c7a0',11);
  line([[-430,72],[-240,35],[222,35],[367,-47],[600,-47]],'#7b8484',7);
  for(let k=-210;k<215;k+=11) rect('#ffedb5',k,34.4,5,1.1);
  for (const [cx,cz] of [[179,-98],[-156,120],[204,81],[-85,-123],[108,257]]) {
    for (let i=-2;i<=2;i++) for (let j=-2;j<=2;j++) {
      const x=cx+i*19,z=cz+j*17;
      if(rng()<0.32 || abs(x-river(z))<bank(z)+25 || abs(z-35)<11 || terrain(x,z)>18) continue;
      const h=5+rng()*7, a=9+rng()*6, b=7+rng()*5;
      const roof=['#b35237','#cbc7b0','#2d7194','#df844d'][Math.floor(rng()*4)];
      features.push({type:'house',x,z,h,a,b,roof});
      rect('#223f494d',x-a/2+3,z-b/2+3,a,b);
      rect(roof,x-a/2,z-b/2,a,b);
    }
  }
  rect('#203f4b77',bridgeX-51,bridgeZ-3,104,12);
  rect('#ead8b0',bridgeX-52,bridgeZ-5,104,10);
  for (let i=0;i<2700;i++) {
    const x = rng()*1080-540, z = rng()*1080-540, y = terrain(x,z);
    const edge=abs(x-river(z))-bank(z);
    if(edge<7 || abs(edge-43)<6 || abs(z-35)<8 || (y<11 && edge>26)) continue;
    const h=4+rng()*9, radius=h*0.30, tint=['#236b56','#3c784f','#539152','#216651'][i%4];
    c.fillStyle='#14383145';
    c.beginPath(); c.ellipse(x+2,z+2,radius*1.4,radius,0.55,0,TAU); c.fill();
    c.fillStyle=tint;c.beginPath();c.arc(x,z,radius*0.83,0,TAU);c.fill();
    features.push({type:'tree',x,z,h,tint});
  }
  return {map,features,bridgeX,bridgeZ};
}

function sample(points,time) {
  if(!points.length) return {x:0,y:75,z:0};
  let a=0,b=points.length-1;
  while (b-a>1) {const m=(a+b)>>1;if(points[m].t<=time) a=m;else b=m;}
  const p=points[a], q=points[b], f=bound((time-p.t)/max(0.000001,q.t-p.t),0,1);
  return {x:p.x+(q.x-p.x)*f,y:p.y+(q.y-p.y)*f,z:p.z+(q.z-p.z)*f};
}

// Split long survey legs so scrubbing can reveal small increments of coverage.
function makeTrack(points,targets,swath) {
  const samples = [];
  if(points.length) samples.push(points[0]);
  for(let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i],steps=max(1,Math.ceil(hypot(b.x-a.x,b.z-a.z)/4));
    for(let j=1;j<=steps;j++) {
      const f=j/steps;
      samples.push({x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,z:a.z+(b.z-a.z)*f,t:a.t+(b.t-a.t)*f,imaging:b.imaging!==false});
    }
  }
  const found = targets.map(target=>{
    if(typeof target.seenAt==='number' && !Number.isNaN(target.seenAt)) return target.seenAt;
    const seen = samples.find(p=>p.imaging!==false && hypot(p.x-target.x,p.z-target.z)<=swath/2);
    return seen?.t ?? Infinity;
  });
  return {points,targets,swath,samples,found};
}

function frame(track,t) {
  const p=sample(track.points,t), a=sample(track.points,t-1.3), b=sample(track.points,t+1.3);
  const yaw = hypot(b.x-a.x,b.z-a.z)>0.01 ? Math.atan2(b.x-a.x,a.z-b.z) : 0;
  let lo=0,hi=track.samples.length;
  while(lo<hi){ const mid=(lo+hi)>>1; if(track.samples[mid].t<=t)lo=mid+1;else hi=mid; }
  return {p,yaw,count:max(0,lo-1)};
}

function software(canvas,land) {
  const c=canvas.getContext('2d');
  let track=makeTrack([],[],0);
  function draw(t,view) {
    const {p,yaw,count}=frame(track,t);
    const width=canvas.width,height=canvas.height, overview=view==='overview';
    const scale = min(width,height)/(overview?830:view==='chase'?435:280);
    c.setTransform(1,0,0,1,0,0);
    c.fillStyle='#173646';c.fillRect(0,0,width,height);
    c.save(); c.translate(width*0.5,height*(overview?0.5:0.68)); c.scale(scale,scale);
    if(!overview){c.rotate(-yaw); c.translate(-p.x,-p.z);}
    for(let row=-1;row<=1;row++)for(let col=-1;col<=1;col++) {
      c.save();
      c.translate(col*span,row*span);c.scale(col?-1:1,row?-1:1);
      c.drawImage(land.map,-600,-600,span,span);c.restore();
    }
    c.lineJoin='round';c.lineCap='round';
    function line(n,color,size,partial,coverage=false) {
      c.beginPath();
      for(let i=0;i<=n && i<track.samples.length;i++) {
        const a=track.samples[i];
        if(coverage && a.imaging===false)c.moveTo(a.x,a.z);
        else c.lineTo(a.x,a.z);
      }
      if(partial && (!coverage || track.samples[n+1]?.imaging))c.lineTo(p.x,p.z);
      c.strokeStyle=color;c.lineWidth=size;c.stroke();
    }
    line(count,'#25ffca61',max(0.1,track.swath),true,true);
    line(track.samples.length-1,'#153c50b5',4/scale);
    c.setLineDash([8/scale,6/scale]);line(track.samples.length-1,'#fffce6',2/scale);c.setLineDash([]);
    line(count,'#ffcb43',2.7/scale,true);
    track.targets.forEach(({x,z},i)=>{
      c.save();c.translate(x,z);if(!overview)c.rotate(yaw);c.scale(1/scale,1/scale);
      c.fillStyle=t>=track.found[i]?'#47ffca':'#ff6c49';
      c.strokeStyle='#0f3243';c.lineWidth=2;c.beginPath();c.arc(0,0,11,0,TAU);c.fill();c.stroke();
      c.fillStyle='#112835';c.textAlign='center';c.textBaseline='middle';c.font='bold 14px sans-serif';c.fillText(i+1,0,0);
      c.restore();
    });
    c.translate(p.x,p.z);c.rotate(yaw);c.scale(1/scale,1/scale);
    c.beginPath();c.moveTo(0,-17);c.lineTo(13,12);c.lineTo(0,7);c.lineTo(-13,12);c.closePath();
    c.fillStyle='#fff67c';c.strokeStyle='#182a38';c.lineWidth=3;c.fill();c.stroke();
    c.restore();
  }
  return {webgl:false,setRoute:(...args)=>{track=makeTrack(...args);},draw,dispose(){}};
}

function release(group) {
  const old = new Set();
  group.traverse(o=>{
    if(o.geometry && !o.isSprite) old.add(o.geometry);
    if(o.material) old.add(o.material);
    if(o.material?.map) old.add(o.material.map);
    if(o.isInstancedMesh) old.add(o);
  });
  old.forEach(x=>x.dispose());
  group.clear();
}

function addMesh(parent,geometry,material,x=0,y=0,z=0) {
  const m=new T.Mesh(geometry,material);
  m.position.set(x,y,z);parent.add(m);
  return m;
}

function terrainScene(root,land) {
  const tex = new T.CanvasTexture(land.map);
  tex.colorSpace=T.SRGBColorSpace; tex.anisotropy=4;
  // Continue the landscape outside the survey square on wide screens.
  tex.wrapS=tex.wrapT=T.MirroredRepeatWrapping;
  const apron=new T.PlaneGeometry(span*3,span*3,3,3);
  apron.rotateX(-PI/2);
  const uv=apron.getAttribute('uv');
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*3-1,uv.getY(i)*3-1);
  addMesh(root,apron,new T.MeshBasicMaterial({map:tex,color:0xcedacc}),0,-0.5);
  const grid = new T.PlaneGeometry(span,span,240,240);
  grid.rotateX(-PI/2);
  const p=grid.getAttribute('position');
  for(let i=0;i<p.count;i++)p.setY(i,terrain(p.getX(i),p.getZ(i)));
  grid.computeVertexNormals();
  addMesh(root,grid,new T.MeshBasicMaterial({map:tex}));
  const boxes=[],cones=[], posts=[];
  const box=(x,y,z,w,h,d,color,rz=0)=>boxes.push([x,y,z,w,h,d,color,rz]);
  for (const f of land.features) {
    const {x,z,h,a,b}=f, y=terrain(x,z);
    if(f.type==='house'){
      box(x,y+h*0.44,z,a,h*1.12,b,0xebe2c8);
      box(x,y+h,z,a+1,1.2,b+1,f.roof);
      for(const side of [-1,1])box(x,y+h*0.60,z+side*b/2,a*0.74,1.6,0.35,0x446279);
    }else{
      cones.push([x,y+h*0.53,z,h*0.71,h*0.94,h*0.71,f.tint,0]);
      posts.push([x,y+h*0.16,z,h*0.095,h*0.56,h*0.095,0x6d5743,0]);
    }
  }
  const {bridgeX:x,bridgeZ:z}=land;
  box(x,6,z,108,2,12,0x596972);
  for(const side of [-1,1]){
    box(x,7.7,z+side*5.9,108,1.6,0.64,0xe88249);
    for(const f of [-1,1]) {
      box(x+f*25,12,z+side*5.9,2.4,24,2,0xf5b778);
      for(let j=0;j<=4;j++) {
        const length=5+j*4;
        box(x+f*(25-length/2),14.6,z+side*5.9,hypot(14,length),0.37,0.4,0xf9e3ba,f*Math.atan2(14,length));
      }
    }
    for(let i=-2;i<=2;i++)box(x+21*i,3,z+side*4.5,2.6,7,2.6,0xc5c7ae);
  }
  // North-bank tanks and a red/white weather mast serve as fixed landmarks.
  for (const [cx,cz] of [[103,-248],[121,-248],[139,-248]]) {
    const y=terrain(cx,cz);
    posts.push([cx,y+5,cz,14,11,14,0xe5e7db,0],[cx,y+9,cz,14.3,1.4,14.3,0x357fab,0]);
  }
  for (let j=0;j<6;j++)posts.push([-180,terrain(-180,-180)+j*5+2.5,-180,2.1,5,2.1,j%2?0xff6f45:0xffffff,0]);
  const dummy=new T.Object3D();
  for (const [list,shape] of [[boxes,new T.BoxGeometry()],[cones,new T.ConeGeometry(0.5,1,6)],
    [posts,new T.CylinderGeometry(0.5,0.5,1,12)]]) {
    const batch=new T.InstancedMesh(shape,new T.MeshLambertMaterial({flatShading:true}),list.length);
    list.forEach(([x,y,z,w,h,d,color,rz],i)=>{
      dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.z=rz;
      dummy.updateMatrix();batch.setMatrixAt(i,dummy.matrix);batch.setColorAt(i,new T.Color(color));
    });
    root.add(batch);
  }
}

function strip(parent,track,width,paint,ground) {
  const positions=[],samples=track.samples,ends=[0];
  const lanes=ground?bound(Math.ceil(width/8),1,24):1;
  for(let i=1;i<samples.length;i++){
    const a=samples[i-1],b=samples[i],dx=b.x-a.x,dz=b.z-a.z,len=hypot(dx,dz)||1;
    if(ground && !b.imaging){ends.push(positions.length/3);continue;}
    for(let j=0;j<lanes;j++) {
      for(const k of [0,1,2,2,1,3]) {
        const p=k<2?a:b, side=((j+k%2)/lanes-0.5)*width;
        const x=p.x+side*dz/len,z=p.z-side*dx/len;
        positions.push(x,ground?terrain(x,z)+1.1:p.y+0.25,z);
      }
    }
    ends.push(positions.length/3);
  }
  const geom = new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  const layer = addMesh(parent,geom,new T.MeshBasicMaterial({side:T.DoubleSide,...paint}));
  layer.frustumCulled=false;
  return n=>geom.setDrawRange(0,ends[n] || 0);
}

function targetSprite(root,position,index) {
  const icon=bitmap(96),c=icon.getContext('2d');
  c.fillStyle='#ffffff';c.beginPath();c.arc(48,48,43,0,TAU);c.fill();
  c.strokeStyle='#102438';c.lineWidth=6;c.stroke();
  c.font='bold 49px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#102438';c.fillText(index+1,48,50);
  const map=new T.CanvasTexture(icon);map.colorSpace=T.SRGBColorSpace;
  const m=new T.Sprite(new T.SpriteMaterial({map,depthTest:false,depthWrite:false,fog:false}));
  m.position.set(position.x,terrain(position.x,position.z)+17,position.z);
  m.renderOrder=8;
  root.add(m);
  return m;
}

function droneModel(root) {
  const group=new T.Group();
  const body=new T.MeshBasicMaterial({color:0x0a2334}), tips=new T.MeshBasicMaterial({color:0xfcbb3e});
  for (const s of [-1,1]){
    addMesh(group,new T.BoxGeometry(9,0.8,0.8),body).rotation.y=s*PI/4;
    for (const k of [-1,1]) {
      addMesh(group,new T.CylinderGeometry(1.9,1.9,0.35,14),body,s*3,0.5,k*3);
      addMesh(group,new T.CylinderGeometry(0.8,0.8,0.6,10),tips,s*3,0.7,k*3);
    }
  }
  addMesh(group,new T.BoxGeometry(3.5,1.6,5),tips);
  addMesh(group,new T.ConeGeometry(2.7,5,4),tips,0,0,-4.4).rotation.x=-PI/2;
  root.add(group);
  return group;
}

function gpu(canvas,context,land) {
  const renderer=new T.WebGLRenderer({canvas,context,alpha:false,antialias:true});
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(48,1,0.4,9500);
  scene.background=new T.Color(0xb6dcdf);
  scene.fog=new T.Fog(0xc3e2e8,360,970);
  const sun=new T.DirectionalLight(0xfff1d1,2.05);sun.position.set(-400,700,-200);
  const overlays=new T.Group();
  scene.add(new T.HemisphereLight(0xe7f7ff,0x9cae9d,1.97),sun,overlays);
  terrainScene(scene,land);
  const pilot=droneModel(scene);
  const groundRing=addMesh(scene,new T.RingGeometry(7,10,36),new T.MeshBasicMaterial({color:0xf7f9c5,side:T.DoubleSide}));
  groundRing.rotation.x=-PI/2;
  const plumb=addMesh(scene,new T.CylinderGeometry(0.56,0.56,1,6),new T.MeshBasicMaterial({color:0xf8ee96}));
  const offset=new T.Vector3();
  let track=makeTrack([],[],0), icons=[],showCoverage=()=>{},showTravel=()=>{}, width=0,height=0;
  function setRoute(...args){
    release(overlays);
    track=makeTrack(...args);
    icons=track.targets.map((m,i)=>targetSprite(overlays,m,i));
    showCoverage=strip(overlays,track,track.swath,{color:0x35f2cf,transparent:true,opacity:0.43,depthWrite:false},true);
    strip(overlays,track,2.7,{color:0x173f54},false);
    const line=new T.Line(new T.BufferGeometry().setFromPoints(track.samples.map(p=>new T.Vector3(p.x,p.y+0.74,p.z))),
      new T.LineDashedMaterial({color:0xfff8cd,dashSize:7,gapSize:5}));
    line.computeLineDistances();overlays.add(line);
    showTravel=strip(overlays,track,3.4,{color:0xffc32b,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2},false);
  }
  function draw(t,view){
    if(width!==canvas.width || height!==canvas.height) {
      width=canvas.width;height=canvas.height;
      renderer.setSize(width,height,false);
    }
    const {p,yaw,count}=frame(track,t),overview=view==='overview',chase=view==='chase';
    const sx=sin(yaw),sz=-cos(yaw),y=terrain(p.x,p.z);
    camera.aspect=width/height;
    camera.fov=overview?42:chase?58:75;
    if(overview){
      const zoom=max(1,1/camera.aspect);
      camera.position.set(0,1040*zoom,465*zoom);
      camera.lookAt(0,32,0);
      scene.fog.near=1700*zoom;scene.fog.far=2800*zoom;
    }else{
      const back=chase?46:0,x=p.x-sx*back,z=p.z-sz*back;
      camera.position.set(x,max(terrain(x,z)+16,p.y+(chase?30:0)),z);
      camera.lookAt(p.x+sx*70,p.y-(chase?29:41),p.z+sz*70);
      scene.fog.near=360;scene.fog.far=900;
    }
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    pilot.position.set(p.x,p.y,p.z);pilot.rotation.y=-yaw;
    pilot.visible=overview||chase;pilot.scale.setScalar(overview?3.8:1.07);
    groundRing.position.set(p.x,y+1.6,p.z);
    plumb.position.set(p.x,(p.y+y)/2,p.z);
    plumb.scale.y=max(0.01,p.y-y);plumb.visible=overview;
    showTravel(count);showCoverage(count);
    icons.forEach((icon,i)=>{
      const depth=-offset.copy(icon.position).applyMatrix4(camera.matrixWorldInverse).z;
      icon.visible=depth>2;
      icon.material.color.setHex(t>=track.found[i]?0x4dffd6:0xff7a48);
      icon.scale.setScalar(depth*Math.tan(camera.fov*PI/360)*bound(53/max(1,canvas.clientHeight),0.056,0.16));
    });
    renderer.render(scene,camera);
  }
  return {webgl:true,setRoute,draw,dispose(){release(scene);renderer.dispose();}};
}

export function createExpedition(canvas) {
  const land=landscape();
  const context=canvas.getContext('webgl2',{alpha:false,antialias:true});
  const engine=context?gpu(canvas,context,land):software(canvas,land);
  return {
    webgl:engine.webgl,
    setRoute(points,targets=[],swath=0) {engine.setRoute(points,targets,swath);},
    draw(t,view='overview') {
      const ratio=min(1.6,window.devicePixelRatio||1);
      const w=max(2,Math.round(canvas.clientWidth*ratio)),h=max(2,Math.round(canvas.clientHeight*ratio));
      if(canvas.width!==w)canvas.width=w;
      if(canvas.height!==h)canvas.height=h;
      engine.draw(t,view);
    },
    dispose:engine.dispose
  };
}

import { mkdir, writeFile } from 'node:fs/promises';
import { Document, NodeIO } from '@gltf-transform/core';
import * as T from 'three';
import { designs } from './car-designs.mjs';

const output = new URL('../public/models/cars/', import.meta.url);
await mkdir(output, {recursive:true});
const palette = {
  Paint: [0x999999,.5,.3], Glass: [0x213748,.38,.16], Trim: [0x18202a,.16,.48],
  Chrome: [0xcad4df,.76,.22], Tyre: [0x17191e,.02,.8], Rim: [0x788494,.65,.26],
  HeadLight: [0xe3faff,.2,.17,[.62,.82,1]], TailLight: [0xed132a,.2,.25,[.68,.005,.01]]
};
const V = (x,y,z) => new T.Vector3(x,y,z);
const tau = 2*Math.PI;
const range = (n, fn) => Array.from({length:n}, (_,i)=>fn(i));
const mix = (a,b,t)=>a+(b-a)*t;
const power = (x,p)=>Math.sign(x)*Math.abs(x)**p;

// Connect closed contours in order. Separate end vertices keep the cap crease
// sharp without splitting the normals along the longitudinal panel seams.
function loft(rings, loop=false) {
  const n=rings[0].length, m=rings.length, points=rings.flat(), faces=[];
  for(let i=0;i<(loop?m:m-1);i++) for(let j=0;j<n;j++){
    const a=i*n, b=((i+1)%m)*n, k=(j+1)%n;
    faces.push(a+j,a+k,b+j, b+j,a+k,b+k);
  }
  if(!loop) for(const end of [0,m-1]){
    const ring=rings[end], base=points.length;
    points.push(...ring);
    const contour=ring.map(p=>new T.Vector2(p.x,p.y));
    for(const [a,b,c] of T.ShapeUtils.triangulateShape(contour,[])){
      const flip=T.ShapeUtils.isClockWise(contour) !== (end===0);
      faces.push(base+a,base+(flip?c:b),base+(flip?b:c));
    }
  }
  // Ring axes vary between tyres, shells and aero pieces.
  let volume=0;
  const cross=V();
  for(let i=0;i<faces.length;i+=3){
    const [a,b,c]=faces.slice(i,i+3).map(k=>points[k]);
    volume+=a.dot(cross.crossVectors(b,c));
  }
  if(volume<0) faces.reverse();
  const g=new T.BufferGeometry().setFromPoints(points).setIndex(faces);
  g.computeVertexNormals();
  return g;
}

function parts(){
  const batches=new Map();
  function add(mat,g){
    if(!batches.has(mat)) batches.set(mat,{positions:[],normals:[],indices:[]});
    const {positions,normals,indices}=batches.get(mat), offset=positions.length/3;
    for(const i of g.index.array) indices.push(i+offset);
    positions.push(...g.attributes.position.array);
    normals.push(...g.attributes.normal.array);
  }
  function box(mat,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    add(mat,new T.BoxGeometry(w,h,d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z));
  }
  // Rounded rectangular lens or vent, tapered into its mounting surface.
  function pod(mat,x,y,z,w,h,d,ry=0,rz=0,p=.46){
    const g=loft([[-.5,.83],[-.32,1],[.32,1],[.5,.83]].map(([f,s])=>
      range(12,i=>V(w*s*power(Math.cos(i*tau/12),p)/2,h*s*power(Math.sin(i*tau/12),p)/2,d*f))));
    add(mat,g.rotateZ(rz).rotateY(ry).translate(x,y,z));
  }
  return {add,box,pod,batches};
}

function wheel(car,side){
  const {add,box,batches}=parts(), r=car.radius;
  function lathe(mat,profile){
    add(mat,loft(range(32,i=>profile.map(([x,rad])=>
      V(side*x,rad*Math.cos(i*tau/32),rad*Math.sin(i*tau/32)))),true));
  }
  lathe('Tyre',[[-.125,r-.08],[-.13,r-.036],[-.114,r-.009],[-.09,r],
    [.09,r],[.114,r-.009],[.13,r-.036],[.125,r-.08]]);
  lathe('Rim',[[-.122,r-.073],[.126,r-.073],[.134,r-.087],[.11,r-.097],[-.122,r-.097]]);
  function disc(mat,x,rad,depth){
    add(mat,new T.CylinderGeometry(rad,rad,depth,24).rotateZ(Math.PI/2).translate(side*x,0,0));
  }
  disc('Trim',.046,r-.094,.028);
  disc('Rim',.066,r-.159,.012);
  disc('Rim',.114,.079,.055);
  disc('Trim',.144,.046,.009);
  for(let i=0;i<car.spokes;i++){
    const t=i*tau/car.spokes;
    const spoke=new T.BoxGeometry(.035,r-.115,car.spokes>6?.037:.059)
      .rotateX(.16*side).translate(.106*side,(r-.052)/2,0).rotateX(t);
    add('Rim',spoke);
  }
  return batches;
}

// Monotone smoothstep between styling stations prevents overshoot at the ends.
function sample(rows,z){
  const i=rows.findIndex(r=>r[0]>=z);
  if(i<=0) return rows[i===0?0:rows.length-1].slice(1);
  const a=rows[i-1], b=rows[i], t=(z-a[0])/(b[0]-a[0]);
  return a.slice(1).map((v,k)=>mix(v,b[k+1],t*t*(3-2*t)));
}

function shell(car,{add,box,pod}){
  const {half,axles,radius,profile,cabin}=car;
  const arch=radius+.045;
  const stations=[-half,-half+.035,-half+.10,half-.1,half-.035,half];
  for(const z of axles){
    for(let i=0;i<=18;i++) stations.push(z+arch*Math.sin(Math.PI*(i/18-.5)));
    stations.push(z-arch-.035,z+arch+.035);
  }
  for(const z of range(37,i=>mix(-half,half,i/36))){
    if(stations.every(s=>Math.abs(s-z)>.032)) stations.push(z);
  }
  const rings=stations.sort((a,b)=>a-b).map(z=>{
    const [w,h,crown]=sample(profile,z);
    const u=Math.min(...axles.map(a=>Math.abs(a-z)));
    const low=u<arch+.0001 ? radius+Math.sqrt(Math.max(0,arch*arch-u*u)) : .155;
    const gap=h-low;
    const flank=[[.30,crown+.006],[.56,crown-.016],[.68,h-.025],[.78,h],
      [.88,h-.004],[.96,h-gap*.09],[.995,h-gap*.20],[1,h-gap*.32],
      [.985,h-gap*.43],[.969,h-gap*.48],[.96,low+gap*.20],[.98,low+gap*.08],
      [.965,low+.008],[.90,low],[.65,Math.min(low,crown-.09)]];
    const right=flank.map(([x,y])=>V(x*w,y,z));
    return [V(0,crown,z),...right,...right.slice().reverse().map(v=>V(-v.x,v.y,z))];
  });
  add('Paint',loft(rings));
  box('Trim',0,.30,0,1.30,.32,half*2-.25);
  for(const s of [-1,1]){
    const mid=(axles[0]+axles[1])/2;
    pod('Trim',s*.876,.146,mid,.13,.09,axles[1]-axles[0]-2*arch-.04);
    box('Paint',s*.925,.176,mid,.038,.045,axles[1]-axles[0]-2*arch-.09);
  }
  // A glass canopy with roof skin and swept pillars following the same curves.
  const path=new T.CatmullRomCurve3(cabin.map(([z,y,w])=>V(w,y,z)));
  const glass=path.getPoints(26).map(({x:w,y,z})=>{
    const base=Math.min(...sample(profile,z).slice(1))-.065;
    const side=[[.52,y-.009],[.88,y-.031],[1,y-.062],
      [1+.5*(.81/w-1)+.012,mix(y-.062,base,.5)],[.81/w,base],[.77/w,base-.035]];
    const right=side.map(([f,h])=>V(w*f,h,z));
    return [V(0,y,z),...right,...right.slice().reverse().map(v=>V(-v.x,v.y,z))];
  });
  for(const end of [0,26]){
    const dir=end===0?-1:1;
    const extension=glass[end].map(v=>V(v.x,v.y-.16,v.z+dir*.21));
    if(end) glass.push(extension);
    else glass.unshift(extension);
  }
  add('Glass',loft(glass));
  glass.shift();
  glass.pop();
  const [start,end]=car.roof;
  const roof=glass.slice(start,end+1).map(r=>{
    const top=[...r.slice(-3),...r.slice(0,4)];
    return [...top.map(v=>V(v.x*1.025,v.y+.016,v.z)),
      ...top.reverse().map(v=>V(v.x*1.025,v.y-.014,v.z))];
  });
  add('Paint',loft(roof));
  for(const s of [-1,1]){
    const edge=glass.map(r=>s===1?r[3]:r.at(-3));
    for(const [a,b] of [[0,start+1],[end-1,26]]){
      const rear=a!==0;
      add('Paint',loft(edge.slice(a,b+1).map(({x,y,z})=>{
        const w=rear?car.pillar:.045;
        return [V(x-s*w,y+.054,z),V(x+s*.022,y+.025,z),
          V(x+s*.034,y-.04,z),V(x-s*w,y-.035,z)];
      })));
    }
    const mirror=edge[4];
    box('Trim',s*.827,mirror.y-.034,mirror.z,.155,.037,.052,0,0,s*.32);
    pod('Paint',s*.903,mirror.y+.008,mirror.z,.17,.092,.135,-s*.25);
    pod('Glass',s*.903,mirror.y+.008,mirror.z+.057,.134,.063,.029,-s*.25);
    pod('Chrome',s*.921,.72,car.handle,.032,.031,.17);
  }
}

function details(car,p){
  const {box,pod}=p, z=car.half;
  for(const s of [-1,1]){
    pod('Trim',s*.56,.272,z,.29,.158,.15);
    pod('Chrome',s*.56,.274,z+.062,.233,.115,.08);
    pod('Trim',s*.56,.274,z+.096,.197,.082,.025);
  }
  pod('Trim',0,.144,-z+.014,1.81,.071,.20);
  pod('Trim',0,.163,z-.018,1.78,.109,.16);
  for(const x of [-.32,-.16,0,.16,.32]) box('Trim',x,.163,z,.024,.138,.158);
  car.style(p,z);
}

async function build(car){
  const doc=new Document(), scene=doc.createScene(), buffer=doc.createBuffer();
  const materials={};
  for(const [name,[color,metal,rough,light]] of Object.entries(palette)){
    materials[name]=doc.createMaterial(name)
      .setBaseColorFactor([...new T.Color(color).convertSRGBToLinear().toArray(),1])
      .setMetallicFactor(metal).setRoughnessFactor(rough).setEmissiveFactor(light||[0,0,0]);
  }
  let triangles=0;
  const bounds=new T.Box3();
  function attach(name,batches,position){
    const mesh=doc.createMesh(name);
    scene.addChild(doc.createNode(name).setTranslation(position).setMesh(mesh));
    const accessor=(type,data)=>doc.createAccessor().setBuffer(buffer).setType(type).setArray(data);
    for(const [mat,{positions,normals,indices}] of batches){
      const pos=new Float32Array(positions);
      for(let i=0;i<pos.length;i+=3){
        bounds.expandByPoint(V().fromArray(pos,i).add(V(...position)));
        if(Math.abs(Math.hypot(normals[i],normals[i+1],normals[i+2])-1)>.0001)
          throw Error(car.name+' invalid normal in '+mat);
      }
      for(let i=0;i<indices.length;i+=3){
        const [a,b,c]=indices.slice(i,i+3).map(k=>V().fromArray(pos,k*3));
        if(!(b.sub(a).cross(c.sub(a)).lengthSq()>1e-18)) throw Error(car.name+' degenerate '+mat);
      }
      triangles+=indices.length/3;
      mesh.addPrimitive(doc.createPrimitive().setMaterial(materials[mat])
        .setAttribute('POSITION',accessor('VEC3',pos))
        .setAttribute('NORMAL',accessor('VEC3',new Float32Array(normals)))
        .setIndices(accessor('SCALAR',new Uint16Array(indices))));
    }
  }
  const body=parts();
  shell(car,body);
  details(car,body);
  attach('Body',body.batches,[0,0,0]);
  for(const side of [-1,1]) car.axles.forEach((z,i)=>{
    attach('Wheel_'+(i?'R':'F')+(side<0?'L':'R'),wheel(car,side),[side*.83,car.radius,z]);
  });
  const {x,y,z}=bounds.getSize(V());
  if(x<1.85 || x>2 || y<1.1 || y>1.35 || z<4.3 || z>4.7 || Math.abs(bounds.min.y)>1e-6)
    throw Error(car.name+' outside required dimensions or off the ground');
  const bytes=await new NodeIO().writeBinary(doc);
  if(triangles>=15000 || bytes.length>=400000) throw Error('Over budget: '+car.name);
  await writeFile(new URL(car.name+'.glb',output),bytes);
  console.log(car.name,triangles,'triangles,',bytes.length,'bytes');
}
for(const car of designs) await build(car);

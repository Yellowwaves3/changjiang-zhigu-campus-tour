import * as THREE from './vendor/three.module.js';
import {OrbitControls} from './vendor/OrbitControls.js';
import {createGlassLook} from './materials/glass-preset.js';
import {createAFacadeLook} from './materials/a-facade-preset.js';
import {createCampusRenderer,createCampusDepthController,configureCampusSun} from './materials/render-quality.js';
import {createCampusTrees} from './Vegetation/vegetation.js';
import {makeSurroundGeometry} from './materials/site-surround.js';

if (!window.parkUI) await new Promise(ok => window.addEventListener('park-ui-ready',ok,{once:true}));
const ui = window.parkUI;
const stage = document.querySelector('#scene');
const selector = document.querySelector('#building');
const errors = window.parkErrors = [];

async function read(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(path + ' ' + response.status);
  return response;
}

async function meshBuffer(path) {
  const response = await read(path);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // Some static hosts deliver predecoded resources even when the extension is neutral.
  if (bytes[0] !== 31 || bytes[1] !== 139) return bytes.buffer;
  if (typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
  }
  const {gunzipSync} = await import('./vendor/fflate.js');
  const data = gunzipSync(bytes);
  return data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
}

function skyTexture() {
  const canvas = document.createElement('canvas');
  canvas.width=512; canvas.height=256;
  const ctx=canvas.getContext('2d');
  const g=ctx.createLinearGradient(0,0,0,256);
  [[0,'#738b63'],[.44,'#aab99d'],[.49,'#c4cec2'],[.515,'#e3edf2'],[.6,'#c9dfed'],[.78,'#a2c6df'],[1,'#79a3c8']].forEach(([t,c])=>g.addColorStop(1-t,c));
  ctx.fillStyle=g; ctx.fillRect(0,0,512,256);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.mapping=THREE.EquirectangularReflectionMapping;
  return texture;
}

async function boot() {
  const phone = matchMedia('(max-width:780px), (pointer:coarse)').matches;
  const renderer = createCampusRenderer(THREE,{antialias:true,powerPreference:phone?'default':'high-performance',alpha:false});
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.transmissionResolutionScale = phone ? .36 : .72;
  renderer.domElement.setAttribute('aria-label','三维园区，可拖动旋转和缩放');
  renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();ui.fail('三维显示已中断，可切换下方视角看图');});
  stage.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background=skyTexture();
  scene.fog=new THREE.FogExp2('#d3e0db',.00048);
  const camera=new THREE.PerspectiveCamera(40,1,.3,1200);
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.enableDamping=true; controls.dampingFactor=.115; controls.maxPolarAngle=Math.PI*.493;
  controls.minDistance=3; controls.maxDistance=2100; controls.screenSpacePanning=true;
  const sun=new THREE.DirectionalLight('#fff2da',2.7);
  sun.position.set(-115,230,150);
  scene.add(sun,new THREE.HemisphereLight(0xe8f3ff,0x909270,2.0));
  configureCampusSun(THREE,renderer,sun);
  sun.shadow.mapSize.setScalar(phone?2048:4096);
  renderer.shadowMap.autoUpdate=false;
  const backdrop=new THREE.Mesh(new THREE.PlaneGeometry(3500,3500),new THREE.MeshStandardMaterial({color:'#a7b392',roughness:1}));
  backdrop.rotation.x=-Math.PI/2;backdrop.position.y=-.57;backdrop.receiveShadow=true;
  scene.add(backdrop);
  const glass=createGlassLook(THREE,renderer),facade=createAFacadeLook(THREE,renderer);
  const textures=new Map(),objects=new Map(),partGroups={},bookmarks=new Map(),depthObjects=[backdrop];
  let syncDepth=()=>{},raf=0,drawing=false,armed=false;
  function draw(){
    raf=0; if(document.hidden) return;
    drawing=true;
    const more=controls.update();
    syncDepth();renderer.render(scene,camera);drawing=false;
    if (more) invalidate();
  }
  function invalidate(){if(armed&&!drawing&&!raf&&!document.hidden)raf=requestAnimationFrame(draw);}
  controls.addEventListener('change',invalidate);
  const texManager=new THREE.LoadingManager();
  texManager.onError=url=>errors.push(url);
  const textureLoader=new THREE.TextureLoader(texManager);
  const pendingTextures=[];
  function getTexture(url,colour=true){
    if(!url)return null;
    const key=url+(colour?'d':'s');
    if(textures.has(key))return textures.get(key);
    let done;
    pendingTextures.push(new Promise((resolve,reject)=>done={resolve,reject}));
    const t=textureLoader.load('./'+url,()=>{done.resolve();invalidate();},undefined,()=>done.reject(new Error(url)));
    t.colorSpace=colour?THREE.SRGBColorSpace:THREE.NoColorSpace;
    t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.anisotropy=Math.min(phone?4:8,renderer.capabilities.getMaxAnisotropy());
    textures.set(key,t);return t;
  }
  const ground=await (await read('./data/ground.json')).json();
  function makeMaterial(zone,name,d) {
    const map=getTexture(d.map_kd), rgb=d.Kd||[1,1,1];
    const color=new THREE.Color().setRGB(rgb[0],rgb[1],rgb[2],THREE.SRGBColorSpace);
    if (name==='glass_blue'||name.endsWith('_glass')) return glass.material({zone,name,map});
    if (zone==='A'||zone==='C')return facade.material(name,{color,map});
    return new THREE.MeshStandardMaterial({name,color,map,
      roughness:ground[name]?.roughness??d.Pr??(zone==='Entrance'?.54:.84),
      metalness:d.Pm??(ground[name]?0:.04),side:zone==='BD'?THREE.DoubleSide:THREE.FrontSide,
      bumpMap:getTexture(d.map_bump||d.bump,false),bumpScale:d.bumpScale??.01});
  }
  function batchForPhone(zone, group, materials) {
    // All OBJ components already use campus coordinates. Share draws between buildings
    // while retaining one named node and the original world bounds for each component.
    const pieces=group.children.slice(), byMaterial=new Map();
    const vertexCount=pieces.reduce((total,m)=>total+m.geometry.attributes.position.count,0);
    const attributes=new Float32Array(vertexCount*8);
    let firstVertex=0;
    for (const mesh of pieces){
      const g=mesh.geometry;
      attributes.set(g.attributes.position.data.array,firstVertex*8);
      const marker=new THREE.Group();marker.name=mesh.name;
      marker.userData.worldBounds=g.boundingBox.clone();
      group.remove(mesh);group.add(marker);objects.set(marker.name,marker);
      for(const part of g.groups){
        const name=mesh.material[part.materialIndex].name;
        if (!byMaterial.has(name)) byMaterial.set(name,[]);
        byMaterial.get(name).push({firstVertex,indices:g.index.array.subarray(part.start,part.start+part.count)});
      }
      firstVertex+=g.attributes.position.count;
    }
    const g=new THREE.BufferGeometry(), interleaved=new THREE.InterleavedBuffer(attributes,8);
    for(const [name,n,off] of [['position',3,0],['normal',3,3],['uv',2,6]])g.setAttribute(name,new THREE.InterleavedBufferAttribute(interleaved,n,off));
    const total=pieces.reduce((a,m)=>a+m.geometry.index.count,0);
    const buffer=vertexCount<=65536?new Uint16Array(total):new Uint32Array(total);
    const palette=[];let at=0;
    for (const [name,parts] of byMaterial){
      const start=at;
      for (const {firstVertex,indices} of parts)for (const idx of indices) buffer[at++]=idx+firstVertex;
      g.addGroup(start,at-start,palette.length);palette.push(materials[name]);
    }
    g.setIndex(new THREE.BufferAttribute(buffer,1));g.computeBoundingBox();g.computeBoundingSphere();
    const batched=new THREE.Mesh(g,palette);batched.name=zone;batched.receiveShadow=batched.castShadow=true;
    group.add(batched);
  }
  async function loadZone(zone){
    const data=await meshBuffer('./data/'+zone+'.mesh');
    if (new DataView(data).getUint32(0,false)!==0x435a5631)throw new Error('Invalid mesh '+zone);
    const size=new DataView(data).getUint32(4,true),base=8+size;
    const header=JSON.parse(new TextDecoder().decode(new Uint8Array(data,8,size)));
    const mats=Object.fromEntries(Object.entries(header.materials).map(([key,val])=>[key,makeMaterial(zone,key,val)]));
    const group=new THREE.Group();group.name=zone;
    for(const item of header.objects){
      const geom=new THREE.BufferGeometry();
      const attr=new THREE.InterleavedBuffer(new Float32Array(data,base+item.p,item.v*8),8);
      geom.setAttribute('position',new THREE.InterleavedBufferAttribute(attr,3,0));
      geom.setAttribute('normal',new THREE.InterleavedBufferAttribute(attr,3,3));
      geom.setAttribute('uv',new THREE.InterleavedBufferAttribute(attr,2,6));
      const palette=[];let n=0;
      for(const [name,count] of item.groups){
        geom.addGroup(n,count,palette.length);palette.push(mats[name]);n+=count;
      }
      geom.setIndex(new THREE.BufferAttribute(new (item.small?Uint16Array:Uint32Array)(data,base+item.i,n),1));
      geom.computeBoundingBox();geom.computeBoundingSphere();
      const mesh=new THREE.Mesh(geom,palette);
      mesh.name=item.name;mesh.castShadow=zone!=='Site';mesh.receiveShadow=true;
      group.add(mesh);objects.set(mesh.name,mesh);
    }
    if (phone && ['A','C','BD'].includes(zone)) batchForPhone(zone,group,mats);
    for (const node of group.children) {
      if (node.userData.worldBounds) {
        depthObjects.push(node);
      } else if (node.isMesh) depthObjects.push(node);
    }
    partGroups[zone]=group;scene.add(group);
  }
  let viewKey='entry';
  function frameCampus(key,aspect) {
    const dir=new THREE.Vector3(...(key==='top'?[0,1,.00001]:[-.71,.80,.87])).normalize();
    const right=new THREE.Vector3(0,1,0).cross(dir).normalize(),up=dir.clone().cross(right);
    const center=new THREE.Vector3(0,6,0),points=[];
    for(const x of [-191,191])for(const z of [-215,215])points.push(new THREE.Vector3(x,1.35,z));
    for(const x of [-150,150])for(const z of [-165,165])points.push(new THREE.Vector3(x,36,z));
    const vertical=Math.tan(THREE.MathUtils.degToRad(20))*.90,horizontal=vertical*aspect;
    let distance=0;
    for(let pass=0;pass<5;pass++){
      const dots=points.map(p=>{const r=p.clone().sub(center);return [r.dot(right),r.dot(up),r.dot(dir)];});
      distance=Math.max(...dots.map(([x,y,z])=>Math.max(Math.abs(x)/horizontal,Math.abs(y)/vertical)+z));
      if(pass===4)break;
      const xs=dots.map(([x,,z])=>x/(distance-z)),ys=dots.map(([,y,z])=>y/(distance-z));
      center.addScaledVector(right,(Math.min(...xs)+Math.max(...xs))*distance/2);
      center.addScaledVector(up,(Math.min(...ys)+Math.max(...ys))*distance/2);
    }
    return [center.clone().addScaledVector(dir,distance).toArray(),center.toArray()];
  }
  function setView(key){
    const aspect=camera.aspect;
    viewKey=key;
    let eye,look;
    if (key==='all'||key==='top'){
      [eye,look]=frameCampus(key,aspect);
    }else if(bookmarks.has(key)){
      const [item,mark]=bookmarks.get(key);
      if(mark){look=mark.target;const factor=Math.max(1,1/aspect);eye=mark.offset.map((v,i)=>look[i]+v*factor);}
      else{
        const box=item.userData.worldBounds||new THREE.Box3().setFromObject(item),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()),span=Math.max(size.x,size.z,size.y)*Math.max(1,1/aspect);
        look=center.toArray();eye=[center.x-span*.87,center.y+span*.73,center.z+span*1.25];
      }
    }else{
      viewKey='entry';
      if (aspect<1){eye=[-65,7.1,246+(1/aspect-1)*5];look=[-53,11,158];}
      else {eye=[-55,9,261];look=[-77,11.2,155];}
    }
    controls.reset();
    camera.fov=viewKey==='entry'?(aspect<1?52:40):40;
    camera.updateProjectionMatrix();
    camera.position.fromArray(eye);controls.target.fromArray(look);controls.update();invalidate();
  }
  function resize(){
    const width=stage.clientWidth,height=stage.clientHeight;
    camera.aspect=width/Math.max(height,1);camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(phone?1.45:1.65,devicePixelRatio||1,Math.sqrt(2350000/(width*height))));
    renderer.setSize(width,height,false);invalidate();
  }
  resize();setView('entry');
  new ResizeObserver(resize).observe(stage);
  const treeBase=new URL('./Vegetation/',import.meta.url).href;
  const catalogPromise=read('./data/catalog.json').then(r=>r.json());
  ui.progress('正在载入入口与园景…');
  const treesPromise=createCampusTrees(THREE,treeBase,renderer);
  await Promise.all(['A','Site','Entrance'].map(loadZone));
  const lawn=partGroups.Site.children.flatMap(mesh=>mesh.material).find(m=>m.name==='ground_lawn');
  if(lawn?.map){
    const perimeter=await (await read('./data/boundary.json')).json();
    backdrop.geometry.dispose();backdrop.geometry=makeSurroundGeometry(THREE,perimeter);
    backdrop.position.y=1.275;backdrop.material.map=lawn.map;
    backdrop.material.color.set('#c9cdbd');backdrop.material.needsUpdate=true;
  }
  partGroups.Vegetation=await treesPromise;
  scene.add(partGroups.Vegetation);depthObjects.push(partGroups.Vegetation);
  const shadows=()=>{renderer.shadowMap.needsUpdate=true;invalidate();};
  syncDepth=createCampusDepthController(THREE,camera,depthObjects);
  armed=true;shadows();
  ui.progress('正在载入其余片区…');
  await Promise.all(['C','BD'].map(loadZone));
  const catalog=await catalogPromise;
  const groupBoxes={};
  for(const [name,obj] of objects){
    if(!name.includes('Building')&&!name.includes('Amenity'))continue;
    const listing=catalog[name];
    const bounds=obj.userData.worldBounds || new THREE.Box3().setFromObject(obj);
    const zone=listing?.zone || (name.startsWith('C_')?'C':bounds.getCenter(new THREE.Vector3()).x<0?'B':'D');
    (groupBoxes[zone]??=[]).push([listing,obj,name]);
  }
  for(const zone of ['A','B','C','D']){
    const opt=document.createElement('optgroup');opt.label=zone+' 区';selector.add(opt);
    for (const [m,obj,name] of (groupBoxes[zone]||[]).sort((a,b)=>(a[0]?.number??a[2]).localeCompare(b[0]?.number??b[2],'zh',{numeric:true}))){
      if(m){
        m.views.forEach((view,index)=>{
          const key=m.number+(index?'-'+(index+1):'');
          opt.append(new Option(m.number+(view.text==='OVU'?' · OVU':index?' · 侧面':''),key));
          bookmarks.set(key,[obj,view.camera]);
        });
      }else{
        const amenity=name.includes('Amenity'), key=amenity?'amenity':name;
        const suffix=name.match(/(\d+)$/)?.[1];
        opt.append(new Option(amenity?'配套楼':zone+' 区 · 组件 '+(suffix||name),key));bookmarks.set(key,[obj,null]);
      }
    }
  }
  await Promise.all(pendingTextures);
  facade.environment(glass.environment);
  syncDepth=createCampusDepthController(THREE,camera,depthObjects);
  window.parkScene={setView,renderer,scene,camera,controls,groups:partGroups,ready:true,
    toggleTrees(){const t=partGroups.Vegetation;t.visible=!t.visible;shadows();return t.visible;},
    redraw(){syncDepth();renderer.render(scene,camera);}
  };
  document.addEventListener('visibilitychange',invalidate);
  ui.restore();ui.ready();shadows();
}
boot().catch(error=>{errors.push(String(error));console.error(error);ui.fail('当前设备以园区图片浏览，可切换三个视角');});

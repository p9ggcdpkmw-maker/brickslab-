import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SET_IDS = ['araba']; 

let PARTS = [];
let COLORS = [];
let SETS = {};

async function loadData(){
  try {
    [PARTS, COLORS] = await Promise.all([
      fetch('./data/parts.json').then(r => { if(!r.ok) throw 0; return r.json(); }),
      fetch('./data/colors.json').then(r => { if(!r.ok) throw 0; return r.json(); })
    ]);
    const setResults = await Promise.all(
      SET_IDS.map(id => fetch(`./data/sets/${id}.json`).then(r => r.ok ? r.json() : null))
    );
    SET_IDS.forEach((id, i) => { if(setResults[i]) SETS[id] = setResults[i]; });
  } catch(e){
    document.getElementById('loader').innerHTML = '<p style="color:#ff8a80;text-align:center">⚠️ Veri dosyaları yüklenemedi.</p>';
    throw e;
  }
}

const STUD = 1, BRICK_H = 1.2, PLATE_H = 0.4, MIN_C = -16, MAX_C = 16;

const canvas = document.getElementById('c');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e13);
scene.fog = new THREE.Fog(0x0b0e13, 50, 110);

const camera = new THREE.PerspectiveCamera(45, innerWidth/innerHeight, 0.1, 400);
camera.position.set(12, 12, 18);

const renderer = new THREE.WebGLRenderer({ canvas, antialias:true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 6;
controls.maxDistance = 60;
controls.maxPolarAngle = Math.PI/2 - 0.03;
controls.target.set(0, 1.5, 0);

scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x2a2f3a, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(18, 30, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0009;
const sc = sun.shadow.camera;
sc.left=-26; sc.right=26; sc.top=26; sc.bottom=-26; sc.near=1; sc.far=90;
scene.add(sun);

const groundMesh = new THREE.Mesh(new THREE.BoxGeometry(32, 0.6, 32), new THREE.MeshStandardMaterial({ color:0x1d2531, roughness:0.95 }));
groundMesh.position.y = -0.3;
groundMesh.receiveShadow = true;
scene.add(groundMesh);
const grid = new THREE.GridHelper(32, 32, 0x33445c, 0x223040);
grid.position.y = 0.004;
scene.add(grid);

const geoCache = new Map();
const matCache = new Map();

function getMaterial(color){
  if(!matCache.has(color)) matCache.set(color, new THREE.MeshStandardMaterial({ color, roughness:0.38, metalness:0.04 }));
  return matCache.get(color);
}

// GELİŞMİŞ GEOMETRİLER (Tekerlek, Çamurluk, Eğim eklendi)
function buildGeometry(w, d, height, type = 'brick'){
  const k = `${w}x${d}x${height}x${type}`;
  if(geoCache.has(k)) return geoCache.get(k);

  const parts = [];
  
  if (type === 'wheel') {
    const tire = new THREE.CylinderGeometry(height/2, height/2, w*0.8, 16);
    tire.rotateZ(Math.PI/2);
    parts.push(tire);
    const rim = new THREE.CylinderGeometry(height/3, height/3, w*0.85, 8);
    rim.rotateZ(Math.PI/2);
    parts.push(rim);
  } 
  else if (type === 'slope') {
    // Gerçekçi eğim (ön cam vb için)
    const body = new THREE.BoxGeometry(w*STUD, height, d*STUD);
    body.translate(0, height/2, 0);
    // Üst kısmı eğmek için özel vertex manipülasyonu yerine basit kesik kutu
    const pos = body.attributes.position;
    for(let i=0; i<pos.count; i++){
      if(pos.getY(i) > 0 && pos.getZ(i) > 0){ // Arka üst köşeleri indir
        pos.setY(i, pos.getY(i) - height*0.6);
        pos.setZ(i, pos.getZ(i) - d*STUD*0.4);
      }
    }
    body.computeVertexNormals();
    parts.push(body);
    // Ön kısma stud
    for(let i=0; i<w; i++){
      const stud = new THREE.CylinderGeometry(0.24, 0.24, 0.17, 14);
      stud.translate((i - w/2 + 0.5) * STUD, height*0.45, -d*STUD*0.3);
      parts.push(stud);
    }
  }
  else if (type === 'plate') {
    const body = new THREE.BoxGeometry(w*STUD, height, d*STUD);
    body.translate(0, height/2, 0);
    parts.push(body);
    for(let i=0; i<w; i++) for(let j=0; j<d; j++){
      const stud = new THREE.CylinderGeometry(0.24, 0.24, 0.17, 14);
      stud.translate((i-w/2+0.5)*STUD, height+0.085, (j-d/2+0.5)*STUD);
      parts.push(stud);
    }
  }
  else {
    // Standart Tuğla (Altına tüp eklendi ki gerçekçi olsun)
    const body = new THREE.BoxGeometry(w*STUD, height, d*STUD);
    body.translate(0, height/2, 0);
    parts.push(body);
    for(let i=0; i<w; i++){
      for(let j=0; j<d; j++){
        const stud = new THREE.CylinderGeometry(0.24, 0.24, 0.17, 14);
        stud.translate((i-w/2+0.5)*STUD, height+0.085, (j-d/2+0.5)*STUD);
        parts.push(stud);
        // Alt tüp
        const tube = new THREE.CylinderGeometry(0.15, 0.15, height*0.9, 8);
        tube.translate((i-w/2+0.5)*STUD, height/2, (j-d/2+0.5)*STUD);
        parts.push(tube);
      }
    }
  }

  const merged = mergeGeometries(parts);
  parts.forEach(p => p.dispose());
  geoCache.set(k, merged);
  return merged;
}

const getPartById = id => PARTS.find(p => p.id === id);
const partHeight = p => p.type === 'plate' ? PLATE_H : (p.type === 'wheel' ? 1.5 : BRICK_H);

const bricks = new THREE.Group();
scene.add(bricks);

const occupied = new Map();
const history = [];

let mode = 'free';
let activeSet = null;
let stepIndex = 0;
let currentColor = null;

const key = (x,z,y) => x+','+z+','+y;

function canPlace({ gx, gz, w, d, level }){
  if(gx < MIN_C || gz < MIN_C || gx + w > MAX_C || gz + d > MAX_C) return false;
  for(let i=0; i<w; i++) for(let j=0; j<d; j++) if(occupied.has(key(gx+i, gz+j, level))) return false;
  return true;
}

function placePart({ partId, gx, gz, level, color }){
  const part = getPartById(partId);
  if(!part) return null;
  const { w, d } = { w: part.w, d: part.d };
  const h = partHeight(part);

  const mesh = new THREE.Mesh(buildGeometry(w, d, h, part.type), getMaterial(color));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  
  // Tekerleklerin konumunu ayarla
  let yOffset = level * BRICK_H;
  if (part.type === 'wheel') yOffset += 0.6; 

  mesh.position.set(gx + w/2, yOffset, gz + d/2);
  mesh.userData = { partId, w, d, gx, gz, level, color, type: part.type };

  bricks.add(mesh);
  for(let i=0; i<w; i++) for(let j=0; j<d; j++) occupied.set(key(gx+i, gz+j, level), mesh);
  history.push(mesh);
  return mesh;
}

function clearAll(){ [...bricks.children].forEach(m => bricks.remove(m)); occupied.clear(); history.length = 0; }

/* ============================================================
   SÜRÜKLE & BIRAK (DRAG & DROP) SİSTEMİ
   ============================================================ */
let draggedPartData = null;
let draggedMesh = null;
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

function setPointer(e){
  const r = renderer.domElement.getBoundingClientRect();
  pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
  pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
}

function onPointerDown(e) {
  if(e.button !== 0) return;
  setPointer(e);
  
  if (mode === 'guide') {
    const currentStep = activeSet.steps[stepIndex];
    if (!currentStep) return;
    const part = getPartById(currentStep.partId);
    const h = partHeight(part);
    
    // Tepsiden sürüklenen parçayı oluştur
    draggedPartData = { ...currentStep };
    draggedMesh = new THREE.Mesh(buildGeometry(part.w, part.d, h, part.type), getMaterial(currentStep.color));
    draggedMesh.castShadow = true;
    scene.add(draggedMesh);
    
    controls.enabled = false; // Sürüklerken kamerayı kilitle
    updateDraggedPos(e);
  } else {
    // Serbest mod için kamera döndürme serbest
  }
}

function onPointerMove(e) {
  if (!draggedMesh) return;
  setPointer(e);
  updateDraggedPos(e);
}

function updateDraggedPos(e) {
  raycaster.setFromCamera(pointer, camera);
  const objs = bricks.children.concat([groundMesh]);
  const hits = raycaster.intersectObjects(objs, false);
  
  if (hits.length > 0) {
    const hit = hits[0];
    let level = 0, cx = 0, cz = 0;
    
    if(hit.object === groundMesh){
      level = 0;
      cx = Math.floor(hit.point.x);
      cz = Math.floor(hit.point.z);
    } else {
      const b = hit.object.userData;
      level = b.level + 1;
      cx = Math.min(Math.max(Math.floor(hit.point.x), b.gx), b.gx + b.w - 1);
      cz = Math.min(Math.max(Math.floor(hit.point.z), b.gz), b.gz + b.d - 1);
    }
    
    const { w, d } = { w: draggedPartData.w, d: draggedPartData.d };
    const gx = cx - Math.floor((w-1)/2);
    const gz = cz - Math.floor((d-1)/2);
    
    draggedMesh.position.set(gx + w/2, level * BRICK_H + (draggedPartData.type === 'wheel' ? 0.6 : 0), gz + d/2);
    draggedMesh.userData = { ...draggedPartData, gx, gz, level };
    
    // Doğru yere mi yaklaştı kontrolü (Snap toleransı)
    const targetStep = activeSet.steps[stepIndex];
    const isClose = Math.abs(gx - targetStep.gx) <= 1 && Math.abs(gz - targetStep.gz) <= 1 && level === targetStep.level;
    
    if (isClose) {
      draggedMesh.material.color.setHex(0x00ff00); // Doğruysa yeşil yan
      draggedMesh.userData.isSnapped = true;
      // Tam doğru koordinata çek (mıknatıs etkisi)
      draggedMesh.position.set(targetStep.gx + w/2, targetStep.level * BRICK_H + (targetStep.type === 'wheel' ? 0.6 : 0), targetStep.gz + d/2);
      draggedMesh.userData.gx = targetStep.gx;
      draggedMesh.userData.gz = targetStep.gz;
      draggedMesh.userData.level = targetStep.level;
    } else {
      draggedMesh.material = getMaterial(targetStep.color);
      draggedMesh.material.transparent = true;
      draggedMesh.material.opacity = 0.5;
      draggedMesh.userData.isSnapped = false;
    }
  }
}

function onPointerUp(e) {
  if (!draggedMesh) return;
  
  controls.enabled = true;
  
  if (draggedMesh.userData.isSnapped) {
    // Başarılı yerleşim! Gerçek parçayı yerleştir.
    placePart(draggedMesh.userData);
    scene.remove(draggedMesh);
    draggedMesh = null;
    draggedPartData = null;
    advanceStep();
  } else {
    // Yanlış yere bıraktı, parçayı yok et
    scene.remove(draggedMesh);
    draggedMesh = null;
    draggedPartData = null;
  }
}

canvas.addEventListener('pointerdown', onPointerDown);
canvas.addEventListener('pointermove', onPointerMove);
canvas.addEventListener('pointerup', onPointerUp);


/* ============================================================
   KİTAPÇIK MANTIĞI
   ============================================================ */
function advanceStep(){
  stepIndex++;
  if(stepIndex >= activeSet.steps.length){
    document.getElementById('stepInfo').textContent = '🎉 Tamamlandı!';
    document.getElementById('stepPiece').innerHTML = 'Araba başarıyla inşa edildi.';
    document.getElementById('trayItem').style.display = 'none';
  } else {
    updateGuideUI();
  }
}

function updateGuideUI(){
  const total = activeSet.steps.length;
  const s = activeSet.steps[stepIndex];
  document.getElementById('stepInfo').textContent = `Parça ${stepIndex + 1} / ${total}`;
  document.getElementById('progressBar').style.width = (stepIndex / total * 100) + '%';
  
  if (s) {
    const part = getPartById(s.partId);
    const colorName = (COLORS.find(c => c.hex === s.color) || { name:'Özel' }).name;
    
    // Tepsideki görseli güncelle
    const trayItem = document.getElementById('trayItem');
    trayItem.style.display = 'flex';
    trayItem.innerHTML = `
      <div style="font-size:28px; margin-bottom:4px">${part.type==='wheel'?'🛞':(part.type==='slope'?'📐':'🧱')}</div>
      <div style="font-weight:700">${part.label}</div>
      <div style="font-size:11px; color:${s.color}; margin-top:2px">${colorName}</div>
      <div style="font-size:10px; color:#8b9cb3; margin-top:6px">(Sürükle & Bırak)</div>
    `;
  }
}

function enterGuide(){
  mode = 'guide';
  clearAll();
  stepIndex = 0;
  activeSet = SETS[document.getElementById('setSelector').value];
  updateGuideUI();
  document.getElementById('freePanel').hidden = true;
  document.getElementById('guidePanel').hidden = false;
  document.getElementById('hint').innerHTML = 'Tepsideki parçayı <b>fareyle tut ve sahneye sürükle</b>.';
}

function enterFree(){
  mode = 'free';
  clearAll();
  document.getElementById('freePanel').hidden = false;
  document.getElementById('guidePanel').hidden = true;
  document.getElementById('hint').innerHTML = '<b>Sürükle</b> döndür · <b>Tıkla</b> yerleştir';
}

/* ARAYÜZ KURULUMU */
function buildUI(){
  const colorList = document.getElementById('colorList');
  COLORS.forEach((c, i) => {
    const btn = document.createElement('button');
    btn.className = 'swatch' + (i === 0 ? ' active' : '');
    btn.style.background = c.hex;
    btn.onclick = () => { currentColor = c.hex; };
    colorList.appendChild(btn);
  });
  currentColor = COLORS[0].hex;

  const sel = document.getElementById('setSelector');
  Object.values(SETS).forEach(s => {
    const opt = document.createElement('option');
    opt.value = s.id; opt.textContent = s.name; sel.appendChild(opt);
  });
  sel.onchange = () => { if(mode === 'guide') enterGuide(); };

  document.querySelectorAll('.tabs button').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.tabs button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      btn.dataset.mode === 'guide' ? enterGuide() : enterFree();
    };
  });

  document.getElementById('resetGuide').onclick = () => { clearAll(); stepIndex = 0; updateGuideUI(); };
}

addEventListener('resize', () => {
  camera.aspect = innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});

await loadData();
buildUI();
enterFree();
document.getElementById('loader').classList.add('hide');

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ============================================================
   1) VERİ YÜKLEME (JSON dosyalarından)
   ============================================================ */
const SET_IDS = ['mini-ev', 'kule'];   // yeni model eklemek için buraya id ekle

let PARTS = [];
let COLORS = [];
let SETS = {};   // { 'mini-ev': {...}, 'kule': {...} }

async function loadData(){
  try {
    [PARTS, COLORS] = await Promise.all([
      fetch('./data/parts.json').then(r => { if(!r.ok) throw 0; return r.json(); }),
      fetch('./data/colors.json').then(r => { if(!r.ok) throw 0; return r.json(); })
    ]);
    const setResults = await Promise.all(
      SET_IDS.map(id =>
        fetch(`./data/sets/${id}.json`).then(r => r.ok ? r.json() : null)
      )
    );
    SET_IDS.forEach((id, i) => { if(setResults[i]) SETS[id] = setResults[i]; });
  } catch(e){
    document.getElementById('loader').innerHTML =
      '<p style="color:#ff8a80;max-width:420px;text-align:center;line-height:1.6">' +
      '⚠️ Veri dosyaları yüklenemedi.<br>' +
      'Bu sayfa <b>file://</b> üzerinden açıldığı için tarayıcı JSON dosyalarını okuyamıyor.<br><br>' +
      'Çözüm: klasörü bir web sunucusunda aç (ör. <code>python -m http.server</code>)<br>' +
      'ya da GitHub Pages üzerinden çalıştır.</p>';
    throw e;
  }
}

/* ============================================================
   2) SABİTLER
   ============================================================ */
const STUD    = 1;
const BRICK_H = 1.2;
const PLATE_H = 0.4;
const MIN_C   = -16;
const MAX_C   =  16;

/* ============================================================
   3) SAHNE
   ============================================================ */
const canvas   = document.getElementById('c');
const scene    = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e13);
scene.fog        = new THREE.Fog(0x0b0e13, 50, 110);

const camera = new THREE.PerspectiveCamera(45, innerWidth/innerHeight, 0.1, 400);
camera.position.set(17, 16, 21);

const renderer = new THREE.WebGLRenderer({ canvas, antialias:true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type    = THREE.PCFSoftShadowMap;

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance   = 6;
controls.maxDistance   = 60;
controls.maxPolarAngle = Math.PI/2 - 0.03;
controls.target.set(0, 1.5, 0);

scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x2a2f3a, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.position.set(18, 30, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0009;
const sc = sun.shadow.camera;
sc.left=-26; sc.right=26; sc.top=26; sc.bottom=-26; sc.near=1; sc.far=90;
scene.add(sun);
const fill = new THREE.DirectionalLight(0x88aaff, 0.5);
fill.position.set(-18, 12, -14);
scene.add(fill);

const groundMesh = new THREE.Mesh(
  new THREE.BoxGeometry(32, 0.6, 32),
  new THREE.MeshStandardMaterial({ color:0x1d2531, roughness:0.95 })
);
groundMesh.position.y = -0.3;
groundMesh.receiveShadow = true;
scene.add(groundMesh);
const grid = new THREE.GridHelper(32, 32, 0x33445c, 0x223040);
grid.position.y = 0.004;
scene.add(grid);

/* ============================================================
   4) GEOMETRİ
   ============================================================ */
const geoCache = new Map();
const matCache = new Map();

function getMaterial(color){
  if(!matCache.has(color)){
    matCache.set(color, new THREE.MeshStandardMaterial({
      color, roughness:0.38, metalness:0.04
    }));
  }
  return matCache.get(color);
}

function buildGeometry(w, d, height){
  const k = `${w}x${d}x${height}`;
  if(geoCache.has(k)) return geoCache.get(k);
  const parts = [];
  const body = new THREE.BoxGeometry(w*STUD, height, d*STUD);
  body.translate(0, height/2, 0);
  parts.push(body);
  for(let i=0; i<w; i++){
    for(let j=0; j<d; j++){
      const stud = new THREE.CylinderGeometry(0.24, 0.24, 0.17, 14);
      stud.translate((i-w/2+0.5)*STUD, height+0.085, (j-d/2+0.5)*STUD);
      parts.push(stud);
    }
  }
  const merged = mergeGeometries(parts);
  parts.forEach(p => p.dispose());
  geoCache.set(k, merged);
  return merged;
}

const getPartById = id => PARTS.find(p => p.id === id);
const partHeight   = p  => p.type === 'plate' ? PLATE_H : BRICK_H;

/* ============================================================
   5) DURUM
   ============================================================ */
const bricks   = new THREE.Group();
scene.add(bricks);

const occupied = new Map();
const history  = [];

let mode         = 'free';
let currentPart  = null;
let currentColor = null;
let rotated      = false;
let preview      = null;

const key = (x,z,y) => x+','+z+','+y;

function effSize(part){
  return rotated ? { w: part.d, d: part.w } : { w: part.w, d: part.d };
}

function canPlace({ gx, gz, w, d, level }){
  if(gx < MIN_C || gz < MIN_C) return false;
  if(gx + w > MAX_C || gz + d > MAX_C) return false;
  for(let i=0; i<w; i++)
    for(let j=0; j<d; j++)
      if(occupied.has(key(gx+i, gz+j, level))) return false;
  return true;
}

function placePart({ partId, gx, gz, level, color }){
  const part = getPartById(partId);
  if(!part) return null;
  const { w, d } = { w: part.w, d: part.d };
  const h = partHeight(part);

  const mesh = new THREE.Mesh(buildGeometry(w, d, h), getMaterial(color));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.set(gx + w/2, level * BRICK_H, gz + d/2);
  mesh.userData = { partId, w, d, gx, gz, level, color, type: part.type };

  bricks.add(mesh);
  for(let i=0; i<w; i++)
    for(let j=0; j<d; j++)
      occupied.set(key(gx+i, gz+j, level), mesh);

  history.push(mesh);
  return mesh;
}

function removePart(mesh){
  const { w, d, gx, gz, level } = mesh.userData;
  for(let i=0; i<w; i++)
    for(let j=0; j<d; j++)
      occupied.delete(key(gx+i, gz+j, level));
  bricks.remove(mesh);
  const idx = history.indexOf(mesh);
  if(idx > -1) history.splice(idx, 1);
}

function clearAll(){
  [...bricks.children].forEach(m => bricks.remove(m));
  occupied.clear();
  history.length = 0;
}

/* ============================================================
   6) HAYALET
   ============================================================ */
const ghostMat = new THREE.MeshStandardMaterial({
  color:0xffffff, transparent:true, opacity:0.5, depthWrite:false, roughness:0.4
});
const ghost = new THREE.Mesh(buildGeometry(1,1,BRICK_H), ghostMat);
ghost.visible = false;
ghost.renderOrder = 5;
scene.add(ghost);

/* ============================================================
   7) IŞINLAMA
   ============================================================ */
const raycaster = new THREE.Raycaster();
const pointer   = new THREE.Vector2();

function setPointer(e){
  const r = renderer.domElement.getBoundingClientRect();
  pointer.x =  ((e.clientX - r.left) / r.width)  * 2 - 1;
  pointer.y = -((e.clientY - r.top)  / r.height) * 2 + 1;
}

function computeTarget(){
  raycaster.setFromCamera(pointer, camera);
  const objs = bricks.children.concat([groundMesh]);
  const hits = raycaster.intersectObjects(objs, false);
  if(!hits.length) return null;
  const hit = hits[0];
  let level, cx, cz;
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
  const { w, d } = effSize(currentPart);
  const gx = cx - Math.floor((w-1)/2);
  const gz = cz - Math.floor((d-1)/2);
  return { gx, gz, w, d, level };
}

function updateGhostFree(){
  if(mode !== 'free' || !currentPart) return;
  const t = computeTarget();
  if(!t){ ghost.visible=false; preview=null; return; }
  const valid = canPlace(t);
  const h = partHeight(currentPart);
  ghost.visible = true;
  ghost.geometry = buildGeometry(t.w, t.d, h);
  ghost.position.set(t.gx + t.w/2, t.level * BRICK_H, t.gz + t.d/2);
  ghostMat.color.set(valid ? currentColor : '#ff3b30');
  ghostMat.opacity = valid ? 0.5 : 0.3;
  preview = { ...t, valid };
}

/* ============================================================
   8) KİTAPÇIK
   ============================================================ */
let activeSetId = null;
let activeSet   = null;
let stepIndex   = 0;

function stepToPlacement(step){
  const part = getPartById(step.partId);
  return { w: part.w, d: part.d, h: partHeight(part), ...step };
}

function showStepGhost(){
  const s = activeSet && activeSet.steps[stepIndex];
  if(!s){ ghost.visible = false; return; }
  const pl = stepToPlacement(s);
  ghost.geometry = buildGeometry(pl.w, pl.d, pl.h);
  ghost.position.set(pl.gx + pl.w/2, pl.level * BRICK_H, pl.gz + pl.d/2);
  ghostMat.color.set(s.color);
  ghostMat.opacity = 0.55;
  ghost.visible = true;
}

function advanceStep(){
  if(!activeSet) return;
  const s = activeSet.steps[stepIndex];
  if(!s) return;
  const part = getPartById(s.partId);
  if(!part) return;
  if(!canPlace({ gx:s.gx, gz:s.gz, w:part.w, d:part.d, level:s.level })) return;
  placePart(s);
  stepIndex++;
  updateGuideUI();
  if(stepIndex >= activeSet.steps.length){
    ghost.visible = false;
    document.getElementById('stepInfo').textContent = '🎉 Tamamlandı!';
    document.getElementById('stepPiece').textContent = activeSet.name + ' başarıyla inşa edildi.';
  } else {
    showStepGhost();
  }
}

function goBackStep(){
  if(!activeSet || stepIndex <= 0) return;
  stepIndex--;
  const last = history[history.length - 1];
  if(last) removePart(last);
  updateGuideUI();
  showStepGhost();
}

function updateGuideUI(){
  if(!activeSet) return;
  const total = activeSet.steps.length;
  const idx   = Math.min(stepIndex, total - 1);
  const s     = activeSet.steps[idx];
  document.getElementById('stepInfo').textContent =
    `Adım ${Math.min(stepIndex + 1, total)} / ${total}`;
  document.getElementById('progressBar').style.width = (stepIndex / total * 100) + '%';
  if(stepIndex < total && s){
    const part = getPartById(s.partId);
    const colorName = (COLORS.find(c => c.hex === s.color) || { name:'Özel' }).name;
    document.getElementById('stepPiece').innerHTML =
      `<b>${part ? part.label : '?'}</b> (${s.partId}) · <span style="color:${s.color}">■</span> ${colorName}<br>
       Kat ${s.level + 1} · hücre (${s.gx}, ${s.gz})`;
  }
}

function enterGuide(){
  mode = 'guide';
  clearAll();
  stepIndex = 0;
  activeSetId = document.getElementById('setSelector').value;
  activeSet = SETS[activeSetId];
  updateGuideUI();
  showStepGhost();
  document.getElementById('freePanel').hidden = true;
  document.getElementById('guidePanel').hidden = false;
  document.getElementById('hint').innerHTML =
    '<b>Hayalet parçaya tıkla</b> → yerine oturur · <b>▶</b> ile ilerle';
}

function enterFree(){
  mode = 'free';
  clearAll();
  ghost.visible = false;
  document.getElementById('freePanel').hidden = false;
  document.getElementById('guidePanel').hidden = true;
  document.getElementById('hint').innerHTML =
    '<b>Sürükle</b> döndür · <b>Tıkla</b> yerleştir · <kbd>R</kbd> çevir · <kbd>Shift</kbd>+Tık sil';
}

/* ============================================================
   9) FARE
   ============================================================ */
let downX=0, downY=0, downT=0, moved=false;

canvas.addEventListener('pointerdown', e => {
  downX=e.clientX; downY=e.clientY; downT=performance.now(); moved=false;
  setPointer(e);
});
canvas.addEventListener('pointermove', e => {
  setPointer(e);
  if(Math.hypot(e.clientX-downX, e.clientY-downY) > 6) moved = true;
  if(mode === 'free') updateGhostFree();
});
canvas.addEventListener('pointerup', e => {
  if(e.button !== 0) return;
  if(moved || performance.now() - downT > 450) return;
  setPointer(e);
  if(e.shiftKey){
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(bricks.children, false)[0];
    if(hit) removePart(hit.object);
    updateGhostFree();
    return;
  }
  if(mode === 'free'){
    if(preview && preview.valid){
      placePart({
        partId: currentPart.id,
        gx: preview.gx, gz: preview.gz,
        level: preview.level, color: currentColor
      });
      updateGhostFree();
    }
    return;
  }
  if(mode === 'guide' && ghost.visible){
    raycaster.setFromCamera(pointer, camera);
    if(raycaster.intersectObject(ghost, false).length) advanceStep();
  }
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {
  if(e.key === 'r' || e.key === 'R'){ rotated = !rotated; updateGhostFree(); }
});

/* ============================================================
   10) ARAYÜZ
   ============================================================ */
const toastEl = document.getElementById('toast');
let toastTimer;
function toast(msg, err){
  toastEl.textContent = msg;
  toastEl.classList.toggle('err', !!err);
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
}

function buildUI(){
  // parçalar
  const pieceList = document.getElementById('pieceList');
  pieceList.innerHTML = '';
  PARTS.forEach((p, i) => {
    const btn = document.createElement('button');
    btn.className = 'piece' + (i === 0 ? ' active' : '');
    btn.innerHTML = `<span style="font-size:14px">${p.type==='plate'?'▬':'▮'}</span><em>${p.label}</em>`;
    btn.title = `LEGO #${p.id}`;
    btn.onclick = () => {
      currentPart = p; rotated = false;
      [...pieceList.children].forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      updateGhostFree();
    };
    pieceList.appendChild(btn);
  });
  currentPart = PARTS[0];

  // renkler
  const colorList = document.getElementById('colorList');
  colorList.innerHTML = '';
  COLORS.forEach((c, i) => {
    const btn = document.createElement('button');
    btn.className = 'swatch' + (i === 0 ? ' active' : '');
    btn.style.background = c.hex;
    btn.title = c.name;
    btn.onclick = () => {
      currentColor = c.hex;
      [...colorList.children].forEach(s => s.classList.remove('active'));
      btn.classList.add('active');
      updateGhostFree();
    };
    colorList.appendChild(btn);
  });
  currentColor = COLORS[0].hex;

  // set seçici
  const sel = document.getElementById('setSelector');
  Object.values(SETS).forEach(s => {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = s.name;
    sel.appendChild(opt);
  });
  sel.onchange = () => { if(mode === 'guide') enterGuide(); };

  // sekmeler
  document.querySelectorAll('.tabs button').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.tabs button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      btn.dataset.mode === 'guide' ? enterGuide() : enterFree();
    };
  });

  // aksiyonlar
  document.getElementById('undoBtn').onclick = () => {
    const last = history[history.length - 1];
    if(last){
      removePart(last);
      if(mode === 'guide' && stepIndex > 0){ stepIndex--; updateGuideUI(); showStepGhost(); }
      updateGhostFree();
    }
  };
  document.getElementById('clearBtn').onclick = () => {
    clearAll();
    if(mode === 'guide'){ stepIndex = 0; updateGuideUI(); showStepGhost(); }
    updateGhostFree();
  };
  document.getElementById('resetGuide').onclick = () => {
    clearAll(); stepIndex = 0; updateGuideUI(); showStepGhost();
  };
  document.getElementById('prevStep').onclick = goBackStep;
  document.getElementById('nextStep').onclick = advanceStep;
}

/* ============================================================
   11) KAYDET / YÜKLE
   ============================================================ */
function serializeModel(){
  return {
    version: 4,
    parts: history.map(m => ({
      partId: m.userData.partId, color: m.userData.color,
      gx: m.userData.gx, gz: m.userData.gz, level: m.userData.level
    }))
  };
}
function saveModel(){
  try{
    localStorage.setItem('bricklab.model', JSON.stringify(serializeModel()));
    toast('✅ Model kaydedildi');
  }catch(e){ toast('❌ Kaydedilemedi', true); }
}
function loadModel(json){
  clearAll();
  if(json && Array.isArray(json.parts)){
    json.parts.forEach(p => placePart({
      partId: p.partId, gx: p.gx, gz: p.gz, level: p.level, color: p.color
    }));
  }
  updateGhostFree();
}

function bindStorage(){
  document.getElementById('saveBtn').onclick = saveModel;
  document.getElementById('loadBtn').onclick = () => {
    try{
      const raw = localStorage.getItem('bricklab.model');
      if(!raw) return toast('ℹ️ Kayıtlı model yok', true);
      loadModel(JSON.parse(raw));
      toast('📂 Model yüklendi');
    }catch(e){ toast('❌ Yüklenemedi', true); }
  };
  document.getElementById('exportBtn').onclick = () => {
    const data = JSON.stringify(serializeModel(), null, 2);
    const blob = new Blob([data], { type:'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'bricklab-model.json';
    a.click();
    URL.revokeObjectURL(a.href);
    toast('⬇ JSON indirildi');
  };
}

/* ============================================================
   12) BAŞLAT
   ============================================================ */
addEventListener('resize', () => {
  camera.aspect = innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

renderer.setAnimationLoop(() => {
  controls.update();
  if(ghost.visible) ghostMat.opacity = 0.42 + Math.sin(performance.now() * 0.004) * 0.12;
  renderer.render(scene, camera);
});

await loadData();
buildUI();
bindStorage();
enterFree();

document.getElementById('loader').classList.add('hide');
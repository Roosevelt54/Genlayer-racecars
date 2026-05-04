import './style.css';
import * as THREE from 'three';
import { io } from 'socket.io-client';

// ==========================================
// 1. ASSETS & TEXTURE GENERATION
// ==========================================
function createLogoTexture(bgColor, fgColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bgColor; ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = fgColor; ctx.beginPath();
  ctx.moveTo(115, 30); ctx.lineTo(20, 220); ctx.lineTo(115, 180); ctx.lineTo(115, 130); ctx.lineTo(70, 165); ctx.closePath();
  ctx.moveTo(140, 30); ctx.lineTo(235, 220); ctx.lineTo(140, 180); ctx.lineTo(140, 130); ctx.lineTo(185, 165); ctx.closePath();
  ctx.fill();
  return new THREE.CanvasTexture(canvas);
}

const glLogoSvg = `
<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
  <polygon points="45,5 5,95 45,75 45,55 25,70" fill="currentColor" />
  <polygon points="55,5 95,95 55,75 55,55 75,70" fill="currentColor" />
</svg>
`;
document.getElementById('logo-holder').innerHTML = glLogoSvg;

// Track Texture
function createAsphaltTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#333'; ctx.fillRect(0,0,512,512);
  for(let i=0; i<10000; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? '#2a2a2a' : '#3a3a3a';
    ctx.fillRect(Math.random()*512, Math.random()*512, 2, 2);
  }
  ctx.fillStyle = '#FFF'; ctx.fillRect(250, 0, 12, 256); // dashed line
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 100);
  return tex;
}

// Grass Texture
function createGrassTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4CAF50'; ctx.fillRect(0,0,256,256);
  for(let i=0; i<5000; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? '#45a049' : '#388E3C';
    ctx.fillRect(Math.random()*256, Math.random()*256, 4, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(20, 200);
  return tex;
}

// ==========================================
// 2. THREE.JS SCENE SETUP
// ==========================================
const container = document.getElementById('game-container');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87CEEB); // Day sky
scene.fog = new THREE.Fog(0x87CEEB, 100, 800);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 2000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

// Lighting
const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
hemiLight.position.set(0, 200, 0);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
dirLight.position.set(100, 200, 50);
dirLight.castShadow = true;
dirLight.shadow.camera.top = 200; dirLight.shadow.camera.bottom = -200;
dirLight.shadow.camera.left = -200; dirLight.shadow.camera.right = 200;
dirLight.shadow.mapSize.width = 2048; dirLight.shadow.mapSize.height = 2048;
scene.add(dirLight);

// Environment
const trackWidth = 80;

// Asphalt
const asphaltMat = new THREE.MeshStandardMaterial({ map: createAsphaltTexture(), roughness: 0.9 });
const trackGeo = new THREE.PlaneGeometry(trackWidth, 10000);
const track = new THREE.Mesh(trackGeo, asphaltMat);
track.rotation.x = -Math.PI / 2;
track.position.z = -5000;
track.receiveShadow = true;
scene.add(track);

// Grass
const grassMat = new THREE.MeshStandardMaterial({ map: createGrassTexture(), roughness: 1.0 });
const grassGeo = new THREE.PlaneGeometry(1000, 10000);
const grass = new THREE.Mesh(grassGeo, grassMat);
grass.rotation.x = -Math.PI / 2;
grass.position.z = -5000;
grass.position.y = -0.5;
grass.receiveShadow = true;
scene.add(grass);

// Guardrails, Banners & Fences
const bannerTex = createLogoTexture('#FFFFFF', '#FF7B00');

// Create continuous fences
const fenceGeo = new THREE.BoxGeometry(1, 4, 6000);
const fenceMat = new THREE.MeshStandardMaterial({ color: 0xDDDDDD, roughness: 0.5 });
const fenceLeft = new THREE.Mesh(fenceGeo, fenceMat);
fenceLeft.position.set(-43, 2, -3000);
fenceLeft.castShadow = true; fenceLeft.receiveShadow = true;
scene.add(fenceLeft);

const fenceRight = new THREE.Mesh(fenceGeo, fenceMat);
fenceRight.position.set(43, 2, -3000);
fenceRight.castShadow = true; fenceRight.receiveShadow = true;
scene.add(fenceRight);

for (let z = 0; z > -6000; z -= 100) {
  // Poles
  ['left', 'right'].forEach(side => {
    const isLeft = side === 'left';
    const x = isLeft ? -43 : 43;
    const postGeo = new THREE.CylinderGeometry(0.8, 0.8, 15);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x888888 });
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(x, 7.5, z);
    post.castShadow = true;
    scene.add(post);

    if (z % 300 === 0) {
      // Banner
      const bGeo = new THREE.PlaneGeometry(15, 10);
      const bMat = new THREE.MeshStandardMaterial({ map: bannerTex, side: THREE.DoubleSide });
      const banner = new THREE.Mesh(bGeo, bMat);
      banner.position.set(isLeft ? -42 : 42, 12, z);
      banner.rotation.y = isLeft ? Math.PI/2 : -Math.PI/2;
      banner.castShadow = true;
      scene.add(banner);
    }
  });
}

// Grandstands & Humanlike Fans
const fans = [];
for (let z = -200; z > -1500; z -= 300) {
  ['left', 'right'].forEach(side => {
    const isLeft = side === 'left';
    const xBase = isLeft ? -60 : 60;
    
    // Stand
    const standGeo = new THREE.BoxGeometry(20, 5, 60);
    const standMat = new THREE.MeshStandardMaterial({ color: 0x999999 });
    const stand = new THREE.Mesh(standGeo, standMat);
    stand.position.set(xBase, 2.5, z);
    stand.castShadow = true; stand.receiveShadow = true;
    scene.add(stand);

    // Humanlike Fans
    const shirtColors = [0xFF0000, 0x00FF00, 0x0000FF, 0xFFFF00, 0xFF00FF, 0xFF8C00, 0x00CED1];
    for(let f=0; f<35; f++) {
      const fanGroup = new THREE.Group();
      
      // Body
      const bodyGeo = new THREE.CylinderGeometry(0.8, 0.8, 2.5, 8);
      const bodyMat = new THREE.MeshStandardMaterial({ color: shirtColors[Math.floor(Math.random()*shirtColors.length)] });
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 1.25;
      body.castShadow = true;
      fanGroup.add(body);
      
      // Head
      const headGeo = new THREE.SphereGeometry(0.7, 8, 8);
      const headMat = new THREE.MeshStandardMaterial({ color: 0xFFDCB1 }); // skin tone
      const head = new THREE.Mesh(headGeo, headMat);
      head.position.y = 3.0;
      head.castShadow = true;
      fanGroup.add(head);

      fanGroup.position.set(xBase + (Math.random()*15 - 7.5), 5, z + (Math.random()*50 - 25));
      scene.add(fanGroup);
      fans.push({ mesh: fanGroup, baseZ: fanGroup.position.z, baseY: 5, speed: Math.random()*0.3 + 0.15, offset: Math.random()*Math.PI*2 });
    }
  });
}

// Finish Line
const finishGeo = new THREE.BoxGeometry(trackWidth, 1, 10);
const finishMat = new THREE.MeshStandardMaterial({ color: 0xFFFFFF });
const finishLine = new THREE.Mesh(finishGeo, finishMat);
finishLine.position.set(0, 0, -5000);
finishLine.receiveShadow = true;
scene.add(finishLine);

// ==========================================
// 3. MULTIPLAYER & GAME LOGIC
// ==========================================
let socket;
let myId = null;
let currentGameState = 'WAITING';
const cars = {}; 
const obstacleMeshes = [];
let selectedColor = '#FF2E93';

const sceneLogin = document.getElementById('scene-login');
const sceneHud = document.getElementById('scene-hud');
const sceneLeaderboard = document.getElementById('scene-leaderboard');
const speedVal = document.getElementById('speed-val');
const distVal = document.getElementById('dist-val');
const lbContent = document.getElementById('lb-content');
const countdownTimer = document.createElement('div');
countdownTimer.className = 'countdown-timer';
sceneHud.appendChild(countdownTimer);

document.querySelectorAll('.color-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.color-btn').forEach(b => b.classList.remove('selected'));
    e.target.classList.add('selected');
    selectedColor = e.target.getAttribute('data-color');
  });
});

function createCarMesh(colorHex) {
  const group = new THREE.Group();
  const tex = createLogoTexture(colorHex, '#FFFFFF');
  
  // Buggy Body
  const bodyGeo = new THREE.BoxGeometry(4, 1.5, 7);
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 1.5;
  body.castShadow = true; body.receiveShadow = true;
  group.add(body);

  // Roof / Decal
  const roofGeo = new THREE.BoxGeometry(3, 1, 4);
  const materials = [
    new THREE.MeshStandardMaterial({ color: 0x222222 }),
    new THREE.MeshStandardMaterial({ color: 0x222222 }),
    new THREE.MeshStandardMaterial({ map: tex }), // top
    new THREE.MeshStandardMaterial({ color: 0x222222 }),
    new THREE.MeshStandardMaterial({ color: 0x222222 }),
    new THREE.MeshStandardMaterial({ color: 0x222222 })
  ];
  const roof = new THREE.Mesh(roofGeo, materials);
  roof.position.set(0, 2.5, -0.5);
  roof.castShadow = true;
  group.add(roof);

  // Wheels (Big, buggy style)
  const wheelGeo = new THREE.CylinderGeometry(1.2, 1.2, 1, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
  
  const positions = [ [-2.5, 1.2, 2.5], [2.5, 1.2, 2.5], [-2.5, 1.2, -2.5], [2.5, 1.2, -2.5] ];
  positions.forEach(pos => {
    const wheel = new THREE.Mesh(wheelGeo, wheelMat);
    wheel.position.set(...pos);
    wheel.castShadow = true;
    group.add(wheel);
  });

  return group;
}

function renderObstacles(obsList) {
  obstacleMeshes.forEach(m => scene.remove(m));
  obstacleMeshes.length = 0;
  
  obsList.forEach(obs => {
    let mesh;
    if (obs.type === 'crate') {
      const geo = new THREE.BoxGeometry(obs.radius*2, obs.radius*2, obs.radius*2);
      const mat = new THREE.MeshStandardMaterial({ color: 0x8B4513, roughness: 1 });
      mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(obs.x, obs.radius, obs.z);
      mesh.castShadow = true;
    } else { // oil
      const geo = new THREE.CircleGeometry(obs.radius, 32);
      const mat = new THREE.MeshBasicMaterial({ color: 0x111111 });
      mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(obs.x, 0.1, obs.z);
    }
    mesh.userData.id = obs.id;
    scene.add(mesh);
    obstacleMeshes.push(mesh);
  });
}

document.getElementById('btn-join').addEventListener('click', () => {
  const btn = document.getElementById('btn-join');
  btn.innerText = "Connecting...";
  const username = document.getElementById('username').value.trim() || 'Racer';
  socket = io('https://genlayer-racecars.onrender.com');
  
  socket.on('connect', () => {
    btn.innerText = "Join Race Channel";
    sceneLogin.classList.remove('active');
    sceneHud.classList.add('active');
    socket.emit('join_game', { username, color: selectedColor });
  });

  socket.on('connect_error', (err) => {
    btn.innerText = "Join Race Channel";
    alert("Connection to server failed. Is the Render backend deployed and running?");
  });

  socket.on('error_msg', (msg) => alert(msg));

  socket.on('init_state', (data) => {
    myId = data.id;
    renderObstacles(data.obstacles);
  });

  socket.on('game_state', (data) => {
    updateGame(data);
  });
});

let cameraTarget = new THREE.Vector3();

function updateGame(data) {
  currentGameState = data.gameState;
  
  if (data.gameState === 'STARTING') {
    countdownTimer.innerText = Math.ceil(data.timeToStart / 1000);
  } else {
    countdownTimer.innerText = '';
  }
  
  if (data.destroyed) {
    data.destroyed.forEach(id => {
      const mesh = obstacleMeshes.find(m => m.userData.id === id);
      if (mesh && mesh.visible) {
        mesh.visible = false;
        // visual pop effect could go here
      }
    });
  }

  if (data.leaderboard && data.leaderboard.length > 0 && data.gameState === 'FINISHED') {
    sceneHud.classList.remove('active');
    sceneLeaderboard.classList.add('active');
    lbContent.innerHTML = data.leaderboard.map((entry, idx) => `
      <div class="lb-row">
        <span><span class="rank-${idx+1}">#${idx+1}</span> ${entry.isBot ? '<span class="bot-badge">BOT</span>' : ''}</span>
        <span style="color:${entry.color}">${entry.username}</span>
        <span>${(entry.time/1000).toFixed(2)}s</span>
      </div>
    `).join('');
  }

  for (let id in data.players) {
    const p = data.players[id];
    if (!cars[id]) {
      const mesh = createCarMesh(p.color);
      mesh.userData = { targetX: p.x, targetZ: p.z, targetRot: p.rotation, speed: p.speed, turnVel: p.turnVelocity };
      scene.add(mesh);
      cars[id] = mesh;
    }
    
    const car = cars[id];
    // Store target data for smooth interpolation in the animate loop
    car.userData.targetX = p.x;
    car.userData.targetZ = p.z;
    car.userData.targetRot = p.rotation;
    car.userData.speed = p.speed;
    car.userData.turnVel = p.turnVelocity;

    if (id === myId) {
      speedVal.innerText = Math.abs(Math.floor(p.speed));
      distVal.innerText = Math.max(0, Math.floor(p.z - (-5000)));
    }
  }
  
  for (let id in cars) {
    if (!data.players[id]) { scene.remove(cars[id]); delete cars[id]; }
  }
}

// Inputs
const keys = { accelerate: false, brake: false, left: false, right: false };
window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp' || e.key === 'w') keys.accelerate = true;
  if (e.key === 'ArrowDown' || e.key === 's') keys.brake = true;
  if (e.key === 'ArrowLeft' || e.key === 'a') keys.left = true;
  if (e.key === 'ArrowRight' || e.key === 'd') keys.right = true;
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowUp' || e.key === 'w') keys.accelerate = false;
  if (e.key === 'ArrowDown' || e.key === 's') keys.brake = false;
  if (e.key === 'ArrowLeft' || e.key === 'a') keys.left = false;
  if (e.key === 'ArrowRight' || e.key === 'd') keys.right = false;
});

const bindTouch = (id, prop) => {
  const btn = document.getElementById(id);
  if(!btn) return;
  btn.addEventListener('touchstart', (e) => { e.preventDefault(); keys[prop] = true; });
  btn.addEventListener('touchend', (e) => { e.preventDefault(); keys[prop] = false; });
  btn.addEventListener('mousedown', (e) => { e.preventDefault(); keys[prop] = true; });
  btn.addEventListener('mouseup', (e) => { e.preventDefault(); keys[prop] = false; });
  btn.addEventListener('mouseleave', (e) => { e.preventDefault(); keys[prop] = false; });
};
bindTouch('btn-accel', 'accelerate'); bindTouch('btn-brake', 'brake');
bindTouch('btn-left', 'left'); bindTouch('btn-right', 'right');

// Game Loop
setInterval(() => {
  if (socket && myId && currentGameState === 'RACING') socket.emit('player_input', keys);
}, 1000 / 30);

function animate() {
  requestAnimationFrame(animate);
  const time = Date.now() * 0.005;
  fans.forEach(fan => { fan.mesh.position.y = fan.baseY + Math.abs(Math.sin(time * fan.speed + fan.offset)) * 2; });

  // Interpolate Cars smoothly between server ticks
  for (let id in cars) {
    const car = cars[id];
    const data = car.userData;
    
    if (data.targetX !== undefined) {
      // Smooth Lerp for position
      car.position.x += (data.targetX - car.position.x) * 0.3;
      car.position.z += (data.targetZ - car.position.z) * 0.3;
      
      // Smooth Lerp for rotation (Y is steering, Z is roll tilt)
      car.rotation.y += (data.targetRot - car.rotation.y) * 0.3;
      car.rotation.z += ((-data.turnVel * 5) - car.rotation.z) * 0.3;

      // Spin wheels based on speed
      car.children.forEach(c => {
        if(c.geometry.type === 'CylinderGeometry') c.rotation.x += data.speed * 0.05;
      });

      // Local player camera updates
      if (id === myId) {
        // Dynamic FOV for Sense of Speed (smooth out micro-jitters)
        const targetFOV = 60 + (Math.abs(data.speed) * 0.15);
        if (Math.abs(targetFOV - camera.fov) > 0.2) {
          camera.fov += (targetFOV - camera.fov) * 0.05;
          camera.updateProjectionMatrix();
        }

        // Dynamic Camera Tracking (Decoupled from car's tilt/roll to prevent shaking)
        const yaw = car.rotation.y;
        const cameraOffset = new THREE.Vector3(
          car.position.x + Math.sin(yaw) * 20,
          car.position.y + 8,
          car.position.z + Math.cos(yaw) * 20
        );
        
        camera.position.x += (cameraOffset.x - camera.position.x) * 0.15;
        camera.position.y += (cameraOffset.y - camera.position.y) * 0.15;
        camera.position.z = cameraOffset.z; // strict lock to interpolated Z
        
        const targetPos = new THREE.Vector3(
          car.position.x - Math.sin(yaw) * 10,
          car.position.y + 3,
          car.position.z - Math.cos(yaw) * 10
        );
        
        cameraTarget.x += (targetPos.x - cameraTarget.x) * 0.15;
        cameraTarget.y += (targetPos.y - cameraTarget.y) * 0.15;
        cameraTarget.z = targetPos.z;
        camera.lookAt(cameraTarget);
        
        // Stabilize shadows
        dirLight.position.set(car.position.x + 100, 200, car.position.z + 50);
        dirLight.target.position.copy(car.position);
        dirLight.target.updateMatrixWorld();
      }
    }
  }

  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

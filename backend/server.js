const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

// --- GENLAYER SDK SETUP ---
const { createClient } = require('genlayer-js');
const { simulator } = require('genlayer-js/chains'); // use studionet for production

// The backend acts as the secure relayer that writes to the Intelligent Contract
const GL_PRIVATE_KEY = process.env.GL_PRIVATE_KEY || "0x0000000000000000000000000000000000000000000000000000000000000001"; // Demo key
const GL_CONTRACT_ADDRESS = process.env.GL_CONTRACT_ADDRESS || "0x107F4e015A16b8554d25f50FcbA2E0c2C928E62c";

const glClient = createClient({
  chain: simulator, 
  account: GL_PRIVATE_KEY
});

async function submitGenLayerResult(username, time_ms) {
  try {
    console.log(`[GenLayer SDK] Submitting result for ${username}: ${time_ms}ms to ${GL_CONTRACT_ADDRESS}...`);
    const txHash = await glClient.writeContract({
      address: GL_CONTRACT_ADDRESS,
      functionName: 'submit_result',
      args: [username, Math.floor(time_ms)]
    });
    console.log(`[GenLayer SDK] Result submitted successfully! TX Hash: ${txHash}`);
  } catch (err) {
    console.error(`[GenLayer SDK] Failed to submit result for ${username}:`, err.message);
  }
}

// --- GAME CONFIG ---
const FINISH_LINE_Z = -5000;
const TRACK_WIDTH = 80;
const MAX_PLAYERS = 10;
const LOBBY_TIME_MS = 10000; // 10 seconds to wait for others

// --- STATE ---
let players = {};
let bots = {};
let obstacles = [];
let leaderboard = [];
let gameState = 'WAITING'; // WAITING, STARTING, RACING, FINISHED
let raceStartTime = null;
let startingTimer = 0;
let destroyedObstacles = new Set();

// Generate Track Obstacles
function generateTrack() {
  obstacles = [];
  for (let z = -100; z > FINISH_LINE_Z + 100; z -= 40) { // spawn every 40 units
    if (Math.random() < 0.8) {
      const type = Math.random() > 0.25 ? 'crate' : 'oil'; // 75% crates
      obstacles.push({
        id: 'obs_' + Math.abs(z) + '_' + Math.floor(Math.random()*100),
        type: type,
        x: (Math.random() - 0.5) * (TRACK_WIDTH - 15),
        z: z + (Math.random() * 20 - 10),
        radius: type === 'crate' ? 3.0 : 4.0
      });
    }
  }
}

// Generate Bots
function fillWithBots() {
  const currentCount = Object.keys(players).length;
  const botColors = ['#FFD700', '#00FF00', '#FF00FF', '#00F0FF', '#FF4500', '#8A2BE2', '#00FA9A', '#FF1493', '#1E90FF'];
  
  for (let i = currentCount; i < MAX_PLAYERS; i++) {
    const id = 'bot_' + i;
    bots[id] = {
      id: id,
      isBot: true,
      username: `Bot_${Math.floor(Math.random() * 1000)}`,
      color: botColors[i % botColors.length],
      x: (Math.random() - 0.5) * (TRACK_WIDTH - 20),
      y: 0,
      z: -10 * Math.floor(i/2),
      rotation: 0,
      speed: 0,
      turnVelocity: 0,
      finished: false,
      finishTime: null,
      oilTimer: 0
    };
  }
}

function resetGame() {
  players = {};
  bots = {};
  leaderboard = [];
  gameState = 'WAITING';
  raceStartTime = null;
  startingTimer = 0;
  destroyedObstacles.clear();
  generateTrack();
}

generateTrack();

io.on('connection', (socket) => {
  console.log(`Player connected: ${socket.id}`);

  socket.on('join_game', (data) => {
    if (gameState === 'RACING' || gameState === 'FINISHED') {
      socket.emit('error_msg', 'Race already in progress!');
      return;
    }

    players[socket.id] = {
      id: socket.id,
      isBot: false,
      username: data.username || `Racer_${Math.floor(Math.random() * 1000)}`,
      color: data.color || '#FF2E93',
      x: (Math.random() - 0.5) * (TRACK_WIDTH - 20),
      y: 0,
      z: -10 * Math.floor(Object.keys(players).length / 2),
      rotation: 0,
      speed: 0,
      turnVelocity: 0,
      finished: false,
      finishTime: null,
      oilTimer: 0
    };
    
    socket.emit('init_state', { id: socket.id, obstacles });
    
    if (gameState === 'WAITING' && Object.keys(players).length === 1) {
      gameState = 'STARTING';
      startingTimer = Date.now() + LOBBY_TIME_MS;
    }
  });

  socket.on('player_input', (input) => {
    const player = players[socket.id];
    if (!player || player.finished || gameState !== 'RACING') return;
    player.input = input; // { accelerate, brake, left, right }
  });

  socket.on('disconnect', () => {
    console.log(`Player disconnected: ${socket.id}`);
    delete players[socket.id];
    if (Object.keys(players).length === 0) {
      resetGame();
    }
  });
});

// Physics config
const MAX_SPEED = 180;
const ACCEL = 1.5;
const BRAKE = 3.0;
const DRAG = 0.985;
const TURN_SPEED = 0.025; // Reduced steering sensitivity

function checkCollisions(p) {
  if (p.finished) return;
  
  // Track boundaries
  if (p.x < -TRACK_WIDTH/2) { p.x = -TRACK_WIDTH/2; p.speed *= 0.8; }
  if (p.x > TRACK_WIDTH/2) { p.x = TRACK_WIDTH/2; p.speed *= 0.8; }

  // Obstacles
  for (let obs of obstacles) {
    if (obs.destroyed) continue;

    const dx = p.x - obs.x;
    const dz = p.z - obs.z;
    const dist = Math.sqrt(dx*dx + dz*dz);
    
    if (dist < obs.radius + 1.5) { // 1.5 approx car radius
      if (obs.type === 'crate') {
        // Solid Unbreakable Obstacle
        p.speed = -10; // Bounce backwards
        
        // Push the car out to prevent clipping/getting permanently stuck
        if (dist > 0) {
          const pushDist = (obs.radius + 1.6) - dist;
          p.x += (dx / dist) * pushDist;
          p.z += (dz / dist) * pushDist;
        }
      } else if (obs.type === 'oil') {
        if (p.oilTimer <= 0) p.oilTimer = 60; // 60 frames of slipping
      }
    }
  }
}

// Game Loop: 30 FPS
setInterval(() => {
  if (gameState === 'STARTING') {
    const timeLeft = startingTimer - Date.now();
    if (timeLeft <= 0) {
      fillWithBots();
      gameState = 'RACING';
      raceStartTime = Date.now();
    }
  }

  const allRacers = { ...players, ...bots };
  let activeCount = 0;

  for (let id in allRacers) {
    const p = allRacers[id];
    
    if (gameState === 'RACING' && !p.finished) {
      activeCount++;
      let input = p.input || { accelerate: false, brake: false, left: false, right: false };
      
      // Smart, Smooth Bot AI
      if (p.isBot) {
        input.accelerate = true;
        input.brake = false;
        input.left = false;
        input.right = false;
        
        let targetX = p.x; // Default to driving straight
        let hazard = null;
        let closestDist = Infinity;

        // Find the closest imminent threat in our direct path
        for (let obs of obstacles) {
          if (obs.z < p.z && obs.z > p.z - 100) { // Look ahead 100 units
            if (Math.abs(obs.x - p.x) < obs.radius + 4) { // Is it blocking our car?
               let dist = p.z - obs.z;
               if (dist < closestDist) {
                 closestDist = dist;
                 hazard = obs;
               }
            }
          }
        }
        
        if (hazard) {
          // Dodge just enough to clear the hazard smoothly
          let dodgeRight = hazard.x + hazard.radius + 6;
          let dodgeLeft = hazard.x - hazard.radius - 6;
          
          let maxRight = TRACK_WIDTH/2 - 6;
          let maxLeft = -TRACK_WIDTH/2 + 6;
          
          // Decide best direction based on current position and wall limits
          if (p.x >= hazard.x) { // We are already slightly to the right
             if (dodgeRight <= maxRight) targetX = dodgeRight;
             else targetX = dodgeLeft; // Wall blocks right, go left
          } else { // We are slightly to the left
             if (dodgeLeft >= maxLeft) targetX = dodgeLeft;
             else targetX = dodgeRight; // Wall blocks left, go right
          }
        } else {
          // No immediate hazard, drift towards the center smoothly to stay safe
          if (p.x > 15) targetX = p.x - 2;
          else if (p.x < -15) targetX = p.x + 2;
        }

        // Execute smooth steering towards targetX
        if (p.x < targetX - 1.5) input.right = true;
        else if (p.x > targetX + 1.5) input.left = true;
        
        // Recover quickly from crashes, but don't cheat at top speed
        if (p.speed < 50) p.speed += ACCEL; 
      }

      // Process input
      if (input.accelerate) p.speed += ACCEL;
      if (input.brake) p.speed -= BRAKE;
      
      // Oil Trap effect
      if (p.oilTimer > 0) {
        p.oilTimer--;
        p.turnVelocity += (Math.random() - 0.5) * 0.2; // intense slip
        p.speed *= 0.98;
      } else {
        // Normal steering
        if (Math.abs(p.speed) > 5) {
          if (input.left) p.turnVelocity += TURN_SPEED;
          if (input.right) p.turnVelocity -= TURN_SPEED;
        }
      }

      // Apply drag and dampening
      p.speed *= DRAG;
      p.turnVelocity *= 0.8; // steering dampening

      // Clamp speed
      if (p.speed > MAX_SPEED) p.speed = MAX_SPEED;
      if (p.speed < -MAX_SPEED/3) p.speed = -MAX_SPEED/3;

      // Apply turning
      p.rotation += p.turnVelocity;

      // Update Position
      p.x -= Math.sin(p.rotation) * (p.speed / 30);
      p.z -= Math.cos(p.rotation) * (p.speed / 30);

      checkCollisions(p);

      // Check Finish Line
      if (p.z <= FINISH_LINE_Z) {
        p.finished = true;
        p.finishTime = Date.now() - raceStartTime;
        leaderboard.push({
          username: p.username,
          color: p.color,
          time: p.finishTime,
          isBot: p.isBot
        });
        leaderboard.sort((a, b) => a.time - b.time);
        
        if (!p.isBot) {
          submitGenLayerResult(p.username, p.finishTime);
        }
      }
    }
  }

  // Car-to-Car Collisions
  if (gameState === 'RACING') {
    const activeRacers = Object.values(allRacers).filter(p => !p.finished);
    for (let i = 0; i < activeRacers.length; i++) {
      for (let j = i + 1; j < activeRacers.length; j++) {
        const p1 = activeRacers[i];
        const p2 = activeRacers[j];
        
        const dx = p1.x - p2.x;
        const dz = p1.z - p2.z;
        const dist = Math.sqrt(dx*dx + dz*dz) || 0.01;
        const collisionRadius = 4.0; // Cars are ~4 units wide
        
        if (dist < collisionRadius) {
          // 1. Physically push cars apart to prevent merging
          const overlap = collisionRadius - dist;
          const pushX = (dx / dist) * overlap * 0.5;
          const pushZ = (dz / dist) * overlap * 0.5;
          p1.x += pushX;
          p1.z += pushZ;
          p2.x -= pushX;
          p2.z -= pushZ;
          
          // 2. Disturb their momentum (inelastic crash)
          const avgSpeed = (p1.speed + p2.speed) / 2;
          p1.speed = avgSpeed * 0.8; // Lose momentum in the crash
          p2.speed = avgSpeed * 0.8;
          
          // 3. Spin them out slightly for chaos
          p1.turnVelocity += (Math.random() - 0.5) * 0.15;
          p2.turnVelocity += (Math.random() - 0.5) * 0.15;
        }
      }
    }
  }

  // End game if all humans finished or left
  if (gameState === 'RACING') {
    const humanPlayers = Object.values(players);
    if (humanPlayers.length > 0 && humanPlayers.every(p => p.finished)) {
      gameState = 'FINISHED';
      setTimeout(resetGame, 10000); // Reset after 10s
    }
  }

  // Broadcast state
  io.emit('game_state', { 
    players: allRacers, 
    leaderboard, 
    gameState, 
    timeToStart: Math.max(0, startingTimer - Date.now()),
    destroyed: Array.from(destroyedObstacles)
  });

}, 1000 / 30);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Backend running on port ${PORT}`);
});

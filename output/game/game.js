'use strict';
var canvas = document.getElementById('game');
var ctx = canvas.getContext('2d');
var W = 1280, H = 720, GROUND = 620;
var params = new URLSearchParams(location.search);
var FRAME_MODE = params.has('frame');
var FRAME_N = parseInt(params.get('frame') || '0', 10);
var SCENE = params.get('scene') || 'title';

// Fixed-seed RNG (mulberry32) so screenshots are reproducible.
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
var rng = mulberry32(20261127);
function rand(min, max) { return min + rng() * (max - min); }
function pick(arr) { return arr[Math.floor(rng() * arr.length)]; }

var state = 'title';
var frame = 0;
var speed = 6;
var distance = 0;
var score = 0;
var cornCount = 0;
var lives = 3;
var invincible = 0;
var shake = 0;
var flash = 0;
var farmerCloseness = 0;
var spawnTimer = 70;
var cornTimer = 45;
var best = 0;
try { best = parseInt(localStorage.getItem('turkeyRunBest') || '0', 10) || 0; } catch (e) { best = 0; }

var turkey = { x: 220, y: 520, vy: 0, wing: 0, onGround: true, squash: 0 };
var obstacles = [];
var pickups = [];
var clouds = [];
var particles = [];
var hills = [];
for (var i = 0; i < 6; i++) { clouds.push({ x: rand(0, 1280), y: rand(40, 220), s: rand(0.6, 1.4), v: rand(0.2, 0.6) }); }
for (var h = 0; h < 4; h++) { hills.push({ x: h * 340, w: 380, hgt: rand(90, 170) }); }

var GRAVITY = 0.55;
var FLAP = -9.5;
var MAX_FALL = 12;

function reset() {
  state = 'playing'; frame = 0; speed = 6; distance = 0; score = 0;
  cornCount = 0; lives = 3; invincible = 0; shake = 0; flash = 0; farmerCloseness = 0;
  spawnTimer = 70; cornTimer = 45; obstacles = []; pickups = []; particles = [];
  rng = mulberry32(20261127);
  turkey = { x: 220, y: 520, vy: 0, wing: 0, onGround: true, squash: 0 };
}

function flap() {
  if (state === 'title' || state === 'over') { reset(); return; }
  if (state !== 'playing') return;
  turkey.vy = FLAP;
  turkey.wing = 1;
  for (var i = 0; i < 6; i++) {
    particles.push({ x: turkey.x - 10, y: turkey.y + 14, vx: rand(-1.5, -0.3), vy: rand(0.5, 2), life: 22, size: rand(2, 5), color: '#ffffff' });
  }
}

function dive() {
  if (state !== 'playing') return;
  turkey.vy = Math.min(turkey.vy + 2.2, MAX_FALL + 4);
}

function spawnObstacle() {
  var kind = pick(['oven', 'fence', 'hay', 'knife', 'oven', 'fence']);
  var o = { kind: kind, x: 1320, y: 0, w: 80, h: 80, passed: false };
  if (kind === 'oven') { o.w = 92; o.h = 122; o.y = GROUND - o.h; }
  if (kind === 'fence') { o.w = 72; o.h = 74; o.y = GROUND - o.h; }
  if (kind === 'hay') { o.w = 84; o.h = 56; o.y = GROUND - o.h; }
  if (kind === 'knife') { o.w = 96; o.h = 26; o.y = rand(180, 430); o.vx = 3; }
  obstacles.push(o);
}

function spawnCornArc() {
  var n = 3 + Math.floor(rng() * 3);
  var baseY = rand(220, 480);
  for (var i = 0; i < n; i++) {
    pickups.push({ kind: 'corn', x: 1300 + i * 46, y: baseY + Math.sin(i * 0.9) * 26, w: 34, h: 44, bob: rand(0, 6) });
  }
  if (rng() < 0.3) {
    pickups.push({ kind: 'wheat', x: 1300 + n * 46 + 30, y: rand(240, 500), w: 26, h: 36, bob: 0 });
  }
  if (rng() < 0.14) {
    pickups.push({ kind: 'golden', x: 1350 + n * 46 + 90, y: rand(200, 460), w: 40, h: 52, bob: rand(0, 6) });
  }
}

function hit(a, b) {
  return a.x + 6 < b.x + b.w - 6 && a.x + 44 > b.x + 6 && a.y + 6 < b.y + b.h - 6 && a.y + 44 > b.y + 6;
}
function turkeyBox() { return { x: turkey.x, y: turkey.y, w: 52, h: 50 }; }

function step() {
  frame++;
  var target = Math.min(6 + distance / 9000, 11);
  speed += (target - speed) * 0.01;
  distance += speed / 50;
  score = Math.floor(distance) + cornCount * 50;

  // Turkey physics.
  turkey.vy = Math.min(turkey.vy + GRAVITY, MAX_FALL);
  turkey.y += turkey.vy;
  if (turkey.y >= GROUND - 50) {
    if (!turkey.onGround && turkey.vy > 6) {
      turkey.squash = 8;
      for (var d = 0; d < 8; d++) {
        particles.push({ x: turkey.x + 26 + rand(-16, 16), y: GROUND - 4, vx: rand(-2, 2), vy: rand(-2.5, -0.5), life: 18, size: rand(2, 5), color: '#d9c39a' });
      }
    }
    turkey.y = GROUND - 50; turkey.vy = 0; turkey.onGround = true;
  } else { turkey.onGround = false; }
  if (turkey.y < 20) { turkey.y = 20; turkey.vy = 0; }
  turkey.wing = Math.max(0, turkey.wing - 0.06);
  if (turkey.squash > 0) turkey.squash--;
  if (invincible > 0) invincible--;
  if (shake > 0) shake--;
  if (flash > 0) flash--;

  // Spawning.
  spawnTimer--;
  if (spawnTimer <= 0) { spawnObstacle(); spawnTimer = Math.max(55, 96 - distance / 220); }
  cornTimer--;
  if (cornTimer <= 0) { spawnCornArc(); cornTimer = 150 + Math.floor(rand(0, 90)); }

  // Obstacles move + collide.
  for (var i = obstacles.length - 1; i >= 0; i--) {
    var o = obstacles[i];
    o.x -= speed + (o.vx || 0);
    if (!o.passed && o.x + o.w < turkey.x) { o.passed = true; score += 10; }
    if (o.x + o.w < -40) { obstacles.splice(i, 1); continue; }
    if (invincible === 0 && hit(turkeyBox(), o)) {
      lives--; invincible = 90; shake = 14; speed = Math.max(4, speed - 1.5);
      farmerCloseness = Math.min(100, farmerCloseness + 34);
      for (var f = 0; f < 14; f++) {
        particles.push({ x: turkey.x + 26, y: turkey.y + 25, vx: rand(-3, 3), vy: rand(-4, 1), life: 26, size: rand(2, 6), color: '#ff5a3c' });
      }
      if (lives <= 0) { gameOver(); return; }
    }
  }

  // Pickups move + collect.
  for (var j = pickups.length - 1; j >= 0; j--) {
    var p = pickups[j];
    p.x -= speed; p.bob += 0.08;
    if (p.x + p.w < -40) { pickups.splice(j, 1); continue; }
    var pb = { x: p.x, y: p.y + Math.sin(p.bob) * 5, w: p.w, h: p.h };
    if (hit(turkeyBox(), pb)) {
      if (p.kind === 'golden') { cornCount += 3; flash = 12; } else { cornCount++; }
      for (var k = 0; k < 8; k++) {
        particles.push({ x: p.x + 17, y: p.y + 20, vx: rand(-2, 2), vy: rand(-3, 0), life: 20, size: rand(2, 4), color: '#ffd23e' });
      }
      pickups.splice(j, 1);
    }
  }

  // Scenery + particles.
  for (var c = 0; c < clouds.length; c++) {
    clouds[c].x -= clouds[c].v; if (clouds[c].x < -160) { clouds[c].x = 1340; clouds[c].y = rand(40, 220); }
  }
  for (var hh = 0; hh < hills.length; hh++) {
    hills[hh].x -= speed * 0.25; if (hills[hh].x + hills[hh].w < 0) { hills[hh].x = 1280; hills[hh].hgt = rand(90, 170); }
  }
  for (var pt = particles.length - 1; pt >= 0; pt--) {
    var par = particles[pt];
    par.x += par.vx; par.y += par.vy; par.vy += 0.12; par.life--;
    if (par.life <= 0) particles.splice(pt, 1);
  }
}

function gameOver() {
  state = 'over';
  if (score > best) { best = score; try { localStorage.setItem('turkeyRunBest', String(score)); } catch (e) {} }
}

// ---------------------------------------------------------------- drawing ---
function drawBackground() {
  var sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#7ec8f7'); sky.addColorStop(0.62, '#cfeefb'); sky.addColorStop(0.63, '#8fce6e'); sky.addColorStop(1, '#5da244');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(1120, 90, 46, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (var i = 0; i < clouds.length; i++) {
    var c = clouds[i];
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 52 * c.s, 20 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(c.x + 38 * c.s, c.y + 6, 36 * c.s, 16 * c.s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#79b264';
  for (var h = 0; h < hills.length; h++) {
    ctx.beginPath(); ctx.ellipse(hills[h].x + hills[h].w / 2, GROUND + 6, hills[h].w / 2, hills[h].hgt, 0, Math.PI, 0); ctx.fill();
  }
  // Barn in the far background.
  ctx.fillStyle = '#b3402f'; ctx.fillRect(980, 470, 190, 150);
  ctx.fillStyle = '#7e2a1e'; ctx.beginPath(); ctx.moveTo(970, 470); ctx.lineTo(1075, 410); ctx.lineTo(1180, 470); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f5e9d0'; ctx.fillRect(1040, 540, 70, 80);
  ctx.fillStyle = '#7e2a1e'; ctx.beginPath(); ctx.moveTo(1040, 540); ctx.lineTo(1110, 540); ctx.lineTo(1075, 580); ctx.closePath(); ctx.fill();
  // Ground.
  ctx.fillStyle = '#7a5230'; ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.fillStyle = '#8fce6e'; ctx.fillRect(0, GROUND, W, 14);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (var gx = -((frame * speed) % 90); gx < W; gx += 90) { ctx.fillRect(gx, GROUND + 34, 46, 6); }
}

function drawFarmer() {
  var fx = -90 + farmerCloseness * 1.1;
  if (fx < -80 && state === 'playing') return;
  ctx.save(); ctx.translate(fx, 0);
  var bob = Math.sin(frame * 0.3) * 4;
  ctx.fillStyle = '#3a6fd8'; ctx.fillRect(28, 470 + bob, 44, 62);
  ctx.fillStyle = '#f2c89b'; ctx.beginPath(); ctx.arc(50, 452 + bob, 20, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8b23a'; ctx.beginPath(); ctx.ellipse(50, 438 + bob, 30, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2c4f9e'; ctx.fillRect(24, 532 + bob, 14, 88); ctx.fillRect(62, 532 + bob, 14, 88);
  ctx.fillStyle = '#5b3a1a'; ctx.fillRect(74, 500 + bob, 10, 90);
  ctx.restore();
  if (state === 'playing' && farmerCloseness > 10) {
    ctx.fillStyle = '#d21f1f'; ctx.font = 'bold 22px sans-serif';
    ctx.fillText('THE FARMER IS COMING!', 130, 96);
  }
}

function drawTurkey() {
  if (invincible > 0 && Math.floor(frame / 6) % 2 === 0 && state === 'playing') return;
  ctx.save();
  ctx.translate(turkey.x + 26, turkey.y + 25);
  var stretch = 1 + turkey.squash * 0.012;
  ctx.scale(1, stretch);
  var wingSwing = turkey.onGround ? Math.sin(frame * 0.5) * 0.25 : -0.9 + turkey.wing * 0.5;
  // Tail feathers.
  ctx.fillStyle = '#8a5a2b';
  for (var f = -2; f <= 2; f++) {
    ctx.save(); ctx.rotate(f * 0.42 - 0.4);
    ctx.beginPath(); ctx.ellipse(-16, -14, 9, 22, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  // Body.
  ctx.fillStyle = '#6b4423'; ctx.beginPath(); ctx.ellipse(0, 4, 26, 22, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8a5a2b'; ctx.beginPath(); ctx.ellipse(-4, 10, 18, 13, 0, 0, Math.PI * 2); ctx.fill();
  // Wing.
  ctx.fillStyle = '#4e2f16'; ctx.save(); ctx.translate(-6, 0); ctx.rotate(wingSwing);
  ctx.beginPath(); ctx.ellipse(0, 0, 17, 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  // Head + beak + wattle.
  ctx.fillStyle = '#6b4423'; ctx.beginPath(); ctx.arc(20, -16, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.moveTo(30, -18); ctx.lineTo(44, -13); ctx.lineTo(30, -9); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e11d48'; ctx.beginPath(); ctx.ellipse(26, -4, 5, 8, 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(23, -19, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#111111'; ctx.beginPath(); ctx.arc(24, -19, 2, 0, Math.PI * 2); ctx.fill();
  // Legs.
  ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 4;
  var legSwing = turkey.onGround ? Math.sin(frame * 0.6) * 7 : 3;
  ctx.beginPath(); ctx.moveTo(-8, 24); ctx.lineTo(-8 + legSwing, 44); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8, 24); ctx.lineTo(8 - legSwing, 44); ctx.stroke();
  ctx.restore();
}

function drawObstacle(o) {
  if (o.kind === 'oven') {
    ctx.fillStyle = '#9aa3ad'; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.fillStyle = '#6b7280'; ctx.fillRect(o.x, o.y, o.w, 14);
    ctx.fillStyle = '#2f3542'; ctx.fillRect(o.x + 12, o.y + 26, o.w - 24, 52);
    ctx.fillStyle = '#ff9f43'; ctx.beginPath(); ctx.arc(o.x + o.w / 2, o.y + 52, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b7280'; ctx.fillRect(o.x + o.w - 22, o.y - 26, 12, 26);
    ctx.fillStyle = '#ff5a3c'; ctx.beginPath(); ctx.arc(o.x + o.w - 16, o.y - 30, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d21f1f'; ctx.font = 'bold 15px sans-serif'; ctx.fillText('HOT!', o.x + 28, o.y + 100);
  } else if (o.kind === 'fence') {
    ctx.fillStyle = '#8a5a2b';
    ctx.fillRect(o.x, o.y + 8, o.w, 10); ctx.fillRect(o.x, o.y + 36, o.w, 10);
    ctx.fillRect(o.x + 4, o.y, 12, o.h); ctx.fillRect(o.x + o.w - 16, o.y, 12, o.h);
    ctx.beginPath(); ctx.moveTo(o.x + 4, o.y); ctx.lineTo(o.x + 10, o.y - 10); ctx.lineTo(o.x + 16, o.y); ctx.fill();
    ctx.beginPath(); ctx.moveTo(o.x + o.w - 16, o.y); ctx.lineTo(o.x + o.w - 10, o.y - 10); ctx.lineTo(o.x + o.w - 4, o.y); ctx.fill();
  } else if (o.kind === 'hay') {
    ctx.fillStyle = '#e8b23a'; ctx.beginPath(); ctx.ellipse(o.x + o.w / 2, o.y + o.h / 2, o.w / 2, o.h / 2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b98a1d'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(o.x + o.w / 2, o.y + o.h / 2, o.w / 2 - 10, o.h / 2 - 8, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(o.x + o.w / 2, o.y + o.h / 2, o.w / 2 - 22, o.h / 2 - 16, 0, 0, Math.PI * 2); ctx.stroke();
  } else if (o.kind === 'knife') {
    ctx.fillStyle = '#c7d0d8'; ctx.beginPath(); ctx.moveTo(o.x, o.y + 6); ctx.lineTo(o.x + 62, o.y); ctx.lineTo(o.x + 62, o.y + 20); ctx.lineTo(o.x, o.y + 14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5b3a1a'; ctx.fillRect(o.x + 62, o.y + 2, 32, 16);
    ctx.fillStyle = '#ff5a3c'; ctx.beginPath(); ctx.arc(o.x + 10, o.y + 10, 4, 0, Math.PI * 2); ctx.fill();
  }
}

function drawPickup(p) {
  var y = p.y + Math.sin(p.bob) * 5;
  if (p.kind === 'corn') {
    ctx.fillStyle = '#ffd23e'; ctx.beginPath(); ctx.ellipse(p.x + 17, y + 20, 12, 18, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8a91c';
    for (var r = 0; r < 3; r++) { ctx.fillRect(p.x + 9 + r * 6, y + 8, 2, 26); }
    ctx.fillStyle = '#3f9e4d'; ctx.beginPath(); ctx.moveTo(p.x + 5, y + 34); ctx.lineTo(p.x + 17, y + 44); ctx.lineTo(p.x + 29, y + 34); ctx.closePath(); ctx.fill();
  } else if (p.kind === 'golden') {
    ctx.fillStyle = '#ffd700'; ctx.beginPath(); ctx.ellipse(p.x + 20, y + 24, 15, 22, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.ellipse(p.x + 16, y + 18, 6, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff9f43'; ctx.font = 'bold 15px sans-serif'; ctx.fillText('150', p.x + 4, y + 58);
  } else {
    ctx.strokeStyle = '#e8b23a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(p.x + 13, y + 34); ctx.lineTo(p.x + 13, y + 10); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p.x + 13, y + 14); ctx.lineTo(p.x + 2, y + 4); ctx.moveTo(p.x + 13, y + 14); ctx.lineTo(p.x + 24, y + 4); ctx.stroke();
  }
}

function drawHUD() {
  ctx.fillStyle = 'rgba(20,30,20,0.72)'; ctx.fillRect(16, 14, 470, 64);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 26px sans-serif';
  ctx.fillText('SCORE ' + score, 30, 42);
  ctx.fillText(Math.floor(distance) + ' m', 30, 68);
  ctx.fillStyle = '#ffd23e'; ctx.font = 'bold 22px sans-serif';
  ctx.fillText('CORN x' + cornCount, 250, 42);
  ctx.fillText('BEST ' + best, 250, 68);
  ctx.font = '30px sans-serif';
  var hearts = '';
  for (var i = 0; i < 3; i++) { hearts += (i < lives ? '❤' : '♡'); }
  ctx.fillStyle = '#ff5a76'; ctx.fillText(hearts, 1130, 48);
  // Farmer closeness bar.
  ctx.fillStyle = 'rgba(20,30,20,0.72)'; ctx.fillRect(16, 88, 220, 26);
  ctx.fillStyle = '#d21f1f'; ctx.fillRect(20, 92, 212 * (farmerCloseness / 100), 18);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 14px sans-serif'; ctx.fillText('FARMER', 24, 106);
}

function drawTitle() {
  ctx.fillStyle = 'rgba(20,40,20,0.45)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
  ctx.font = 'bold 92px sans-serif';
  ctx.fillText('TURKEY RUN', 640, 240);
  ctx.fillStyle = '#ffd23e'; ctx.font = 'bold 34px sans-serif';
  ctx.fillText('Escape the farmer. Dodge the oven. Gobble the corn!', 640, 300);
  ctx.fillStyle = '#ffffff'; ctx.font = '26px sans-serif';
  ctx.fillText('SPACE / UP — flap wings      DOWN — dive', 640, 380);
  ctx.fillText('P — pause      R — restart', 640, 420);
  ctx.fillStyle = '#ffd23e'; ctx.font = 'bold 30px sans-serif';
  ctx.fillText('Press SPACE to start', 640, 500);
  ctx.fillStyle = '#ffffff'; ctx.font = '20px sans-serif';
  ctx.fillText('3 lives. Corn = 50 pts. The farmer gets closer every time you get hit.', 640, 560);
  ctx.textAlign = 'left';
}

function drawGameOver() {
  ctx.fillStyle = 'rgba(30,10,10,0.62)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
  ctx.font = 'bold 80px sans-serif';
  ctx.fillText('CAUGHT!', 640, 250);
  ctx.fillStyle = '#ffd23e'; ctx.font = 'bold 36px sans-serif';
  ctx.fillText('The farmer got you this time, brave turkey.', 640, 310);
  ctx.fillStyle = '#ffffff'; ctx.font = '30px sans-serif';
  ctx.fillText('SCORE ' + score + '      DISTANCE ' + Math.floor(distance) + ' m      CORN x' + cornCount, 640, 380);
  ctx.fillText('BEST ' + best, 640, 425);
  ctx.fillStyle = '#ffd23e'; ctx.font = 'bold 30px sans-serif';
  ctx.fillText('Press R to run again', 640, 500);
  ctx.textAlign = 'left';
}

function drawPaused() {
  ctx.fillStyle = 'rgba(20,30,20,0.55)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
  ctx.font = 'bold 64px sans-serif'; ctx.fillText('PAUSED', 640, 340);
  ctx.font = '26px sans-serif'; ctx.fillText('Press P to keep running', 640, 400);
  ctx.textAlign = 'left';
}

function draw() {
  ctx.save();
  if (shake > 0) { ctx.translate(rand(-6, 6), rand(-6, 6)); }
  drawBackground();
  drawFarmer();
  for (var i = 0; i < obstacles.length; i++) drawObstacle(obstacles[i]);
  for (var j = 0; j < pickups.length; j++) drawPickup(pickups[j]);
  for (var p = 0; p < particles.length; p++) {
    var par = particles[p];
    ctx.fillStyle = par.color; ctx.globalAlpha = Math.max(0, par.life / 26);
    ctx.fillRect(par.x, par.y, par.size, par.size);
  }
  ctx.globalAlpha = 1;
  drawTurkey();
  if (flash > 0) { ctx.fillStyle = 'rgba(255,215,0,' + (flash / 40) + ')'; ctx.fillRect(0, 0, W, H); }
  ctx.restore();
  if (state === 'playing' || state === 'paused' || state === 'over') drawHUD();
  if (state === 'title') drawTitle();
  if (state === 'over') drawGameOver();
  if (state === 'paused') drawPaused();
}

function loop() {
  if (state === 'playing') step();
  draw();
  if (!FRAME_MODE) requestAnimationFrame(loop);
}

addEventListener('keydown', function (e) {
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); flap(); }
  if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); dive(); }
  if (e.code === 'KeyP') { if (state === 'playing') state = 'paused'; else if (state === 'paused') state = 'playing'; }
  if (e.code === 'KeyR') { reset(); }
  if (e.code === 'Enter' && (state === 'title' || state === 'over')) { reset(); }
});
canvas.addEventListener('mousedown', function () { flap(); });

// Fixed-frame screenshot mode: advance the simulation, draw once, freeze.
if (FRAME_MODE) {
  if (SCENE === 'title') { state = 'title'; }
  else if (SCENE === 'over') { state = 'playing'; reset(); score = 1250; distance = 830; cornCount = 9; lives = 0; gameOver(); }
  else if (SCENE === 'danger') {
    state = 'playing'; reset();
    for (var d = 0; d < 200; d++) step();
    obstacles.push({ kind: 'oven', x: turkey.x + 300, y: GROUND - 122, w: 92, h: 122, passed: false });
    obstacles.push({ kind: 'knife', x: turkey.x + 470, y: turkey.y - 130, w: 96, h: 26, vx: 3, passed: false });
    pickups.push({ kind: 'corn', x: turkey.x + 180, y: 300, w: 34, h: 44, bob: 0 });
  } else {
    state = 'playing'; reset();
    for (var s = 0; s < FRAME_N; s++) { if (s === 40 || s === 90 || s === 140) flap(); step(); }
  }
  draw();
} else {
  if (SCENE === 'over') { state = 'playing'; reset(); score = 1250; distance = 830; cornCount = 9; lives = 0; gameOver(); }
  loop();
}
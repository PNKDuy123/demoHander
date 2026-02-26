// @ts-nocheck
import * as THREE from "three";
import { GUI } from "lil-gui";
import { Hands } from "@mediapipe/hands";
import { Camera } from "@mediapipe/camera_utils";
import { vertexShader, fragmentShader } from "./shader.js";

// ===================== CAU HINH =====================
const PARTICLE_COUNT = 20000;
let handCoords = { x: 0, y: 0 };
let currentGesture = "sphere";

// ===================== GESTURE DETECTION =====================
const VOTE_BUFFER_SIZE = 8;
const VOTE_THRESHOLD = 6;
const gestureBuffer = [];

const dist2d = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
const vec2 = (a, b) => ({ x: b.x - a.x, y: b.y - a.y });
const dot = (v1, v2) => v1.x * v2.x + v1.y * v2.y;
const vlen = (v) => Math.sqrt(v.x * v.x + v.y * v.y);

function isFingerExtended(lm, mcpIdx, pipIdx, dipIdx, tipIdx, palmSize) {
  const vBase = vec2(lm[mcpIdx], lm[pipIdx]);
  const vTip = vec2(lm[pipIdx], lm[tipIdx]);
  const cosA = dot(vBase, vTip) / (vlen(vBase) * vlen(vTip) + 1e-6);
  const straight = cosA > 0.65;
  const tipAboveMcp = lm[mcpIdx].y - lm[tipIdx].y > palmSize * 0.1;
  return straight && tipAboveMcp;
}

function isThumbExtended(lm, palmSize) {
  return dist2d(lm[4], lm[2]) > palmSize * 0.4;
}

function detectGestureRaw(lm) {
  const palmSize = dist2d(lm[0], lm[9]);
  if (palmSize < 0.05) return null;

  const T = isThumbExtended(lm, palmSize);
  const I = isFingerExtended(lm, 5, 6, 7, 8, palmSize);
  const M = isFingerExtended(lm, 9, 10, 11, 12, palmSize);
  const R = isFingerExtended(lm, 13, 14, 15, 16, palmSize);
  const P = isFingerExtended(lm, 17, 18, 19, 20, palmSize);

  // SCATTER: 4 ngon chinh duoi
  if (I && M && R && P) return "scatter";

  // HEART: chi ngon tro duoi + ngon cai cham ngon tro (pinch)
  if (I && !M && !R && !P) {
    const pinchDist = dist2d(lm[4], lm[8]);
    if (pinchDist < palmSize * 0.35) return "heart";
  }

  // TEXT: ngon cai + tro + giua duoi, ring + pinky gap
  if (T && I && M && !R && !P) {
    const pinchDist = dist2d(lm[4], lm[8]);
    if (pinchDist > palmSize * 0.35) return "text";
  }

  // SPHERE: cac ngon chinh gap
  if (!I && !M && !R) return "sphere";

  return null;
}

function detectGestureVoting(lm) {
  const raw = detectGestureRaw(lm);
  gestureBuffer.push(raw);
  if (gestureBuffer.length > VOTE_BUFFER_SIZE) gestureBuffer.shift();
  if (gestureBuffer.length < VOTE_BUFFER_SIZE) return null;

  const votes = {};
  for (const g of gestureBuffer) {
    if (g) votes[g] = (votes[g] || 0) + 1;
  }

  let best = null,
    bestV = 0;
  for (const [g, v] of Object.entries(votes)) {
    if (v > bestV) {
      bestV = v;
      best = g;
    }
  }

  return bestV >= VOTE_THRESHOLD && best !== currentGesture ? best : null;
}

// ===================== SINH DIEM =====================
const getSpherePoints = () => {
  const arr = new Float32Array(PARTICLE_COUNT * 3);
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    arr[i * 3] = 2 * Math.sin(phi) * Math.cos(theta);
    arr[i * 3 + 1] = 2 * Math.sin(phi) * Math.sin(theta);
    arr[i * 3 + 2] = 2 * Math.cos(phi);
  }
  return arr;
};

const getHeartPoints = () => {
  const arr = new Float32Array(PARTICLE_COUNT * 3);
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const t = Math.random() * Math.PI * 2;
    const s = 0.18;
    const nx = (Math.random() - 0.5) * 0.15;
    const ny = (Math.random() - 0.5) * 0.15;
    const nz = (Math.random() - 0.5) * 0.2;
    arr[i * 3] = 16 * Math.pow(Math.sin(t), 3) * s + nx;
    arr[i * 3 + 1] =
      (13 * Math.cos(t) -
        5 * Math.cos(2 * t) -
        2 * Math.cos(3 * t) -
        Math.cos(4 * t)) *
        s +
      ny;
    arr[i * 3 + 2] = nz;
  }
  return arr;
};

const getTextPoints = () => {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 68px serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("I LOVE YOU", 256, 64);
  const px = ctx.getImageData(0, 0, 512, 128).data;
  const valid = [];
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 512; x++) {
      if (px[(y * 512 + x) * 4] > 128) valid.push([x, y]);
    }
  }
  const arr = new Float32Array(PARTICLE_COUNT * 3);
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    if (!valid.length) continue;
    const pt = valid[Math.floor(Math.random() * valid.length)];
    arr[i * 3] = (pt[0] / 512) * 8 - 4;
    arr[i * 3 + 1] = -((pt[1] / 128) * 2 - 1);
    arr[i * 3 + 2] = (Math.random() - 0.5) * 0.15;
  }
  return arr;
};

// ===================== MEDIAPIPE =====================
const videoElement = document.querySelector(".input_video");
const hands = new Hands({
  locateFile: function (f) {
    return "https://cdn.jsdelivr.net/npm/@mediapipe/hands/" + f;
  },
});
hands.setOptions({
  maxNumHands: 1,
  modelComplexity: 1,
  minDetectionConfidence: 0.75,
  minTrackingConfidence: 0.6,
});
hands.onResults(function (res) {
  if (!res.multiHandLandmarks || !res.multiHandLandmarks[0]) return;
  const lm = res.multiHandLandmarks[0];

  handCoords.x = (lm[9].x - 0.5) * -10;
  handCoords.y = -(lm[9].y - 0.5) * 10;

  const voted = detectGestureVoting(lm);
  if (voted) triggerGestureChange(voted);

  // Debug: hien thi ngon nao dang duoi real-time
  const ps = dist2d(lm[0], lm[9]);
  const f0 = isThumbExtended(lm, ps);
  const f1 = isFingerExtended(lm, 5, 6, 7, 8, ps);
  const f2 = isFingerExtended(lm, 9, 10, 11, 12, ps);
  const f3 = isFingerExtended(lm, 13, 14, 15, 16, ps);
  const f4 = isFingerExtended(lm, 17, 18, 19, 20, ps);
  const fingers = [f0, f1, f2, f3, f4];
  const labels = ["T", "I", "M", "R", "P"];
  var html = "";
  for (var i = 0; i < fingers.length; i++) {
    var col = fingers[i] ? "#00ffcc" : "#444";
    html +=
      '<span style="color:' +
      col +
      ';font-weight:bold">' +
      labels[i] +
      "</span> ";
  }
  debugPanel.innerHTML = html;
});

new Camera(videoElement, {
  onFrame: async function () {
    await hands.send({ image: videoElement });
  },
  width: 640,
  height: 480,
}).start();

// ===================== THREE.JS =====================
const scene = new THREE.Scene();
const threeCamera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  1000,
);
threeCamera.position.z = 6;
const renderer = new THREE.WebGLRenderer({
  canvas: document.querySelector("#canvas3d"),
  antialias: true,
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

const spherePoints = getSpherePoints();
const heartPoints = getHeartPoints();
const textPoints = getTextPoints();
const randomArr = new Float32Array(PARTICLE_COUNT);
for (let i = 0; i < PARTICLE_COUNT; i++) {
  randomArr[i] = (Math.random() - 0.5) * 2;
}

const geometry = new THREE.BufferGeometry();
geometry.setAttribute(
  "position",
  new THREE.BufferAttribute(spherePoints.slice(), 3),
);
geometry.setAttribute(
  "aTarget",
  new THREE.BufferAttribute(spherePoints.slice(), 3),
);
geometry.setAttribute(
  "aHeartTarget",
  new THREE.BufferAttribute(heartPoints, 3),
);
geometry.setAttribute("aTextTarget", new THREE.BufferAttribute(textPoints, 3));
geometry.setAttribute("aRandom", new THREE.BufferAttribute(randomArr, 1));

const material = new THREE.ShaderMaterial({
  vertexShader,
  fragmentShader,
  uniforms: {
    uTime: { value: 0 },
    uProgress: { value: 0 },
    uScatterProgress: { value: 0 },
    uHandPosition: { value: new THREE.Vector3() },
    uOpenRatio: { value: 0 },
    uColor: { value: new THREE.Color("#00ffcc") },
    uMode: { value: 0 },
  },
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthTest: false,
});

const particles = new THREE.Points(geometry, material);
scene.add(particles);

// ===================== UI =====================
var hudMessages = {
  sphere: "[ SPHERE ]",
  scatter: "[ SCATTER ]",
  heart: "[ HEART ]",
  text: "[ I LOVE YOU ]",
};
var hudColors = {
  sphere: "#00ffcc",
  scatter: "#ff6600",
  heart: "#ff3366",
  text: "#ffcc00",
};

// HUD chinh
const hud = document.createElement("div");
hud.style.position = "fixed";
hud.style.top = "20px";
hud.style.left = "50%";
hud.style.transform = "translateX(-50%)";
hud.style.fontFamily = "'Courier New', monospace";
hud.style.fontSize = "20px";
hud.style.fontWeight = "bold";
hud.style.color = "#00ffcc";
hud.style.textShadow = "0 0 12px #00ffcc";
hud.style.letterSpacing = "4px";
hud.style.padding = "10px 28px";
hud.style.border = "1px solid rgba(0,255,204,0.2)";
hud.style.background = "rgba(0,0,0,0.65)";
hud.style.borderRadius = "6px";
hud.style.transition = "color 0.2s, text-shadow 0.2s";
hud.style.pointerEvents = "none";
hud.style.zIndex = "100";
hud.textContent = "[ SPHERE ]";
document.body.appendChild(hud);

// Debug panel (T I M R P)
const debugPanel = document.createElement("div");
debugPanel.style.position = "fixed";
debugPanel.style.top = "72px";
debugPanel.style.left = "50%";
debugPanel.style.transform = "translateX(-50%)";
debugPanel.style.fontSize = "16px";
debugPanel.style.fontFamily = "'Courier New', monospace";
debugPanel.style.letterSpacing = "10px";
debugPanel.style.pointerEvents = "none";
debugPanel.style.zIndex = "100";
document.body.appendChild(debugPanel);

// Huong dan
const instructions = document.createElement("div");
instructions.style.position = "fixed";
instructions.style.bottom = "20px";
instructions.style.left = "20px";
instructions.style.fontFamily = "'Courier New', monospace";
instructions.style.fontSize = "12px";
instructions.style.color = "rgba(255,255,255,0.4)";
instructions.style.lineHeight = "2.2";
instructions.style.pointerEvents = "none";
instructions.style.zIndex = "100";
instructions.innerHTML =
  '<div style="color:rgba(0,255,204,0.5);margin-bottom:4px;font-size:10px;letter-spacing:2px">GESTURE GUIDE</div>' +
  "Fist &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Sphere<br>" +
  "Open hand &nbsp;&nbsp;&nbsp; Scatter<br>" +
  "Pinch (1+T) &nbsp;&nbsp; Heart<br>" +
  "3 fingers &nbsp;&nbsp;&nbsp; I LOVE YOU";
document.body.appendChild(instructions);

// GUI
const gui = new GUI();
gui.addColor({ color: "#00ffcc" }, "color").onChange(function (v) {
  material.uniforms.uColor.value.set(v);
});

// ===================== GESTURE TRANSITION =====================
let activeTween = null;

function triggerGestureChange(gesture) {
  currentGesture = gesture;
  hud.textContent = hudMessages[gesture];
  hud.style.color = hudColors[gesture];
  hud.style.textShadow = "0 0 12px " + hudColors[gesture];
  hud.style.borderColor = "rgba(0,0,0,0)";
  material.uniforms.uColor.value.set(hudColors[gesture]);

  if (activeTween) {
    activeTween.kill();
    activeTween = null;
  }

  if (gesture === "scatter") {
    material.uniforms.uMode.value = 1;
    material.uniforms.uScatterProgress.value = 0;
    const obj = { val: 0 };
    activeTween = gsap.to(obj, {
      val: 1,
      duration: 2.5,
      ease: "power2.out",
      onUpdate: function () {
        material.uniforms.uScatterProgress.value = obj.val;
      },
    });
  } else {
    material.uniforms.uScatterProgress.value = 0;
    var modeMap = { sphere: 0, heart: 2, text: 3 };
    material.uniforms.uMode.value = modeMap[gesture];
    material.uniforms.uProgress.value = 0;
    const obj = { val: 0 };
    activeTween = gsap.to(obj, {
      val: 1,
      duration: 1.0,
      ease: "power2.inOut",
      onUpdate: function () {
        material.uniforms.uProgress.value = obj.val;
      },
      onComplete: function () {
        var map = {
          sphere: spherePoints,
          heart: heartPoints,
          text: textPoints,
        };
        geometry.attributes.position.array.set(map[gesture]);
        geometry.attributes.position.needsUpdate = true;
        material.uniforms.uProgress.value = 0;
        activeTween = null;
      },
    });
  }
}

// ===================== ANIMATE =====================
function animate() {
  requestAnimationFrame(animate);
  material.uniforms.uTime.value += 0.01;
  material.uniforms.uHandPosition.value.lerp(
    new THREE.Vector3(handCoords.x, handCoords.y, 0),
    0.12,
  );
  if (currentGesture === "sphere" || currentGesture === "heart") {
    particles.rotation.y += 0.002;
  } else {
    particles.rotation.y *= 0.96;
  }
  renderer.render(scene, threeCamera);
}
animate();

window.addEventListener("resize", function () {
  threeCamera.aspect = window.innerWidth / window.innerHeight;
  threeCamera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

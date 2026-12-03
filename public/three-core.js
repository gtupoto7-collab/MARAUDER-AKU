import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
60,
window.innerWidth / window.innerHeight,
0.1,
1000
);

camera.position.z = 6;

const renderer = new THREE.WebGLRenderer({
alpha: true,
antialias: true
});

renderer.setSize(
window.innerWidth,
window.innerHeight
);

renderer.setPixelRatio(
window.devicePixelRatio
);

renderer.domElement.style.position = 'fixed';
renderer.domElement.style.inset = '0';
renderer.domElement.style.zIndex = '-1';

document.body.appendChild(renderer.domElement);

const coreGeometry =
new THREE.IcosahedronGeometry(1.4, 5);

const coreMaterial =
new THREE.MeshPhysicalMaterial({
color: 0x00d5ff,
emissive: 0x00d5ff,
emissiveIntensity: 2,
metalness: 1,
roughness: 0.1,
transparent: true,
opacity: 0.9
});

const core =
new THREE.Mesh(
coreGeometry,
coreMaterial
);

scene.add(core);

const shellGeometry =
new THREE.IcosahedronGeometry(1.8, 3);

const shellMaterial =
new THREE.MeshBasicMaterial({
color: 0xff3c3c,
wireframe: true
});

const shell =
new THREE.Mesh(
shellGeometry,
shellMaterial
);

scene.add(shell);

const starsGeometry =
new THREE.BufferGeometry();

const starCount = 5000;

const starsArray =
new Float32Array(starCount * 3);

for(let i = 0; i < starCount * 3; i++){

starsArray[i] =
(Math.random() - 0.5) * 80;

}

starsGeometry.setAttribute(
'position',
new THREE.BufferAttribute(starsArray,3)
);

const stars =
new THREE.Points(
starsGeometry,
new THREE.PointsMaterial({
color: 0x00d5ff,
size: 0.03
})
);

scene.add(stars);

const ringGeometry =
new THREE.TorusGeometry(
2.5,
0.03,
16,
200
);

const ringMaterial =
new THREE.MeshBasicMaterial({
color: 0x00d5ff
});

const ring1 =
new THREE.Mesh(
ringGeometry,
ringMaterial
);

ring1.rotation.x = Math.PI/2;

scene.add(ring1);

const ring2 =
new THREE.Mesh(
ringGeometry,
ringMaterial
);

ring2.rotation.y = Math.PI/2;

scene.add(ring2);

const ambient =
new THREE.AmbientLight(
0xffffff,
1
);

scene.add(ambient);

const point =
new THREE.PointLight(
0x00d5ff,
25,
100
);

point.position.set(
0,
0,
5
);

scene.add(point);

const mouse = {
x: 0,
y: 0
};

window.addEventListener(
'mousemove',
(e)=>{

mouse.x =
(e.clientX /
window.innerWidth) - 0.5;

mouse.y =
(e.clientY /
window.innerHeight) - 0.5;

}
);

function animate(){

requestAnimationFrame(
animate
);

core.rotation.x += 0.003;
core.rotation.y += 0.005;

shell.rotation.x -= 0.002;
shell.rotation.y -= 0.003;

ring1.rotation.z += 0.01;
ring2.rotation.x += 0.008;

stars.rotation.y += 0.0004;

core.position.x =
mouse.x * 1.2;

core.position.y =
-mouse.y * 1.2;

shell.position.copy(
core.position
);

ring1.position.copy(
core.position
);

ring2.position.copy(
core.position
);

camera.position.x +=
((mouse.x * 2) -
camera.position.x) * 0.03;

camera.position.y +=
((-mouse.y * 2) -
camera.position.y) * 0.03;

camera.lookAt(
scene.position
);

renderer.render(
scene,
camera
);

}

animate();

window.addEventListener(
'resize',
()=>{

camera.aspect =
window.innerWidth /
window.innerHeight;

camera.updateProjectionMatrix();

renderer.setSize(
window.innerWidth,
window.innerHeight
);

}
);

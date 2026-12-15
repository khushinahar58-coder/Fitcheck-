// The 3D stage: camera, studio lights, floor shadow, drag to turn, and cleaning up afterwards.
// It shows the figure that three/buildFigure.ts makes from the look and the avatar settings.
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ClothingItem } from '../types';
import type { AvatarConfig } from '../lib/profiles';
import { buildFigure, disposeFigure } from '../three/buildFigure';

interface Props {
  items: ClothingItem[];
  avatar: AvatarConfig;
  className?: string;
}

interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  pivot: THREE.Group;
  figure: THREE.Group | null;
  enteredAt: number; // when the current figure was put on stage, for its entrance
}

const REST_ANGLE = -0.3; // a three-quarter view, which shows the layers best
const ENTRANCE_MS = 650;

// The soft dark patch where the feet meet the floor, leaning a little away from the key light.
function contactShadow(): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const fade = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  fade.addColorStop(0, 'rgba(45,39,34,0.5)');
  fade.addColorStop(0.3, 'rgba(45,39,34,0.24)');
  fade.addColorStop(0.65, 'rgba(45,39,34,0.06)');
  fade.addColorStop(1, 'rgba(45,39,34,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.56, 48),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(1, 0.72, 1);
  mesh.position.set(-0.04, 0.002, -0.02);
  return mesh;
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

// A look shown on a 3D figure. Drag sideways to turn it. Loaded on demand (see FigureCard),
// because three.js is the biggest thing in the app.
export default function OutfitFigure({ items, avatar, className }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.opacity = '0';
    renderer.domElement.style.transition = 'opacity 400ms ease-out';
    renderer.domElement.style.touchAction = 'pan-y'; // sideways drags turn the figure; up/down still scrolls the page
    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 20);
    camera.position.set(0, 1.02, 4.25);
    camera.lookAt(0, 0.88, 0);

    // A photo studio in miniature: soft light from all around (a blurred room), a warm key from
    // the front right that casts the shadows, a cool fill from the left and a rim from behind.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envMap = pmrem.fromScene(room, 0.04).texture;
    scene.environment = envMap;
    scene.environmentIntensity = 0.38;
    room.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
    });
    pmrem.dispose();

    const key = new THREE.DirectionalLight('#FFF1DC', 2.4);
    key.position.set(2.6, 4.4, 2.4);
    key.target.position.set(0, 0.9, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -1.3;
    key.shadow.camera.right = 1.3;
    key.shadow.camera.top = 1.4;
    key.shadow.camera.bottom = -1.4;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 9;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.022;
    key.shadow.radius = 5;
    scene.add(key, key.target);
    const fill = new THREE.DirectionalLight('#E6ECF5', 0.35);
    fill.position.set(-3, 1.8, 2.4);
    scene.add(fill);
    const rim = new THREE.DirectionalLight('#FFFFFF', 1.5);
    rim.position.set(-2.2, 2.6, -3.2);
    scene.add(rim);

    scene.add(contactShadow());

    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const pivot = new THREE.Group();
    pivot.rotation.y = REST_ANGLE;
    scene.add(pivot);

    const stage: Stage = { renderer, scene, camera, pivot, figure: null, enteredAt: performance.now() };
    stageRef.current = stage;

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const resizer = new ResizeObserver(resize);
    resizer.observe(host);

    // Drag to turn. Until someone takes hold of it, the figure sways slowly from side to side so
    // every layer gets seen; once dragged it stays where it is put, coasting to a stop.
    let idle = !still;
    let dragging = false;
    let lastX = 0;
    let spin = 0; // radians per second left over from the last drag
    let swayClock = 0;
    const canvas = renderer.domElement;
    const down = (e: PointerEvent) => {
      dragging = true;
      idle = false;
      spin = 0;
      lastX = e.clientX;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const turned = (e.clientX - lastX) * 0.012;
      pivot.rotation.y += turned;
      spin = still ? 0 : THREE.MathUtils.clamp(turned * 60, -4, 4);
      lastX = e.clientX;
    };
    const up = () => {
      dragging = false;
      canvas.style.cursor = 'grab';
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);

    // Only draw while the figure is on screen.
    let visible = true;
    const watcher = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    watcher.observe(host);

    let frame = 0;
    let last = performance.now();
    let shown = false;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!visible) return;
      if (idle) {
        swayClock += dt;
        pivot.rotation.y = REST_ANGLE - Math.sin(swayClock * 0.55) * 0.45;
      } else if (!dragging && spin) {
        pivot.rotation.y += spin * dt;
        spin *= Math.pow(0.01, dt);
        if (Math.abs(spin) < 0.03) spin = 0;
      }
      // Each new look steps onto the stage: it rises a little and settles.
      const figure = stage.figure;
      if (figure) {
        const t = still ? 1 : Math.min(1, (now - stage.enteredAt) / ENTRANCE_MS);
        const e = easeOut(t);
        figure.position.y = (1 - e) * -0.05;
        figure.scale.setScalar(0.965 + 0.035 * e);
        figure.rotation.y = (1 - e) * -0.5;
      }
      renderer.render(scene, camera);
      if (!shown && figure) {
        shown = true;
        canvas.style.opacity = '1';
      }
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      watcher.disconnect();
      resizer.disconnect();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      if (stage.figure) disposeFigure(stage.figure);
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry.dispose();
          (mesh.material as THREE.MeshBasicMaterial).map?.dispose();
          (mesh.material as THREE.Material).dispose();
        }
      });
      key.shadow.map?.dispose();
      envMap.dispose();
      // Browsers only allow a handful of WebGL contexts, so give this one back now rather than
      // waiting for garbage collection.
      renderer.forceContextLoss();
      renderer.dispose();
      canvas.remove();
      stageRef.current = null;
    };
  }, []);

  // Rebuild the figure when the look or the avatar changes. The stage and its angle stay.
  const lookKey = items.map((i) => `${i.id}:${i.name}:${i.color}`).join('|');
  const avatarKey = JSON.stringify(avatar);
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (stage.figure) {
      stage.pivot.remove(stage.figure);
      disposeFigure(stage.figure);
    }
    const figure = buildFigure(items, avatar);
    figure.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true;
    });
    stage.figure = figure;
    stage.enteredAt = performance.now();
    stage.pivot.add(figure);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the keys stand in for items and avatar
  }, [lookKey, avatarKey]);

  if (failed) {
    return (
      <div className={`flex items-center justify-center text-xs text-ink-300 text-center px-6 ${className ?? ''}`}>
        The 3D view isn't available in this browser.
      </div>
    );
  }
  return <div ref={hostRef} className={className} />;
}

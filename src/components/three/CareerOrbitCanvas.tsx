import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const MILESTONE_LABELS = [
  'Profile',
  'Assessment',
  'Skill Gap',
  'Roadmap',
  'Projects',
  'Readiness',
];

function detectWebGlSupport(): { supported: boolean; isSoftwareGl: boolean } {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return { supported: false, isSoftwareGl: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: true };
  }
}

export function CareerOrbitCanvas({ activeStep = 0 }: { activeStep?: number }) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const activeStepRef = useRef(activeStep);
  const [fallbackMode, setFallbackMode] = useState(false);

  useEffect(() => {
    activeStepRef.current = activeStep;
  }, [activeStep]);

  useEffect(() => {
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const { supported, isSoftwareGl } = detectWebGlSupport();

    if (!supported || reducedMotion || !mountRef.current) {
      setFallbackMode(true);
      return;
    }

    const container = mountRef.current;
    const width = container.clientWidth || 520;
    const height = container.clientHeight || 420;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#111923');
    scene.fog = new THREE.FogExp2('#111923', 0.045);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 2.3, 6.8);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Studio reflection environment (works on every device)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // Warm key + cool hemisphere fill
    const keyLight = new THREE.DirectionalLight(0xfff4df, 2.2);
    keyLight.position.set(5, 7, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe69a22, 1.1);
    rimLight.position.set(-5, 2, -4);
    scene.add(rimLight);

    const hemiLight = new THREE.HemisphereLight(0x9cb4d4, 0x17212d, 0.9);
    scene.add(hemiLight);

    // Composite 9-part Procedural Orrery / Career Compass Group
    const orrery = new THREE.Group();
    scene.add(orrery);

    const brushedGoldMat = new THREE.MeshStandardMaterial({
      color: 0xe69a22,
      metalness: 0.88,
      roughness: 0.22,
    });
    const warmHighlightMat = new THREE.MeshStandardMaterial({
      color: 0xf3b64b,
      metalness: 0.72,
      roughness: 0.28,
      emissive: 0x3f2400,
      emissiveIntensity: 0.4,
    });
    const matteNavyMat = new THREE.MeshStandardMaterial({
      color: 0x243447,
      metalness: 0.35,
      roughness: 0.65,
    });
    const slateRingMat = new THREE.MeshStandardMaterial({
      color: 0x4b5d73,
      metalness: 0.6,
      roughness: 0.38,
    });

    // Part 1: Central faceted compass core
    const coreGeo = new THREE.OctahedronGeometry(0.68, 1);
    const coreMesh = new THREE.Mesh(coreGeo, brushedGoldMat);
    orrery.add(coreMesh);

    // Part 2: Equatorial collar around core
    const collarGeo = new THREE.TorusGeometry(0.95, 0.045, 16, 64);
    const collarMesh = new THREE.Mesh(collarGeo, matteNavyMat);
    collarMesh.rotation.x = Math.PI / 2;
    orrery.add(collarMesh);

    // Part 3: Vertical meridian gimbal
    const meridianGeo = new THREE.TorusGeometry(1.48, 0.032, 16, 72);
    const meridianMesh = new THREE.Mesh(meridianGeo, slateRingMat);
    meridianMesh.rotation.y = Math.PI / 4;
    orrery.add(meridianMesh);

    // Part 4: Primary Career Trajectory Ring (tilted)
    const primaryOrbitGeo = new THREE.TorusGeometry(2.15, 0.04, 16, 96);
    const primaryOrbitMesh = new THREE.Mesh(primaryOrbitGeo, brushedGoldMat);
    primaryOrbitMesh.rotation.x = Math.PI * 0.42;
    primaryOrbitMesh.rotation.y = -0.18;
    orrery.add(primaryOrbitMesh);

    // Part 5: Secondary outer reference ring
    const outerOrbitGeo = new THREE.TorusGeometry(2.8, 0.02, 12, 108);
    const outerOrbitMesh = new THREE.Mesh(outerOrbitGeo, slateRingMat);
    outerOrbitMesh.rotation.x = Math.PI * 0.56;
    outerOrbitMesh.rotation.z = 0.25;
    orrery.add(outerOrbitMesh);

    // Part 6: Pedestal compass ticks (instanced)
    const tickGeo = new THREE.BoxGeometry(0.03, 0.03, 0.14);
    const tickCount = 36;
    const ticks = new THREE.InstancedMesh(tickGeo, slateRingMat, tickCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < tickCount; i++) {
      const a = (i / tickCount) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * 2.8, 0, Math.sin(a) * 2.8);
      dummy.rotation.set(0, -a + Math.PI / 2, 0);
      dummy.updateMatrix();
      ticks.setMatrixAt(i, dummy.matrix);
    }
    ticks.computeBoundingSphere();
    outerOrbitMesh.add(ticks);

    // Parts 7-12: 6 Career Milestone Nodes on the primary trajectory
    const nodeGeo = new THREE.DodecahedronGeometry(0.16, 0);
    const nodeGroup = new THREE.Group();
    nodeGroup.rotation.copy(primaryOrbitMesh.rotation);
    orrery.add(nodeGroup);

    const nodes: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const mat = i === 0 ? warmHighlightMat.clone() : matteNavyMat.clone();
      const mesh = new THREE.Mesh(nodeGeo, mat);
      mesh.position.set(Math.cos(angle) * 2.15, Math.sin(angle) * 2.15, 0);
      nodeGroup.add(mesh);
      nodes.push(mesh);
    }

    // Grounded subtle contact base disc
    const baseGeo = new THREE.CylinderGeometry(1.7, 1.9, 0.05, 48);
    const baseMesh = new THREE.Mesh(baseGeo, matteNavyMat);
    baseMesh.position.y = -1.95;
    scene.add(baseMesh);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();
    const pointer = { x: 0, y: 0 };

    const handlePointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointer.y = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    container.addEventListener('pointermove', handlePointerMove, { passive: true });

    const handleResize = () => {
      if (!mountRef.current || disposed) return;
      const w = mountRef.current.clientWidth || 520;
      const h = mountRef.current.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      coreMesh.rotation.y += delta * 0.45;
      coreMesh.rotation.x = Math.sin(elapsed * 0.5) * 0.18;
      meridianMesh.rotation.y -= delta * 0.2;
      outerOrbitMesh.rotation.z += delta * 0.08;

      // Subtle pointer parallax damping
      orrery.rotation.y = THREE.MathUtils.damp(
        orrery.rotation.y,
        pointer.x * 0.35 + elapsed * 0.12,
        4,
        delta
      );
      orrery.rotation.x = THREE.MathUtils.damp(
        orrery.rotation.x,
        pointer.y * 0.16,
        4,
        delta
      );

      // Highlight active journey milestone node
      const idx = activeStepRef.current % nodes.length;
      nodes.forEach((n, i) => {
        const targetScale = i === idx ? 1.45 : 0.95;
        n.scale.setScalar(THREE.MathUtils.damp(n.scale.x, targetScale, 6, delta));
        const mat = n.material as THREE.MeshStandardMaterial;
        if (i === idx) {
          mat.color.setHex(0xf3b64b);
          mat.emissive.setHex(0x6b3f00);
          mat.emissiveIntensity = 0.55;
        } else {
          mat.color.setHex(0x52657c);
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      });

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      container.removeEventListener('pointermove', handlePointerMove);

      coreGeo.dispose();
      collarGeo.dispose();
      meridianGeo.dispose();
      primaryOrbitGeo.dispose();
      outerOrbitGeo.dispose();
      tickGeo.dispose();
      nodeGeo.dispose();
      baseGeo.dispose();
      brushedGoldMat.dispose();
      warmHighlightMat.dispose();
      matteNavyMat.dispose();
      slateRingMat.dispose();
      nodes.forEach((n) => (n.material as THREE.Material).dispose());
      envTex.dispose();
      renderer.dispose();
    };
  }, []);

  if (fallbackMode) {
    return (
      <div className="relative flex h-full min-h-[360px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-sidebar-line bg-sidebar p-8 text-sidebar-ink">
        <svg viewBox="0 0 360 280" className="h-60 w-full max-w-sm" aria-label="Career trajectory orbit">
          <ellipse cx="180" cy="140" rx="135" ry="62" fill="none" stroke="var(--cp-line-strong)" strokeWidth="1.5" opacity="0.45" />
          <ellipse cx="180" cy="140" rx="95" ry="42" fill="none" stroke="var(--cp-primary)" strokeWidth="2" strokeDasharray="6 4" />
          <circle cx="180" cy="140" r="24" fill="var(--cp-primary)" opacity="0.9" />
          <circle cx="180" cy="140" r="10" fill="var(--cp-sidebar)" />
          {MILESTONE_LABELS.map((label, i) => {
            const angle = (i / 6) * Math.PI * 2 - Math.PI / 2;
            const x = 180 + Math.cos(angle) * 135;
            const y = 140 + Math.sin(angle) * 62;
            const active = i === activeStep % 6;
            return (
              <g key={label}>
                <circle cx={x} cy={y} r={active ? 8 : 5} fill={active ? 'var(--cp-chart-secondary)' : 'var(--cp-sidebar-muted)'} />
                <text x={x} y={y + 20} textAnchor="middle" fill={active ? 'var(--cp-sidebar-ink)' : 'var(--cp-sidebar-muted)'} fontSize="10" fontWeight="600">
                  {label}
                </text>
              </g>
            );
          })}
        </svg>
        <p className="mt-2 text-xs text-sidebar-muted">
          Interactive 6-Stage Career Readiness Trajectory
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full min-h-[380px] w-full overflow-hidden rounded-2xl border border-sidebar-line bg-sidebar">
      <div ref={mountRef} className="h-full min-h-[380px] w-full" aria-label="Interactive 3D Career Trajectory Orrery" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between border-t border-sidebar-line bg-sidebar/95 px-5 py-3 text-xs text-sidebar-ink">
        <span className="font-medium text-indigo-300">
          Active Stage: {MILESTONE_LABELS[activeStep % MILESTONE_LABELS.length]}
        </span>
        <span className="text-sidebar-muted">Move pointer to inspect career orbit</span>
      </div>
    </div>
  );
}

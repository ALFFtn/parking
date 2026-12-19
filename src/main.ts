import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { SmartParkingScene, CarPhase } from './scene/parkingScene';
import { AppDashboard } from './ui/appDashboard';
import { LayerPanel } from './ui/layerPanel';
import { CarAndScannerHud } from './ui/carAndScannerHud';
import { GateCounterHud } from './ui/gateCounterHud';
import { DesignPage } from './ui/designPage';
import { EmoneyHud } from './ui/emoneyHud';
import { LayerId } from './types';

interface CameraPreset {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

const CAMERA_PRESETS: Record<string, CameraPreset> = {
  iso: {
    pos: new THREE.Vector3(-4, 28, 25),
    target: new THREE.Vector3(-2, 0, 0),
  },
  top: {
    pos: new THREE.Vector3(-2, 40, 0.01),
    target: new THREE.Vector3(-2, 0, 0),
  },
  entrance: {
    pos: new THREE.Vector3(-18, 9, -20),
    target: new THREE.Vector3(-12, 0.5, -10),
  },
  ev: {
    pos: new THREE.Vector3(-21, 7.5, 19.5),
    target: new THREE.Vector3(-13.6, 1.5, 12.8),
  },
  solar: {
    pos: new THREE.Vector3(-7.5, 11.5, 22.5),
    target: new THREE.Vector3(-13.6, 2.8, 13.0),
  },
};

async function bootstrap(): Promise<void> {
  // Halaman rancangan tidak bergantung pada WebGL/Rapier, jadi disiapkan lebih dulu
  new DesignPage();

  await RAPIER.init();

  const canvas = document.getElementById('three-canvas') as HTMLCanvasElement;
  const container = document.getElementById('viewport-container')!;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setSize(container.clientWidth, container.clientHeight);

  const camera = new THREE.PerspectiveCamera(
    45,
    container.clientWidth / container.clientHeight,
    0.1,
    180
  );
  camera.position.copy(CAMERA_PRESETS.iso.pos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.maxPolarAngle = Math.PI / 2 - 0.06;
  controls.minDistance = 8;
  controls.maxDistance = 65;
  controls.target.copy(CAMERA_PRESETS.iso.target);

  // Camera transition state
  let camAnim: {
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    t: number;
  } | null = null;

  let parkingScene!: SmartParkingScene;
  let layerPanel!: LayerPanel;

  const hud = new CarAndScannerHud({
    onAddSimulatedHour: (carId) => parkingScene.addSimulatedHour(carId),
    onRequestExitCar: (carId) => parkingScene.exitCarById(carId),
    onDeselectCar: () => parkingScene.selectCar(null),
  });

  const gateCounter = new GateCounterHud();

  const emoneyHud = new EmoneyHud({
    onTopUp: () => parkingScene.payment.resolveDecline('topup'),
    onOtherCard: () => parkingScene.payment.resolveDecline('othercard'),
    onUploadNow: () => parkingScene.payment.uploadNow(),
    onToggleOnline: (online) => parkingScene.payment.setOnline(online),
    onToggleLowBalance: () => parkingScene.payment.toggleNextLowBalance(),
    onToggleCardRemoved: () => parkingScene.payment.toggleNextCardRemoved(),
    onToggleNoEntry: () => parkingScene.payment.toggleNextNoEntry(),
  });

  const dashboard = new AppDashboard({
    onSpeedChange: (v) => parkingScene.setSpeedMultiplier(v),
    onSunChange: (v) => parkingScene.setSunIntensity(v),
    onAutoTelemetryChange: (v) => parkingScene.setAutoTelemetry(v),
    onPhysicsDebugChange: (v) => parkingScene.setPhysicsDebug(v),
  });

  parkingScene = new SmartParkingScene({
    onTelemetryChange: (snapshot) => {
      dashboard.updateTelemetry(snapshot);
    },
    onLogEvent: (msg) => {
      dashboard.pushLog(msg);
    },
    onAppSignalReceived: () => {
      dashboard.flashSignal();
    },
    onCarStateChange: (phase: CarPhase) => {
      if (phase === 'driving_in') {
        layerPanel.setCarButtonLabel('⏳ Melaju...');
        layerPanel.setAutoDemoRunning(true);
      } else if (phase === 'parked') {
        layerPanel.setCarButtonLabel('↩ Keluar EXIT');
        layerPanel.setAutoDemoRunning(false);
      } else if (phase === 'driving_out') {
        layerPanel.setCarButtonLabel('⏳ Keluar...');
      } else {
        layerPanel.setCarButtonLabel('▶ Jalan');
        layerPanel.setAutoDemoRunning(false);
      }
    },
    onPlateScan: (event) => {
      hud.showPlateScan(event);
    },
    onSelectedCarUpdate: (car) => {
      hud.showCarInspector(car);
    },
    onQueueCountChange: (count) => {
      layerPanel?.setQueueCount(count);
    },
    onGateCounterChange: (snapshot) => {
      gateCounter.update(snapshot);
    },
    onPaymentSession: (view) => {
      emoneyHud.showSession(view);
    },
    onEntrySession: (view) => {
      emoneyHud.showEntrySession(view);
    },
    onPaymentTerminal: (view) => {
      emoneyHud.updateTerminal(view);
    },
  });

  layerPanel = new LayerPanel({
    onTriggerLayer: (id: LayerId) => {
      switch (id) {
        case 'car': {
          const phase = parkingScene.getCarPhase();
          if (phase === 'parked') parkingScene.driveCarOut();
          else parkingScene.driveCarToSlot();
          break;
        }
        case 'gate':
          parkingScene.toggleGateManual();
          break;
        case 'slotLights':
          parkingScene.toggleTestSlotLight();
          break;
        case 'iotSensor':
          parkingScene.pingAllSensors();
          break;
        case 'gateway':
          parkingScene.sendGatewaySignal();
          break;
        case 'appLink':
          dashboard.flashSignal();
          parkingScene.emitTelemetry();
          dashboard.pushLog('Smart Park IoT App disinkronkan manual');
          break;
        case 'evCharging':
          parkingScene.pulseEvCharging();
          break;
        case 'solarPanel':
          parkingScene.pulseSolarSunlight();
          break;
      }
    },
    onToggleVisibility: (id: LayerId, visible: boolean) => {
      parkingScene.setLayerVisible(id, visible);
    },
    onElevationChange: (id: LayerId, yOffset: number) => {
      parkingScene.setLayerElevation(id, yOffset);
    },
    onRunAutoDemo: () => {
      parkingScene.resetAll();
      layerPanel.resetControls();
      parkingScene.driveCarToSlot('A6');
    },
    onResetAll: () => {
      parkingScene.selectCar(null);
      parkingScene.resetAll();
      layerPanel.resetControls();
    },
    onAddQueueCar: () => {
      parkingScene.addQueueCar(undefined, true);
    },
    onToggleUnlimited: (enabled) => {
      parkingScene.setUnlimitedMode(enabled);
    },
  });

  // Camera Preset buttons
  const presetBtns = document.querySelectorAll<HTMLButtonElement>('.camera-presets .chip-btn');
  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.cam ?? 'iso';
      const preset = CAMERA_PRESETS[key];
      if (!preset) return;
      presetBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      camAnim = {
        fromPos: camera.position.clone(),
        toPos: preset.pos.clone(),
        fromTarget: controls.target.clone(),
        toTarget: preset.target.clone(),
        t: 0,
      };
    });
  });

  // 3D Raycast clicking (click empty green slot, gate, sensor, gateway, EV, or solar panel)
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downPos = { x: 0, y: 0 };

  renderer.domElement.addEventListener('pointerdown', (e) => {
    downPos = { x: e.clientX, y: e.clientY };
  });

  renderer.domElement.addEventListener('pointerup', (e) => {
    const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    if (moved > 6) return; // ignore orbit drags

    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(parkingScene.getClickableMeshes(), false);
    if (hits.length > 0) {
      parkingScene.handleClick(hits[0].object);
    }
  });

  // Resize handler
  const onResize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w === 0 || h === 0) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  // Main Loop
  let prevTime = performance.now();
  function animate(now: number): void {
    requestAnimationFrame(animate);
    const dt = Math.min((now - prevTime) / 1000, 0.05);
    prevTime = now;

    if (camAnim) {
      camAnim.t = Math.min(1, camAnim.t + dt * 2.4);
      const ease = 1 - Math.pow(1 - camAnim.t, 3);
      camera.position.lerpVectors(camAnim.fromPos, camAnim.toPos, ease);
      controls.target.lerpVectors(camAnim.fromTarget, camAnim.toTarget, ease);
      if (camAnim.t >= 1) camAnim = null;
    }

    controls.update();
    parkingScene.update(dt);
    renderer.render(parkingScene.scene, camera);
  }

  requestAnimationFrame(animate);
}

bootstrap().catch((err) => {
  console.error('Failed to initialize Smart Parking simulation:', err);
});

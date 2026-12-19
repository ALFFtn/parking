import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { createCarMesh, CarMeshHandle } from './carFactory';
import {
  createBarrierStripeTexture,
  createGateBoardCanvas,
  createLightningSpriteTexture,
  drawSlotAvailabilityBoard,
  createSignTexture,
  createSolarPanelTexture,
  createWifiIconTexture,
  createPaymentReaderCanvas,
  drawPaymentReaderScreen,
} from './textures';
import {
  EmoneyExitTerminal,
  EntrySessionView,
  PaymentSessionView,
  ReaderVisualState,
  TerminalView,
} from '../payment/emoneyTerminal';

/** Tiang reader e-money (ENTRANCE atau EXIT) dengan layar dan LED */
interface PaymentReaderHandle {
  pos: THREE.Vector3;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  ledMat: THREE.MeshStandardMaterial;
  state: ReaderVisualState;
}
import {
  GateCounterEvent,
  GateCounterSnapshot,
  LayerId,
  ParkedCarInfo,
  SlotAvailability,
  PlateScanEvent,
  SlotConfig,
  SlotRuntimeState,
  TelemetrySnapshot,
  calculateParkingFee,
  formatRupiah,
  solarIrradiance,
  solarOutputKw,
} from '../types';

export const SLOT_CONFIGS: SlotConfig[] = [
  // Zone A Top Row (4 Available)
  { id: 'A1', zone: 'A', x: -16.8, z: -1.2, facingZ: -1, initiallyOccupied: false },
  { id: 'A2', zone: 'A', x: -14.0, z: -1.2, facingZ: -1, initiallyOccupied: false },
  { id: 'A3', zone: 'A', x: -11.2, z: -1.2, facingZ: -1, initiallyOccupied: false },
  { id: 'A4', zone: 'A', x: -8.4, z: -1.2, facingZ: -1, initiallyOccupied: false },
  // Zone A Bottom Row (2 Available, 2 Occupied)
  { id: 'A5', zone: 'A', x: -16.8, z: 3.8, facingZ: 1, initiallyOccupied: false },
  { id: 'A6', zone: 'A', x: -14.0, z: 3.8, facingZ: 1, initiallyOccupied: false },
  {
    id: 'A7',
    zone: 'A',
    x: -11.2,
    z: 3.8,
    facingZ: 1,
    initiallyOccupied: true,
    parkedColor: 0x2563eb,
    plate: 'B 2481 KZA',
    vehicleType: 'Sedan Biru',
    initialParkedSeconds: 5114, // ~1j 25m
  },
  {
    id: 'A8',
    zone: 'A',
    x: -8.4,
    z: 3.8,
    facingZ: 1,
    initiallyOccupied: true,
    parkedColor: 0x64748b,
    plate: 'D 1092 ABC',
    vehicleType: 'SUV Abu-Abu',
    initialParkedSeconds: 2540, // ~42m
  },

  // Zone B Top Row (3 Available)
  { id: 'B1', zone: 'B', x: 2.8, z: -1.2, facingZ: -1, initiallyOccupied: false },
  { id: 'B2', zone: 'B', x: 5.8, z: -1.2, facingZ: -1, initiallyOccupied: false },
  { id: 'B3', zone: 'B', x: 8.8, z: -1.2, facingZ: -1, initiallyOccupied: false },
  // Zone B Bottom Row (2 Occupied, 1 Available)
  {
    id: 'B4',
    zone: 'B',
    x: 2.8,
    z: 3.8,
    facingZ: 1,
    initiallyOccupied: true,
    parkedColor: 0x3b82f6,
    plate: 'B 8834 TUV',
    vehicleType: 'Hatchback',
    initialParkedSeconds: 7920, // 2j 12m
  },
  {
    id: 'B5',
    zone: 'B',
    x: 5.8,
    z: 3.8,
    facingZ: 1,
    initiallyOccupied: true,
    parkedColor: 0xeab308,
    plate: 'F 4412 RTY',
    vehicleType: 'Compact Kuning',
    initialParkedSeconds: 11100, // 3j 05m
  },
  { id: 'B6', zone: 'B', x: 8.8, z: 3.8, facingZ: 1, initiallyOccupied: false },
];

interface WifiRing {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  origin: THREE.Vector3;
}

interface DataPacket {
  mesh: THREE.Mesh;
  p0: THREE.Vector3;
  p1: THREE.Vector3;
  p2: THREE.Vector3;
  progress: number;
  speed: number;
  onArrive?: () => void;
}

interface SlotVisual {
  config: SlotConfig;
  state: SlotRuntimeState;
  padMesh: THREE.Mesh;
  padMat: THREE.MeshStandardMaterial;
  ledMesh: THREE.Mesh;
  ledMat: THREE.MeshStandardMaterial;
  sensorPos: THREE.Vector3;
  sensorCollider: RAPIER.Collider;
  wasInside: boolean;
  staticCar?: CarMeshHandle;
  staticCollider?: RAPIER.Collider;
  parkedCarId?: string;
}

interface QueuedCar {
  carId: string;
  plate: string;
  vehicleType: string;
  colorHex: number;
  mesh: CarMeshHandle;
  currentZ: number;
  targetSlotId?: string;
  /** Index bay EV tujuan (mobil listrik yang datang untuk mengisi daya) */
  evBayIdx?: number;
}

interface ActiveIncomingCar {
  carId: string;
  plate: string;
  vehicleType: string;
  mesh: CarMeshHandle;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  waypoints: WaypointStep[];
  waypointIdx: number;
  targetSlotId: string;
  evBayIdx?: number;
  wasInEntApp: boolean;
  wasInEntClr: boolean;
}

const QUEUE_VEHICLE_PRESETS = [
  { plate: 'B 3109 VXZ', vehicleType: 'Sedan Ungu', color: 0x8b5cf6 },
  { plate: 'B 5520 KLM', vehicleType: 'MPV Hijau', color: 0x10b981 },
  { plate: 'D 8810 ZXC', vehicleType: 'Crossover Oranye', color: 0xf97316 },
  { plate: 'B 4040 IOT', vehicleType: 'Sedan Cyan', color: 0x06b6d4 },
  { plate: 'F 9012 ABC', vehicleType: 'Hatchback Merah', color: 0xe11d48 },
];

const PLATE_REGIONS = ['B', 'D', 'F', 'L', 'AB', 'H', 'N'];
const PLATE_SUFFIXES = ['KZA', 'VXZ', 'KLM', 'ZXC', 'IOT', 'RTY', 'EVN', 'SMR', 'JKT', 'BDG', 'SBY'];
const CAR_COLORS: { type: string; color: number }[] = [
  { type: 'Sedan Ungu', color: 0x8b5cf6 },
  { type: 'MPV Hijau', color: 0x10b981 },
  { type: 'Crossover Oranye', color: 0xf97316 },
  { type: 'Sedan Cyan', color: 0x06b6d4 },
  { type: 'Hatchback Merah', color: 0xe11d48 },
  { type: 'SUV Biru', color: 0x2563eb },
  { type: 'Compact Emas', color: 0xeab308 },
  { type: 'Sedan Silver', color: 0x64748b },
];

function generateVehiclePreset(index: number): { plate: string; vehicleType: string; color: number } {
  if (index < QUEUE_VEHICLE_PRESETS.length) {
    return QUEUE_VEHICLE_PRESETS[index];
  }
  const region = PLATE_REGIONS[(index * 3) % PLATE_REGIONS.length];
  const num = 1000 + ((index * 1739 + 412) % 8999);
  const suffix = PLATE_SUFFIXES[(index * 5) % PLATE_SUFFIXES.length];
  const style = CAR_COLORS[index % CAR_COLORS.length];
  return {
    plate: `${region} ${num} ${suffix}`,
    vehicleType: style.type,
    color: style.color,
  };
}

interface WaypointStep {
  pos: THREE.Vector3;
  reverse?: boolean;
}

interface ActiveExitCar {
  carId: string;
  mesh: CarMeshHandle;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  waypoints: WaypointStep[];
  waypointIdx: number;
  slotId: string;
  isEV: boolean;
  evIndex?: number;
  wasInExitApp: boolean;
  wasInExitClr: boolean;
  vacatedSlot: boolean;
}

interface EvBayHandle {
  idx: number;
  bx: number;
  /** Mobil EV bawaan scene (ev_1 / ev_2), dipulihkan saat reset */
  evCar: CarMeshHandle;
  cable: THREE.Mesh;
  bolt: THREE.Sprite;
  battGroup: THREE.Group;
  occupied: boolean;
  /** Mobil yang sedang mengisi daya di bay ini */
  currentCarId: string | null;
  currentMesh: CarMeshHandle | null;
  /** true = moncong menghadap utara (mobil bawaan), false = masuk maju dari jalur */
  facingNorth: boolean;
  /** Mobil EV di antrian yang sudah dipesankan bay ini */
  reservedCarId: string | null;
  /** Hitung mundur kedatangan EV berikutnya setelah bay kosong */
  nextArrivalTimer: number;
  /** Jeda singkat di 100% sebelum mobil cabut kabel */
  fullHoldTimer: number;
}

const EV_CHARGE_RATES = [3.2, 2.5]; // % per detik per bay
const EV_FULL_HOLD_SECONDS = 2.5;
const EV_NEXT_ARRIVAL_SECONDS = 4.0;
const EV_ARRIVAL_PRESETS: { type: string; color: number }[] = [
  { type: 'EV Sedan', color: 0x0ea5e9 },
  { type: 'EV Crossover', color: 0x14b8a6 },
  { type: 'EV Hatchback', color: 0x84cc16 },
  { type: 'EV SUV', color: 0x10b981 },
  { type: 'EV Compact', color: 0x22d3ee },
];

function generateEvPreset(index: number): { plate: string; vehicleType: string; color: number } {
  const region = PLATE_REGIONS[(index * 2 + 1) % PLATE_REGIONS.length];
  const num = 1000 + ((index * 2311 + 731) % 8999);
  const style = EV_ARRIVAL_PRESETS[index % EV_ARRIVAL_PRESETS.length];
  return { plate: `${region} ${num} EV`, vehicleType: style.type, color: style.color };
}

export interface SceneCallbacks {
  onTelemetryChange: (snapshot: TelemetrySnapshot) => void;
  onLogEvent: (msg: string) => void;
  onAppSignalReceived: () => void;
  onCarStateChange: (phase: CarPhase) => void;
  onPlateScan: (event: PlateScanEvent) => void;
  onSelectedCarUpdate: (car: ParkedCarInfo | null) => void;
  onQueueCountChange: (count: number) => void;
  onGateCounterChange: (snapshot: GateCounterSnapshot) => void;
  onPaymentSession: (view: PaymentSessionView | null) => void;
  onEntrySession: (view: EntrySessionView | null) => void;
  onPaymentTerminal: (view: TerminalView) => void;
}

export type CarPhase = 'ready' | 'driving_in' | 'parked' | 'driving_out' | 'exited';

export class SmartParkingScene {
  public readonly scene: THREE.Scene;
  public readonly world: RAPIER.World;
  public readonly layerGroups: Record<LayerId, THREE.Group>;
  public readonly layerElevation: Record<LayerId, number> = {
    car: 0,
    gate: 0,
    slotLights: 0,
    iotSensor: 0,
    gateway: 0,
    appLink: 0,
    evCharging: 0,
    solarPanel: 0,
  };

  private callbacks: SceneCallbacks;
  private slotVisuals: SlotVisual[] = [];
  private clickableMeshes: THREE.Object3D[] = [];

  // Hero Car & Rapier body
  private heroCarMesh!: CarMeshHandle;
  private heroCarBody!: RAPIER.RigidBody;
  private heroCarCollider!: RAPIER.Collider;
  private carPhase: CarPhase = 'ready';
  private waypoints: WaypointStep[] = [];
  private waypointIdx = 0;
  private targetSlotId = 'A6';
  private speedMultiplier = 1.0;

  // Gates & Rapier gate colliders
  private entranceArmPivot!: THREE.Group;
  private exitArmPivot!: THREE.Group;
  private entranceGateOpen = false;
  private exitGateOpen = false;
  private entranceGateAngle = 0; // 0 = closed, ~1.35 = open
  private exitGateAngle = 0;
  private entranceGateCollider!: RAPIER.Collider;
  private exitGateCollider!: RAPIER.Collider;
  private entranceApproachSensor!: RAPIER.Collider;
  private exitApproachSensor!: RAPIER.Collider;
  private wasInEntApproach = false;
  private wasInExitApproach = false;
  private manualGateOverride = false;

  // E-money payment at the EXIT gate: a car waits at the reader until its tap is approved
  public payment!: EmoneyExitTerminal;
  private paymentHolds = new Set<string>(); // mobil yang ditahan di reader sampai lunas
  private exitPassIds = new Set<string>(); // mobil yang sudah lunas dan boleh lewat palang
  private exitLaneYielding = new Set<string>(); // mobil yang antre di belakang mobil yang sedang bayar
  private entryHolds = new Set<string>(); // mobil yang ditahan di reader ENTRANCE sampai tap masuk selesai
  private entryPassIds = new Set<string>(); // mobil yang sudah tap masuk dan boleh lewat palang
  private exitReader!: PaymentReaderHandle;
  private entryReader!: PaymentReaderHandle;

  // Gate entry/exit vehicle counter (counted when a car fully clears the gate sensor zone)
  private gateEnteredCount = 0;
  private gateExitedCount = 0;
  private gateBaselineInside = 0;
  private gateLastEvent: GateCounterEvent | null = null;

  // Driver-facing LED board at the Entrance gate: free slots, updated from real slot occupancy
  private slotBoardCanvas!: HTMLCanvasElement;
  private slotBoardTexture!: THREE.CanvasTexture;
  private slotBoardData: SlotAvailability | null = null;
  private slotBoardFlashTimer = 0;

  // IoT Sensors & Gateway
  private sensorNodes: { pos: THREE.Vector3; ledMat: THREE.MeshStandardMaterial }[] = [];
  private gatewayPos = new THREE.Vector3(4.2, 1.85, -8.6);
  private appTargetPos = new THREE.Vector3(21.5, 2.2, -2.5);
  private gatewayLedMat!: THREE.MeshStandardMaterial;
  private wifiRings: WifiRing[] = [];
  private dataPackets: DataPacket[] = [];
  private autoTelemetry = true;

  // EV Charging
  private evChargingActive = true;
  private evBatteries: [number, number] = [62, 78];
  private evBolts: THREE.Sprite[] = [];
  private evFillMeshes: THREE.Mesh[] = [];
  private evFillMats: THREE.MeshStandardMaterial[] = [];
  private evBays: EvBayHandle[] = [];
  private evArrivalCounter = 0;
  private activeExitCars: ActiveExitCar[] = [];

  // Entrance Queue & Multi-Car Entry
  private entranceQueue: QueuedCar[] = [];
  private activeIncomingCar: ActiveIncomingCar | null = null;
  private queueCounter = 0;
  private hasAutoSpawnedQueueAfterFirst = false;
  private autoDispatchQueue = false;
  private unlimitedMode = true;
  private queueDispatchTimer = 0;
  private autoExitTimer = 0;

  // Solar Panel & Sunlight
  private sunIntensity = 1.0;
  private sunSweepTime = 0;
  private sunBeams: THREE.Mesh[] = [];
  private solarShimmerMesh!: THREE.Mesh;
  private sunOrb!: THREE.Mesh;

  // Rapier Debug Wireframe
  private debugLines!: THREE.LineSegments;
  private showPhysicsDebug = false;

  // Clock & ANPR / Car Selection
  private elapsed = 0;
  private ambientPingTimer = 0;
  private carTickAccum = 0;
  private carRecords = new Map<string, { info: ParkedCarInfo; group: THREE.Group }>();
  private selectedCarId: string | null = null;
  private selectionRing!: THREE.Mesh;
  private entranceScanBeam!: THREE.Mesh;
  private exitScanBeam!: THREE.Mesh;
  private entranceScanTimer = 0;
  private exitScanTimer = 0;

  constructor(callbacks: SceneCallbacks) {
    this.callbacks = callbacks;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xeef3f7);
    this.scene.fog = new THREE.Fog(0xeef3f7, 45, 95);

    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

    this.layerGroups = {
      car: new THREE.Group(),
      gate: new THREE.Group(),
      slotLights: new THREE.Group(),
      iotSensor: new THREE.Group(),
      gateway: new THREE.Group(),
      appLink: new THREE.Group(),
      evCharging: new THREE.Group(),
      solarPanel: new THREE.Group(),
    };

    for (const key of Object.keys(this.layerGroups) as LayerId[]) {
      this.layerGroups[key].name = `layer_${key}`;
      this.scene.add(this.layerGroups[key]);
    }

    this.setupLights();
    this.buildStaticEnvironment();
    this.buildGates();
    this.buildSlots();
    this.buildIotSensors();
    this.buildGatewayAndAppLink();
    this.buildEvStation();
    this.buildSolarArray();
    this.buildHeroCar();
    this.buildSelectionRing();
    this.buildDebugWireframe();
    this.gateBaselineInside = this.computeBaselineInside();
    this.setupPaymentTerminal();
    this.registerParkedCards();
    this.ensureUnlimitedQueue(true);
    this.emitTelemetry();
    this.emitGateCounter();

    // Redraw the 3D slot board once web fonts are ready (canvas falls back to system fonts before that)
    document.fonts?.ready.then(() => this.redrawSlotBoard());
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.15);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xfffbeb, 1.55);
    dir.position.set(16, 28, -14);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.near = 2;
    dir.shadow.camera.far = 80;
    const d = 26;
    dir.shadow.camera.left = -d;
    dir.shadow.camera.right = d;
    dir.shadow.camera.top = d;
    dir.shadow.camera.bottom = -d;
    dir.shadow.bias = -0.0005;
    this.scene.add(dir);
  }

  private buildStaticEnvironment(): void {
    const envGroup = new THREE.Group();
    this.scene.add(envGroup);

    // Base ground (extended north for Entrance Queue)
    const groundGeo = new THREE.BoxGeometry(46, 0.4, 48);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.95,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.set(-1, -0.2, -5);
    ground.receiveShadow = true;
    envGroup.add(ground);

    // Rapier static ground collider
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(23, 0.2, 24).setTranslation(-1, -0.2, -5)
    );

    // Subtle decorative grass islands
    const grassMat = new THREE.MeshStandardMaterial({ color: 0xdcfce7, roughness: 0.9 });
    const lawnAreas: [number, number, number, number][] = [
      [-13, 1.3, 12.2, 0.9], // Zone A median
      [5.8, 1.3, 9.2, 0.9],  // Zone B median
      [15.5, 2.0, 6.2, 11.5], // East lawn
      [3.5, -13.4, 16.5, 4.8], // Freed top land repurposed into Eco Green Plaza
    ];
    for (const [x, z, w, h] of lawnAreas) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, h), grassMat);
      m.position.set(x, 0.04, z);
      m.receiveShadow = true;
      envGroup.add(m);
    }

    // Roads (warm light stone-beige matching reference diagram)
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0xe2dcd5,
      roughness: 0.88,
    });
    const addRoad = (x: number, z: number, w: number, h: number) => {
      const road = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, h), roadMat);
      road.position.set(x, 0.02, z);
      road.receiveShadow = true;
      envGroup.add(road);
    };

    // Entrance vertical road (extended north for waiting queue)
    addRoad(-13, -17.0, 4.4, 22.2);
    // Upper horizontal connector + Gateway road
    addRoad(1.0, -6.0, 32.4, 4.2);
    // Central spine road to Exit
    addRoad(-3.0, 5.5, 4.4, 24.5);
    // Lower horizontal aisle (EV & Zone B bottom)
    addRoad(-3.5, 8.5, 30.0, 4.0);

    // Dashed center lines
    const dashMat = new THREE.MeshBasicMaterial({ color: 0x64748b });
    const addDashedLine = (x1: number, z1: number, x2: number, z2: number) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const count = Math.floor(len / 1.4);
      const angle = Math.atan2(dx, dz);
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        const dash = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.65), dashMat);
        dash.position.set(x1 + dx * t, 0.05, z1 + dz * t);
        dash.rotation.y = angle;
        envGroup.add(dash);
      }
    };

    addDashedLine(-13, -27.5, -13, -6.2);
    addDashedLine(-12.6, -6, -3.2, -6);
    addDashedLine(-3, -5.8, -3, 17.2);
    addDashedLine(-2.5, -6, 15.8, -6);
    addDashedLine(-17.5, 8.5, 10.5, 8.5);

    // Decorative stylized trees (matching diagram left side & islands)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.75 });
    const treePositions: [number, number, number][] = [
      [-19.8, -4.5, 1.0],
      [-19.6, 1.5, 0.85],
      [-19.6, 11.2, 0.9],
      [-7.2, -7.9, 0.65],
      [-6.8, 12.6, 0.75],
      [15.2, 5.2, 1.1],
      // Eco Green Plaza trees in freed top land
      [-3.2, -14.2, 0.95],
      [0.8, -12.6, 0.85],
      [7.4, -14.0, 1.0],
      [10.4, -12.4, 0.8],
    ];
    for (const [tx, tz, s] of treePositions) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.22 * s, 1.0 * s, 8), trunkMat);
      trunk.position.y = 0.5 * s;
      trunk.castShadow = true;
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85 * s, 1), leafMat);
      crown.position.y = 1.45 * s;
      crown.castShadow = true;
      tree.add(trunk, crown);
      tree.position.set(tx, 0, tz);
      envGroup.add(tree);
    }

    // Section Labels on ground
    const addGroundLabel = (text: string, x: number, z: number, color: string, w = 4.2, h = 1.1) => {
      const tex = createSignTexture(text, {
        bg: 'rgba(255,255,255,0)',
        fg: color,
        fontSize: 44,
        width: 512,
        height: 128,
      });
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, 0.06, z);
      envGroup.add(mesh);
    };

    addGroundLabel('GREEN / AVAILABLE', -12.6, -3.7, '#15803d', 5.2, 1.0);
    addGroundLabel('GREEN / AVAILABLE', 5.8, -3.7, '#15803d', 5.2, 1.0);
    addGroundLabel('CHARGING', -13.5, 6.2, '#0f172a', 3.6, 0.9);
    addGroundLabel('ECO PLAZA · LAHAN EFISIEN', 4.0, -13.5, '#15803d', 6.8, 1.0);
  }

  private buildGates(): void {
    const stripeTex = createBarrierStripeTexture();
    const armMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.4 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.3 });

    const createGateAssembly = (
      x: number,
      z: number,
      label: string,
      borderColor: string
    ): { pivot: THREE.Group; collider: RAPIER.Collider } => {
      const gateGroup = new THREE.Group();
      gateGroup.position.set(x, 0, z);

      // Left & right posts
      const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.25, 0.45), postMat);
      leftPost.position.set(-2.35, 0.625, 0);
      leftPost.castShadow = true;

      const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.1, 0.45), postMat);
      rightPost.position.set(2.35, 0.55, 0);
      rightPost.castShadow = true;

      // Barrier arm pivot at left post
      const pivot = new THREE.Group();
      pivot.position.set(-2.15, 0.92, 0);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.14, 0.14), armMat);
      arm.position.set(2.15, 0, 0);
      arm.castShadow = true;
      pivot.add(arm);

      // Sign plaque
      const signTex = createSignTexture(label, {
        bg: '#ffffff',
        fg: '#0f172a',
        border: borderColor,
        fontSize: 66,
      });
      const signMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2.1, 0.65),
        new THREE.MeshBasicMaterial({ map: signTex })
      );
      signMesh.rotation.x = -Math.PI / 2;
      signMesh.position.set(0, 0.08, -0.95);

      gateGroup.add(leftPost, rightPost, pivot, signMesh);
      gateGroup.userData = { layer: 'gate', action: 'toggleGate' };
      this.clickableMeshes.push(leftPost, rightPost, arm);
      this.layerGroups.gate.add(gateGroup);

      // Rapier barrier collider (disabled/moved up when open)
      const collider = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(2.1, 0.5, 0.2).setTranslation(x, 0.7, z)
      );

      return { pivot, collider };
    };

    const ent = createGateAssembly(-13, -11, 'ENTRANCE', '#2563eb');
    this.entranceArmPivot = ent.pivot;
    this.entranceGateCollider = ent.collider;

    const ext = createGateAssembly(-3, 14.5, 'EXIT', '#dc2626');
    this.exitArmPivot = ext.pivot;
    this.exitGateCollider = ext.collider;

    // 3D ANPR Plate Scanner Cameras & Laser Scan Beams (Entrance & Exit)
    const createAnprScanner = (x: number, z: number, colorHex: number): THREE.Mesh => {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.08, 2.2, 10),
        postMat
      );
      post.position.set(x + 2.5, 1.1, z);
      post.castShadow = true;

      const cam = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.22, 0.45),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 })
      );
      cam.position.set(x + 2.3, 2.15, z);
      cam.rotation.y = 0.45;

      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.07, 0.1, 12),
        new THREE.MeshStandardMaterial({ color: colorHex, emissive: colorHex, emissiveIntensity: 1.5 })
      );
      lens.rotation.x = Math.PI / 2;
      lens.position.set(x + 2.12, 2.13, z + 0.12);

      const beam = new THREE.Mesh(
        new THREE.PlaneGeometry(3.8, 1.6),
        new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      beam.position.set(x, 0.85, z);
      this.layerGroups.gate.add(post, cam, lens, beam);
      return beam;
    };

    this.entranceScanBeam = createAnprScanner(-13, -12.9, 0x38bdf8);
    this.exitScanBeam = createAnprScanner(-3, 12.6, 0xf87171);

    this.buildSlotAvailabilityBoard(postMat);
    // Reader e-money di sisi pengemudi (setir kanan = sisi -X saat melaju ke +Z)
    this.entryReader = this.buildPaymentReader(postMat, new THREE.Vector3(-14.75, 1.35, -15.6), 'TAP MASUK', '#2563eb');
    this.exitReader = this.buildPaymentReader(postMat, new THREE.Vector3(-4.75, 1.35, 9.9), 'TAP E-MONEY', '#f59e0b');

    // Rapier Gate Passage Zone Sensors (open on approach, close IMMEDIATELY once rear bumper clears gate!)
    // Entrance Gate is at Z = -11.0; Zone covers Z = -14.1 .. -10.7
    this.entranceApproachSensor = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(1.8, 0.8, 1.7).setTranslation(-13, 0.6, -12.4).setSensor(true)
    );
    // Exit Gate is at Z = +14.5; Zone covers Z = +11.3 .. +14.8
    this.exitApproachSensor = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(1.8, 0.8, 1.75).setTranslation(-3, 0.6, 13.05).setSensor(true)
    );
  }

  // LED "SLOT KOSONG" board for drivers, standing beside the Entrance gate (readable from both sides)
  private buildSlotAvailabilityBoard(postMat: THREE.Material): void {
    const board = new THREE.Group();
    board.position.set(-17.7, 0, -11.4);

    for (const px of [-1.15, 1.15]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.55, 10), postMat);
      post.position.set(px, 1.275, 0);
      post.castShadow = true;
      board.add(post);
    }

    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(2.75, 1.6, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 })
    );
    housing.position.set(0, 2.35, 0);
    housing.castShadow = true;
    board.add(housing);

    this.slotBoardCanvas = createGateBoardCanvas();
    this.slotBoardTexture = new THREE.CanvasTexture(this.slotBoardCanvas);
    this.slotBoardTexture.colorSpace = THREE.SRGBColorSpace;
    this.slotBoardTexture.anisotropy = 4;

    const screenMat = new THREE.MeshBasicMaterial({ map: this.slotBoardTexture });
    const screenGeo = new THREE.PlaneGeometry(2.6, 1.4625);

    // Front face looks toward approaching cars (-Z), back face toward the lot (+Z)
    const front = new THREE.Mesh(screenGeo, screenMat);
    front.rotation.y = Math.PI;
    front.position.set(0, 2.35, -0.075);
    const back = new THREE.Mesh(screenGeo, screenMat);
    back.position.set(0, 2.35, 0.075);
    board.add(front, back);

    this.layerGroups.gate.add(board);
  }

  private exitSensorPos(): THREE.Vector3 {
    return this.sensorNodes[1]?.pos ?? new THREE.Vector3(0.5, 1.35, 14.5);
  }

  private computeBaselineInside(): number {
    const parkedInSlots = SLOT_CONFIGS.filter((c) => c.initiallyOccupied).length;
    return parkedInSlots + this.evBays.length;
  }

  private getGateCounterSnapshot(): GateCounterSnapshot {
    return {
      entered: this.gateEnteredCount,
      exited: this.gateExitedCount,
      inside: Math.max(0, this.gateBaselineInside + this.gateEnteredCount - this.gateExitedCount),
      lastEvent: this.gateLastEvent ? { ...this.gateLastEvent } : null,
    };
  }

  private redrawSlotBoard(): void {
    if (!this.slotBoardCanvas || !this.slotBoardData) return;
    drawSlotAvailabilityBoard(this.slotBoardCanvas, this.slotBoardData, this.slotBoardFlashTimer > 0);
    this.slotBoardTexture.needsUpdate = true;
  }

  private updateSlotBoard(data: SlotAvailability): void {
    const prev = this.slotBoardData;
    const changed =
      !prev ||
      prev.available !== data.available ||
      prev.zoneAAvail !== data.zoneAAvail ||
      prev.zoneBAvail !== data.zoneBAvail ||
      prev.evAvail !== data.evAvail;
    if (!changed) return;
    if (prev && prev.available !== data.available) this.slotBoardFlashTimer = 0.9;
    this.slotBoardData = { ...data };
    this.redrawSlotBoard();
  }

  private updateSlotBoardFlash(dt: number): void {
    if (this.slotBoardFlashTimer <= 0) return;
    this.slotBoardFlashTimer = Math.max(0, this.slotBoardFlashTimer - dt);
    if (this.slotBoardFlashTimer === 0) this.redrawSlotBoard();
  }

  private emitGateCounter(): void {
    this.callbacks.onGateCounterChange(this.getGateCounterSnapshot());
  }

  private recordGatePass(direction: 'IN' | 'OUT', plate: string): void {
    if (direction === 'IN') this.gateEnteredCount++;
    else this.gateExitedCount++;
    this.gateLastEvent = { direction, plate, timestamp: this.formatNowTime() };
    this.emitGateCounter();

    const snap = this.getGateCounterSnapshot();
    this.callbacks.onLogEvent(
      direction === 'IN'
        ? `Gate Counter: MASUK +1 (${plate}) · Total masuk ${snap.entered} · Di dalam ${snap.inside}`
        : `Gate Counter: KELUAR +1 (${plate}) · Total keluar ${snap.exited} · Di dalam ${snap.inside}`
    );
  }

  // ------------------------------------------------------------------ E-money EXIT payment

  private setupPaymentTerminal(): void {
    this.payment = new EmoneyExitTerminal({
      onSession: (view) => this.callbacks.onPaymentSession(view),
      onTerminal: (view) => this.callbacks.onPaymentTerminal(view),
      onLog: (msg) => this.callbacks.onLogEvent(msg),
      onGateDecision: (carId, approved) => {
        if (!approved) return; // saldo kurang: mobil tetap ditahan, palang tetap tertutup
        this.paymentHolds.delete(carId);
        this.exitPassIds.add(carId);
        this.exitGateOpen = true;
      },
      onReaderDisplay: (state, line1, line2) => this.setReaderDisplay(this.exitReader, state, line1, line2),
      onEntrySession: (view) => this.callbacks.onEntrySession(view),
      onEntryDecision: (carId) => {
        this.entryHolds.delete(carId);
        this.entryPassIds.add(carId);
        if (!this.manualGateOverride) this.entranceGateOpen = true;
      },
      onEntryReaderDisplay: (state, line1, line2) =>
        this.setReaderDisplay(this.entryReader, state, line1, line2),
      onUpload: (_count, deliver) => {
        // Reader EXIT -> gateway (LAN/MQTT) -> server operator & bank acquirer
        const from = this.exitReader.pos.clone().setY(1.9);
        this.spawnPacket(from, this.gatewayPos, 0xf59e0b, 1.5, () => {
          this.spawnPacket(this.gatewayPos, this.appTargetPos, 0x16a34a, 1.3, deliver);
        });
      },
    });
  }

  /** Mobil berhenti di reader EXIT; tarif dihitung dari jam masuk yang tersimpan di kartu. */
  private requestExitPayment(carId: string, info: ParkedCarInfo): void {
    if (this.paymentHolds.has(carId) || this.exitPassIds.has(carId)) return;
    this.paymentHolds.add(carId);
    // Cadangan dari log kamera ANPR ENTRANCE, dipakai jika kartu tidak punya data masuk
    const anprEntryMs =
      info.entryTimestamp && info.entryTimestamp !== '--:--:--'
        ? Date.now() - info.parkedSeconds * 1000
        : null;
    this.payment.requestPayment({
      carId,
      plate: info.plate,
      isEV: info.isEV,
      chargingKwh: info.chargingKwh,
      anprEntryMs,
    });
  }

  /** Mobil berhenti di reader ENTRANCE untuk tap masuk. */
  private requestEntryTap(carId: string, plate: string): void {
    if (this.entryHolds.has(carId) || this.entryPassIds.has(carId)) return;
    this.entryHolds.add(carId);
    this.payment.requestEntry({ carId, plate });
  }

  /** Mobil sudah melewati palang ENTRANCE. */
  private releaseEntryPass(carId: string): void {
    this.entryPassIds.delete(carId);
    this.entryHolds.delete(carId);
  }

  /** Mobil yang sudah parkir sejak awal simulasi dianggap sudah tap masuk. */
  private registerParkedCards(): void {
    for (const [carId, rec] of this.carRecords) {
      if (rec.info.status === 'parked') {
        this.payment.registerParkedCard(carId, rec.info.plate, rec.info.parkedSeconds);
      }
    }
  }

  /** Mobil yang sudah lunas melewati palang: palang turun jika tidak ada mobil lunas lain. */
  private releaseExitPass(carId: string): void {
    this.exitPassIds.delete(carId);
    this.paymentHolds.delete(carId);
    this.exitGateOpen = this.exitPassIds.size > 0;
  }

  private isHeldAtGate(carId: string): boolean {
    if (this.entryHolds.has(carId)) return true;
    // Sudah tap masuk: tunggu sebentar sampai palang ENTRANCE cukup terangkat
    if (this.entryPassIds.has(carId) && this.entranceGateOpen && this.entranceGateAngle < 0.9) return true;
    if (this.paymentHolds.has(carId) || this.exitLaneYielding.has(carId)) return true;
    // Sudah lunas: tunggu sebentar sampai palang cukup terangkat
    return this.exitPassIds.has(carId) && this.exitGateAngle < 0.9;
  }

  /**
   * Mobil yang menuju EXIT berhenti jika di depannya (searah tujuan waypoint) ada mobil
   * yang sedang bayar atau ikut antre, supaya tidak menabrak mobil di reader.
   */
  private updateExitLaneQueue(): void {
    const movers: { id: string; pos: RAPIER.Vector; target: THREE.Vector3 }[] = [];
    if (this.carPhase === 'driving_out' && this.waypointIdx < this.waypoints.length) {
      movers.push({
        id: 'hero',
        pos: this.heroCarBody.translation(),
        target: this.waypoints[this.waypointIdx].pos,
      });
    }
    for (const ec of this.activeExitCars) {
      if (ec.waypointIdx >= ec.waypoints.length) continue;
      movers.push({ id: ec.carId, pos: ec.body.translation(), target: ec.waypoints[ec.waypointIdx].pos });
    }

    const stopped = new Map<string, RAPIER.Vector>();
    for (const m of movers) {
      if (this.paymentHolds.has(m.id)) stopped.set(m.id, m.pos);
    }
    if (stopped.size === 0) {
      this.exitLaneYielding.clear();
      return;
    }

    const next = new Set<string>();
    // Beberapa putaran supaya antrean merambat ke belakang (mobil ke-3 berhenti di belakang mobil ke-2)
    for (let pass = 0; pass < 4; pass++) {
      let changed = false;
      for (const m of movers) {
        if (stopped.has(m.id)) continue;
        const tx = m.target.x - m.pos.x;
        const tz = m.target.z - m.pos.z;
        const tl = Math.hypot(tx, tz);
        if (tl < 0.01) continue;
        for (const p of stopped.values()) {
          const dx = p.x - m.pos.x;
          const dz = p.z - m.pos.z;
          const d = Math.hypot(dx, dz);
          if (d > 5.2 || d < 0.01) continue;
          const dot = (dx * tx + dz * tz) / (d * tl);
          if (dot > 0.35) {
            next.add(m.id);
            stopped.set(m.id, m.pos);
            changed = true;
            break;
          }
        }
      }
      if (!changed) break;
    }
    this.exitLaneYielding = next;
  }

  private buildPaymentReader(
    postMat: THREE.Material,
    pos: THREE.Vector3,
    signText: string,
    signColor: string
  ): PaymentReaderHandle {
    const g = new THREE.Group();
    g.position.set(pos.x, 0, pos.z);

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), postMat);
    base.position.set(0, 0.06, 0);
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.05, 0.22), postMat);
    pole.position.set(0, 0.6, 0);
    pole.castShadow = true;

    // Kepala reader miring ke arah jendela pengemudi (+X)
    const head = new THREE.Group();
    head.position.set(0.08, 1.3, 0);
    head.rotation.z = 0.28;
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.62, 0.78),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.3 })
    );
    housing.castShadow = true;

    const canvas = createPaymentReaderCanvas();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.7, 0.48),
      new THREE.MeshBasicMaterial({ map: texture })
    );
    screen.rotation.y = Math.PI / 2;
    screen.position.set(0.085, 0.04, 0);

    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.8,
    });
    const tapPad = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.5), ledMat);
    tapPad.position.set(0.09, -0.26, 0);

    head.add(housing, screen, tapPad);

    const signTex = createSignTexture(signText, {
      bg: '#ffffff',
      fg: '#0f172a',
      border: signColor,
      fontSize: 52,
    });
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.42),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    sign.rotation.x = -Math.PI / 2;
    sign.position.set(0.55, 0.08, 0);
    sign.rotation.z = Math.PI / 2;

    g.add(base, pole, head, sign);
    this.layerGroups.gate.add(g);
    return { pos: pos.clone(), canvas, texture, ledMat, state: 'idle' };
  }

  private setReaderDisplay(
    reader: PaymentReaderHandle | undefined,
    state: ReaderVisualState,
    line1: string,
    line2: string
  ): void {
    if (!reader) return;
    reader.state = state;
    drawPaymentReaderScreen(reader.canvas, state, line1, line2, reader === this.entryReader ? 'ENTRANCE-01' : 'EXIT-01');
    reader.texture.needsUpdate = true;
    const color = {
      idle: 0x38bdf8,
      wait: 0xfacc15,
      busy: 0xa78bfa,
      ok: 0x22c55e,
      fail: 0xef4444,
    }[state];
    reader.ledMat.color.setHex(color);
    reader.ledMat.emissive.setHex(color);
    if (state === 'busy' || state === 'ok' || state === 'fail') {
      this.spawnWifiPing(reader.pos, color, 0.25);
    }
  }

  private updateReaderLed(): void {
    for (const reader of [this.entryReader, this.exitReader]) {
      if (!reader) continue;
      const s = reader.state;
      const speed = s === 'wait' ? 6 : s === 'busy' ? 14 : s === 'fail' ? 9 : 2;
      reader.ledMat.emissiveIntensity = 0.7 + 0.8 * Math.abs(Math.sin(this.elapsed * speed));
    }
  }

  private resetGateCounter(): void {
    this.gateEnteredCount = 0;
    this.gateExitedCount = 0;
    this.gateLastEvent = null;
    this.gateBaselineInside = this.computeBaselineInside();
    this.emitGateCounter();
  }

  private buildSlots(): void {
    const padGeo = new THREE.BoxGeometry(2.25, 0.06, 3.9);
    const ledGeo = new THREE.SphereGeometry(0.18, 14, 14);
    const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 0.7, 10);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 });

    for (const cfg of SLOT_CONFIGS) {
      const isOcc = cfg.initiallyOccupied;
      const color = isOcc ? 0xef4444 : 0x22c55e;

      // Slot floor pad (belongs to slotLights layer so user can toggle/lift slot lights)
      const padMat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.55,
        emissive: color,
        emissiveIntensity: 0.14,
      });
      const padMesh = new THREE.Mesh(padGeo, padMat);
      padMesh.position.set(cfg.x, 0.05, cfg.z);
      padMesh.receiveShadow = true;
      padMesh.userData = { layer: 'slotLights', slotId: cfg.id };
      this.clickableMeshes.push(padMesh);
      this.layerGroups.slotLights.add(padMesh);

      // LED indicator bollard at inner end of slot
      const ledOffsetZ = cfg.facingZ > 0 ? -2.2 : 2.2;
      const sensorPos = new THREE.Vector3(cfg.x, 0.82, cfg.z + ledOffsetZ);

      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(sensorPos.x, 0.35, sensorPos.z);
      pole.castShadow = true;
      this.layerGroups.slotLights.add(pole);

      const ledMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      });
      const ledMesh = new THREE.Mesh(ledGeo, ledMat);
      ledMesh.position.copy(sensorPos);
      ledMesh.userData = { layer: 'slotLights', slotId: cfg.id };
      this.clickableMeshes.push(ledMesh);
      this.layerGroups.slotLights.add(ledMesh);

      // Rapier sensor collider inside the slot
      const sensorCollider = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.85, 0.7, 1.35)
          .setTranslation(cfg.x, 0.6, cfg.z)
          .setSensor(true)
      );

      // Static parked cars for initially occupied slots
      let staticCar: CarMeshHandle | undefined;
      let staticCollider: RAPIER.Collider | undefined;
      let parkedCarId: string | undefined;
      if (isOcc) {
        const plate = cfg.plate ?? `B ${1000 + cfg.id.charCodeAt(1)} XYZ`;
        const vehicleType = cfg.vehicleType ?? 'Sedan';
        const parked = createCarMesh(cfg.parkedColor ?? 0x3b82f6, false, plate);
        parked.group.position.set(cfg.x, 0, cfg.z);
        parked.group.rotation.y = cfg.facingZ > 0 ? Math.PI : 0;
        const carId = `parked_${cfg.id}`;
        parkedCarId = carId;
        parked.group.userData = { carId };
        for (const p of parked.clickableParts) {
          p.userData = { carId };
          this.clickableMeshes.push(p);
        }
        this.scene.add(parked.group);
        staticCar = parked;

        const initialSec = cfg.initialParkedSeconds ?? 3600;
        this.carRecords.set(carId, {
          info: {
            carId,
            plate,
            vehicleType,
            slotId: cfg.id,
            isEV: false,
            status: 'parked',
            parkedSeconds: initialSec,
            entryTimestamp: this.computePastTimestamp(initialSec),
            chargingKwh: 0,
          },
          group: parked.group,
        });

        // Physics collider so Hero Car respects parked cars
        staticCollider = this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.85, 0.65, 1.7).setTranslation(cfg.x, 0.65, cfg.z)
        );
      }

      this.slotVisuals.push({
        config: cfg,
        state: {
          id: cfg.id,
          zone: cfg.zone,
          occupied: isOcc,
          lightOverride: null,
        },
        padMesh,
        padMat,
        ledMesh,
        ledMat,
        sensorPos,
        sensorCollider,
        wasInside: false,
        staticCar,
        staticCollider,
        parkedCarId,
      });
    }
  }

  private buildIotSensors(): void {
    const wifiTex = createWifiIconTexture();
    const boxMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 });

    const createSensorTower = (x: number, z: number, labelText?: string) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);

      const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.15, 0.65), boxMat);
      base.position.y = 0.58;
      base.castShadow = true;

      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.42, 0.08), trimMat);
      screen.position.set(0, 0.75, 0.32);

      const ledMat = new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x0284c7,
        emissiveIntensity: 1.3,
      });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), ledMat);
      dome.position.y = 1.32;

      const wifiSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: wifiTex, transparent: true })
      );
      wifiSprite.position.set(0, 2.05, 0);
      wifiSprite.scale.set(1.25, 1.25, 1);

      g.add(base, screen, dome, wifiSprite);

      if (labelText) {
        const tex = createSignTexture(labelText, {
          bg: '#ffffff',
          fg: '#0f172a',
          border: '#0ea5e9',
          fontSize: 52,
        });
        const lbl = new THREE.Mesh(
          new THREE.PlaneGeometry(2.2, 0.68),
          new THREE.MeshBasicMaterial({ map: tex })
        );
        lbl.rotation.x = -Math.PI / 2;
        lbl.position.set(0, 0.08, 1.1);
        g.add(lbl);
      }

      base.userData = { layer: 'iotSensor' };
      this.clickableMeshes.push(base, dome);
      this.layerGroups.iotSensor.add(g);
      this.sensorNodes.push({
        pos: new THREE.Vector3(x, 1.35, z),
        ledMat,
      });
    };

    // Index 0: Entrance gate sensor · Index 1: Exit gate sensor (mirrors the entrance layout,
    // right of the barrier and behind the ANPR camera so it never blocks the lane)
    createSensorTower(-9.5, -11.0, 'IOT SENSOR');
    createSensorTower(0.5, 14.5, 'IOT SENSOR');
  }

  private buildGatewayAndAppLink(): void {
    const hub = new THREE.Group();
    hub.position.set(4.2, 0, -8.6);

    const cabinet = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 1.4, 1.1),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 })
    );
    cabinet.position.y = 0.7;
    cabinet.castShadow = true;

    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.7, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25 })
    );
    screen.position.set(0, 0.75, 0.56);

    this.gatewayLedMat = new THREE.MeshStandardMaterial({
      color: 0x6366f1,
      emissive: 0x4f46e5,
      emissiveIntensity: 1.5,
    });

    // Dual antennas
    for (const ax of [-0.65, 0.65]) {
      const ant = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.06, 0.9, 10),
        new THREE.MeshStandardMaterial({ color: 0x334155 })
      );
      ant.position.set(ax, 1.85, 0);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), this.gatewayLedMat);
      tip.position.set(ax, 2.32, 0);
      hub.add(ant, tip);
    }

    const labelTex = createSignTexture('IOT GATEWAY / CONTROL HUB', {
      bg: '#ffffff',
      fg: '#1e1b4b',
      border: '#6366f1',
      fontSize: 34,
      width: 640,
      height: 140,
    });
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 0.8),
      new THREE.MeshBasicMaterial({ map: labelTex })
    );
    label.rotation.x = -Math.PI / 2;
    label.position.set(0, 0.08, 1.25);

    hub.add(cabinet, screen, label);
    cabinet.userData = { layer: 'gateway' };
    this.clickableMeshes.push(cabinet);
    this.layerGroups.gateway.add(hub);

    // Dotted link guide line from Gateway -> right edge toward Smart Park IoT App
    const curve = new THREE.QuadraticBezierCurve3(
      this.gatewayPos.clone(),
      new THREE.Vector3(13.5, 4.8, -5.5),
      this.appTargetPos.clone()
    );
    const pts = curve.getPoints(36);
    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const lineMat = new THREE.LineDashedMaterial({
      color: 0x6366f1,
      dashSize: 0.45,
      gapSize: 0.3,
      transparent: true,
      opacity: 0.45,
    });
    const line = new THREE.Line(lineGeo, lineMat);
    line.computeLineDistances();
    this.layerGroups.appLink.add(line);
  }

  private buildEvStation(): void {
    const boltTex = createLightningSpriteTexture();
    const bayPositions = [-15.4, -11.8];
    const evColors = [0x14b8a6, 0x84cc16]; // Teal + Lime green EVs matching diagram

    // Bay surface
    const stationPad = new THREE.Mesh(
      new THREE.BoxGeometry(8.2, 0.05, 5.2),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85 })
    );
    stationPad.position.set(-13.6, 0.03, 13.0);
    stationPad.receiveShadow = true;
    this.layerGroups.evCharging.add(stationPad);

    const signTex = createSignTexture('EV CHARGING STATION', {
      bg: '#ffffff',
      fg: '#0f766e',
      border: '#14b8a6',
      fontSize: 40,
      width: 560,
    });
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 0.9),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    sign.rotation.x = -Math.PI / 2;
    sign.position.set(-18.5, 0.08, 13.0);
    this.layerGroups.evCharging.add(sign);

    bayPositions.forEach((bx, idx) => {
      // Bay outline
      const bayPad = new THREE.Mesh(
        new THREE.BoxGeometry(2.5, 0.06, 4.2),
        new THREE.MeshStandardMaterial({
          color: 0xccfbf1,
          roughness: 0.7,
        })
      );
      bayPad.position.set(bx, 0.05, 13.2);
      bayPad.receiveShadow = true;
      this.layerGroups.evCharging.add(bayPad);

      // Charger Pedestal (positioned cleanly clear of EV exit lane)
      const charger = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 1.35, 0.45),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35 })
      );
      charger.position.set(bx - 1.18, 0.68, 11.2);
      charger.castShadow = true;
      charger.userData = { layer: 'evCharging' };
      this.clickableMeshes.push(charger);
      this.layerGroups.evCharging.add(charger);

      // Charging cable curve from pedestal to car
      const cableCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(bx - 1.18, 1.0, 11.4),
        new THREE.Vector3(bx - 1.32, 0.55, 12.2),
        new THREE.Vector3(bx - 0.72, 0.65, 12.7)
      );
      const cable = new THREE.Mesh(
        new THREE.TubeGeometry(cableCurve, 16, 0.045, 8, false),
        new THREE.MeshStandardMaterial({ color: 0x14b8a6, emissive: 0x0d9488, emissiveIntensity: 0.5 })
      );
      this.layerGroups.evCharging.add(cable);

      // EV Car parked
      const evPlate = idx === 0 ? 'B 1001 EV' : 'B 2024 EV';
      const evCar = createCarMesh(evColors[idx], true, evPlate);
      evCar.group.position.set(bx, 0, 13.3);
      evCar.group.rotation.y = Math.PI;
      const evCarId = `ev_${idx + 1}`;
      evCar.group.userData = { carId: evCarId };
      for (const p of evCar.clickableParts) {
        p.userData = { carId: evCarId };
        this.clickableMeshes.push(p);
      }
      this.layerGroups.evCharging.add(evCar.group);

      const evInitialSec = idx === 0 ? 2760 : 4080;
      this.carRecords.set(evCarId, {
        info: {
          carId: evCarId,
          plate: evPlate,
          vehicleType: idx === 0 ? 'EV Crossover' : 'EV Hatchback',
          slotId: `EV${idx + 1}`,
          isEV: true,
          status: 'parked',
          parkedSeconds: evInitialSec,
          entryTimestamp: this.computePastTimestamp(evInitialSec),
          chargingKwh: idx === 0 ? 11.4 : 15.8,
        },
        group: evCar.group,
      });

      // Floating blinking lightning sprite (above Solar Carport roof)
      const bolt = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: boltTex, transparent: true })
      );
      bolt.position.set(bx, 4.35, 12.2);
      bolt.scale.set(1.05, 1.05, 1);
      this.layerGroups.evCharging.add(bolt);
      this.evBolts.push(bolt);

      // 3D Battery Frame + Fill Bar floating above EV Carport
      const battGroup = new THREE.Group();
      battGroup.position.set(bx, 4.35, 13.7);

      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.52, 0.16),
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          transparent: true,
          opacity: 0.8,
        })
      );
      const tip = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.24, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x334155 })
      );
      tip.position.set(0.63, 0, 0);

      const fillMat = new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        emissive: 0x16a34a,
        emissiveIntensity: 1.0,
      });
      const fill = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.36, 0.19), fillMat);
      battGroup.add(frame, tip, fill);
      this.layerGroups.evCharging.add(battGroup);

      this.evFillMeshes.push(fill);
      this.evFillMats.push(fillMat);
      this.evBays.push({
        idx,
        bx,
        evCar,
        cable,
        bolt,
        battGroup,
        occupied: true,
        currentCarId: evCarId,
        currentMesh: evCar,
        facingNorth: true,
        reservedCarId: null,
        nextArrivalTimer: 0,
        fullHoldTimer: 0,
      });
    });
  }

  private buildSolarArray(): void {
    const solarTex = createSolarPanelTexture();
    const panelMat = new THREE.MeshStandardMaterial({
      map: solarTex,
      roughness: 0.18,
      metalness: 0.55,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.16,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.6,
      roughness: 0.35,
    });
    const footingMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7 });

    // Carport Structural Pillars over the EV Charging Station (clear of both EV bays)
    const pillarXs = [-17.3, -13.6, -9.9];
    const pillarZs = [11.0, 15.2];
    for (const px of pillarXs) {
      for (const pz of pillarZs) {
        const footing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.42), footingMat);
        footing.position.set(px, 0.09, pz);
        footing.receiveShadow = true;

        const colHeight = pz < 13 ? 3.45 : 2.95; // sloped front-high to back-low canopy
        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.13, colHeight, 12),
          steelMat
        );
        pillar.position.set(px, colHeight / 2, pz);
        pillar.castShadow = true;
        this.layerGroups.solarPanel.add(footing, pillar);
      }
    }

    // Longitudinal & Transverse Carport Roof Beams
    for (const px of pillarXs) {
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 4.7), steelMat);
      rafter.position.set(px, 3.22, 13.1);
      rafter.rotation.x = 0.12;
      rafter.castShadow = true;
      this.layerGroups.solarPanel.add(rafter);
    }
    for (const pz of [11.3, 13.1, 14.9]) {
      const yBeam = pz < 12 ? 3.44 : pz < 14 ? 3.22 : 3.0;
      const purlin = new THREE.Mesh(new THREE.BoxGeometry(8.1, 0.12, 0.14), steelMat);
      purlin.position.set(-13.6, yBeam, pz);
      purlin.castShadow = true;
      this.layerGroups.solarPanel.add(purlin);
    }

    // 2 rows x 4 columns Solar Panel Canopy forming the EV Carport roof
    const rows = [12.05, 14.15];
    const cols = [-16.6, -14.6, -12.6, -10.6];

    for (const rz of rows) {
      const panelY = rz < 13 ? 3.46 : 3.21;
      for (const cx of cols) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.08, 1.92), panelMat);
        panel.position.set(cx, panelY, rz);
        panel.rotation.x = 0.12; // angled for optimal sun + clean 3D visibility
        panel.castShadow = true;
        panel.receiveShadow = true;
        panel.userData = { layer: 'solarPanel' };
        this.clickableMeshes.push(panel);
        this.layerGroups.solarPanel.add(panel);
      }
    }

    // Direct DC Power Conduit from Solar Carport down center pillar to EV Chargers
    const conduitCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-13.6, 3.25, 11.1),
      new THREE.Vector3(-13.6, 1.5, 11.1),
      new THREE.Vector3(-14.5, 0.25, 11.15),
      new THREE.Vector3(-16.1, 0.55, 11.2),
    ]);
    const conduit = new THREE.Mesh(
      new THREE.TubeGeometry(conduitCurve, 20, 0.045, 8, false),
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.7,
      })
    );
    this.layerGroups.solarPanel.add(conduit);

    // Label in front/beside the Solar Carport
    const labelTex = createSignTexture('SOLAR CARPORT · EV', {
      bg: '#ffffff',
      fg: '#0f172a',
      border: '#f59e0b',
      fontSize: 44,
      width: 560,
    });
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 0.9),
      new THREE.MeshBasicMaterial({ map: labelTex })
    );
    label.rotation.x = -Math.PI / 2;
    label.position.set(-13.6, 0.08, 16.35);
    this.layerGroups.solarPanel.add(label);

    // Animated sunlight shimmer strip sweeping across the Solar Carport roof
    this.solarShimmerMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 4.3),
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.solarShimmerMesh.rotation.x = -Math.PI / 2 + 0.12;
    this.solarShimmerMesh.position.set(-13.6, 3.62, 13.1);
    this.layerGroups.solarPanel.add(this.solarShimmerMesh);

    // Sunbeams slanting onto the Solar Carport
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (const bx of [-16.0, -13.6, -11.2]) {
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 2.1, 9.5, 16, 1, true), beamMat.clone());
      beam.position.set(bx + 1.0, 7.6, 14.3);
      beam.rotation.z = 0.22;
      beam.rotation.x = 0.25;
      this.layerGroups.solarPanel.add(beam);
      this.sunBeams.push(beam);
    }

    // Glowing Sun Orb
    this.sunOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.9, 20, 20),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    this.sunOrb.position.set(-10.2, 12.2, 16.8);
    this.layerGroups.solarPanel.add(this.sunOrb);
  }

  private buildHeroCar(): void {
    const heroPlate = 'B 7742 IOT';
    this.heroCarMesh = createCarMesh(0x0284c7, false, heroPlate);
    this.heroCarMesh.group.position.set(-13, 0, -16.0);
    this.heroCarMesh.group.userData = { carId: 'hero' };
    for (const p of this.heroCarMesh.clickableParts) {
      p.userData = { carId: 'hero' };
      this.clickableMeshes.push(p);
    }
    this.layerGroups.car.add(this.heroCarMesh.group);

    this.carRecords.set('hero', {
      info: {
        carId: 'hero',
        plate: heroPlate,
        vehicleType: 'Sedan IoT',
        slotId: '',
        isEV: false,
        status: 'ready',
        parkedSeconds: 0,
        entryTimestamp: '--:--:--',
        chargingKwh: 0,
      },
      group: this.heroCarMesh.group,
    });

    // Rapier Dynamic RigidBody for Hero Car
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(-13, 0.55, -16.0)
      .setLinearDamping(3.5)
      .setAngularDamping(5.0)
      .enabledRotations(false, true, false);
    this.heroCarBody = this.world.createRigidBody(bodyDesc);

    this.heroCarCollider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.8, 0.5, 1.65).setMass(1200).setFriction(0.05),
      this.heroCarBody
    );
  }

  private buildSelectionRing(): void {
    const ringGeo = new THREE.RingGeometry(1.65, 2.05, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x2563eb,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.selectionRing = new THREE.Mesh(ringGeo, ringMat);
    this.selectionRing.position.y = 0.09;
    this.selectionRing.visible = false;
    this.scene.add(this.selectionRing);
  }

  private formatNowTime(): string {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  }

  private computePastTimestamp(secondsAgo: number): string {
    const d = new Date(Date.now() - secondsAgo * 1000);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  }

  private buildDebugWireframe(): void {
    const geo = new THREE.BufferGeometry();
    const mat = new THREE.LineBasicMaterial({ color: 0x0ea5e9, vertexColors: true });
    this.debugLines = new THREE.LineSegments(geo, mat);
    this.debugLines.visible = false;
    this.scene.add(this.debugLines);
  }

  // ==================== PUBLIC CONTROLS ====================

  public setLayerVisible(layerId: LayerId, visible: boolean): void {
    this.layerGroups[layerId].visible = visible;
  }

  public setLayerElevation(layerId: LayerId, yOffset: number): void {
    this.layerElevation[layerId] = yOffset;
    this.layerGroups[layerId].position.y = yOffset;
  }

  public setSpeedMultiplier(v: number): void {
    this.speedMultiplier = v;
  }

  public setSunIntensity(v: number): void {
    this.sunIntensity = v;
    this.emitTelemetry();
  }

  public setAutoTelemetry(v: boolean): void {
    this.autoTelemetry = v;
  }

  public setPhysicsDebug(v: boolean): void {
    this.showPhysicsDebug = v;
    this.debugLines.visible = v;
  }

  public getCarPhase(): CarPhase {
    return this.carPhase;
  }

  public getTargetSlotId(): string {
    return this.targetSlotId;
  }

  public setTargetSlot(slotId: string): void {
    const slot = this.slotVisuals.find((s) => s.config.id === slotId);
    if (!slot || slot.state.occupied) return;
    this.targetSlotId = slotId;
    this.callbacks.onLogEvent(`Target slot diset ke ${slotId} (Zone ${slot.config.zone})`);
  }

  public driveCarToSlot(slotId?: string): void {
    // If Hero Car is already parked or exiting, enqueue / dispatch the next car to this slot!
    if (this.carPhase !== 'ready') {
      this.addQueueCar(slotId, true);
      return;
    }

    if (slotId) {
      this.targetSlotId = slotId;
    }
    const target = this.slotVisuals.find((s) => s.config.id === this.targetSlotId);
    if (!target || target.state.occupied) {
      const fallback = this.slotVisuals.find((s) => !s.state.occupied);
      if (!fallback) return;
      this.targetSlotId = fallback.config.id;
    }

    const slot = this.slotVisuals.find((s) => s.config.id === this.targetSlotId)!;
    this.manualGateOverride = false;
    this.autoDispatchQueue = true;
    this.waypoints = this.computePathToSlot(slot.config);
    this.waypointIdx = 0;
    this.carPhase = 'driving_in';

    const heroRec = this.carRecords.get('hero');
    if (heroRec) {
      heroRec.info.status = 'entering';
      heroRec.info.slotId = slot.config.id;
      heroRec.info.parkedSeconds = 0;
      heroRec.info.entryTimestamp = this.formatNowTime();
      if (this.selectedCarId === 'hero') {
        this.callbacks.onSelectedCarUpdate({ ...heroRec.info });
      }
    }

    this.notifyQueueCount();
    this.callbacks.onCarStateChange('driving_in');
    this.callbacks.onLogEvent(`Mobil melaju dari ENTRANCE menuju slot ${slot.config.id}`);
  }

  public setUnlimitedMode(enabled: boolean): void {
    this.unlimitedMode = enabled;
    if (enabled) {
      this.ensureUnlimitedQueue();
      if (this.autoDispatchQueue && !this.activeIncomingCar && this.carPhase !== 'driving_in') {
        this.queueDispatchTimer = 0.6;
      }
      this.callbacks.onLogEvent('Mode Antrian Unlimited: AKTIF (mobil selalu berdatangan)');
    } else {
      this.callbacks.onLogEvent('Mode Antrian Unlimited: NONAKTIF');
    }
    this.notifyQueueCount();
  }

  private ensureUnlimitedQueue(immediatePosition = false): void {
    if (!this.unlimitedMode) return;
    while (this.entranceQueue.length < 2) {
      const idx = this.entranceQueue.length;
      const leadOffset = this.carPhase === 'ready' ? 1 : 0;
      const targetZ = -16.0 - (idx + leadOffset) * 4.4;
      this.addQueueCar(undefined, false, immediatePosition ? targetZ : undefined, true);
    }
  }

  public addQueueCar(
    preferredSlotId?: string,
    dispatchIfIdle = true,
    overrideSpawnZ?: number,
    silent = false,
    evBayIdx?: number
  ): void {
    const isEV = evBayIdx !== undefined;
    const preset = isEV
      ? generateEvPreset(this.evArrivalCounter++)
      : generateVehiclePreset(this.queueCounter);
    this.queueCounter++;
    const carId = `queued_${this.queueCounter}`;

    const mesh = createCarMesh(preset.color, isEV, preset.plate);
    const spawnZ =
      overrideSpawnZ ?? Math.min(-25.5, -16.0 - this.entranceQueue.length * 4.4 - 4.0);
    mesh.group.position.set(-13, 0, spawnZ);
    mesh.group.userData = { carId };
    for (const p of mesh.clickableParts) {
      p.userData = { carId };
      this.clickableMeshes.push(p);
    }
    this.layerGroups.car.add(mesh.group);

    this.carRecords.set(carId, {
      info: {
        carId,
        plate: preset.plate,
        vehicleType: preset.vehicleType,
        slotId: isEV ? `EV${evBayIdx + 1}` : preferredSlotId ?? '',
        isEV,
        status: 'ready',
        parkedSeconds: 0,
        entryTimestamp: '--:--:--',
        chargingKwh: 0,
      },
      group: mesh.group,
    });

    this.entranceQueue.push({
      carId,
      plate: preset.plate,
      vehicleType: preset.vehicleType,
      colorHex: preset.color,
      mesh,
      currentZ: spawnZ,
      targetSlotId: isEV ? undefined : preferredSlotId,
      evBayIdx,
    });

    this.notifyQueueCount();
    if (isEV) {
      this.callbacks.onLogEvent(
        `EV ${preset.plate} datang untuk mengisi daya · antri di ENTRANCE menuju EV${evBayIdx + 1}`
      );
    } else if (!silent) {
      this.callbacks.onLogEvent(`Antrian masuk +1: ${preset.plate} menunggu di ENTRANCE`);
    }

    if (dispatchIfIdle) {
      this.autoDispatchQueue = true;
      if (this.carPhase !== 'driving_in' && !this.activeIncomingCar && this.queueDispatchTimer <= 0) {
        this.queueDispatchTimer = 0.85;
      }
    }
  }

  private notifyQueueCount(): void {
    const heroWaiting = this.carPhase === 'ready' ? 1 : 0;
    this.callbacks.onQueueCountChange(heroWaiting + this.entranceQueue.length);
  }

  private dispatchNextQueuedCar(): void {
    if (this.activeIncomingCar || this.carPhase === 'driving_in' || this.entranceQueue.length === 0) {
      return;
    }

    const next = this.entranceQueue.shift()!;
    this.ensureUnlimitedQueue();
    this.notifyQueueCount();

    if (next.evBayIdx !== undefined) {
      this.dispatchQueuedEv(next, next.evBayIdx);
      return;
    }

    // Pick preferred or next available empty slot
    let slot = next.targetSlotId
      ? this.slotVisuals.find((s) => s.config.id === next.targetSlotId && !s.state.occupied)
      : undefined;
    if (!slot) {
      slot = this.slotVisuals.find((s) => !s.state.occupied);
    }
    if (!slot) {
      this.callbacks.onLogEvent(`Parkiran penuh! ${next.plate} menunggu slot kosong`);
      this.entranceQueue.unshift(next);
      this.notifyQueueCount();
      return;
    }

    this.manualGateOverride = false;
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(-13, 0.55, next.currentZ)
      .setLinearDamping(3.5)
      .setAngularDamping(5.0)
      .enabledRotations(false, true, false);
    const body = this.world.createRigidBody(bodyDesc);
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.8, 0.5, 1.65).setMass(1200).setFriction(0.05),
      body
    );

    const rec = this.carRecords.get(next.carId);
    if (rec) {
      rec.info.status = 'entering';
      rec.info.slotId = slot.config.id;
      rec.info.parkedSeconds = 0;
      rec.info.entryTimestamp = this.formatNowTime();
      if (this.selectedCarId === next.carId) {
        this.callbacks.onSelectedCarUpdate({ ...rec.info });
      }
    }

    this.activeIncomingCar = {
      carId: next.carId,
      plate: next.plate,
      vehicleType: next.vehicleType,
      mesh: next.mesh,
      body,
      collider,
      waypoints: this.computePathToSlot(slot.config),
      waypointIdx: 0,
      targetSlotId: slot.config.id,
      wasInEntApp: false,
      wasInEntClr: false,
    };

    this.callbacks.onLogEvent(`Antrian masuk: ${next.plate} melaju dari ENTRANCE ke ${slot.config.id}`);
  }

  /** Mobil EV dari antrian melaju lewat ENTRANCE (dihitung masuk) menuju bay EV yang dipesan */
  private dispatchQueuedEv(next: QueuedCar, bayIdx: number): void {
    const bay = this.evBays[bayIdx];
    if (!bay) return;

    this.manualGateOverride = false;
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(-13, 0.55, next.currentZ)
      .setLinearDamping(3.5)
      .setAngularDamping(5.0)
      .enabledRotations(false, true, false);
    const body = this.world.createRigidBody(bodyDesc);
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.8, 0.5, 1.65).setMass(1200).setFriction(0.05),
      body
    );

    const bayId = `EV${bayIdx + 1}`;
    const rec = this.carRecords.get(next.carId);
    if (rec) {
      rec.info.status = 'entering';
      rec.info.slotId = bayId;
      rec.info.parkedSeconds = 0;
      rec.info.chargingKwh = 0;
      rec.info.entryTimestamp = this.formatNowTime();
      if (this.selectedCarId === next.carId) {
        this.callbacks.onSelectedCarUpdate({ ...rec.info });
      }
    }

    this.activeIncomingCar = {
      carId: next.carId,
      plate: next.plate,
      vehicleType: next.vehicleType,
      mesh: next.mesh,
      body,
      collider,
      waypoints: [
        { pos: new THREE.Vector3(-13, 0, -6.0) },
        { pos: new THREE.Vector3(-3.0, 0, -6.0) },
        { pos: new THREE.Vector3(-3.0, 0, 8.5) },
        { pos: new THREE.Vector3(bay.bx, 0, 8.5) },
        { pos: new THREE.Vector3(bay.bx, 0, 13.3) },
      ],
      waypointIdx: 0,
      targetSlotId: bayId,
      evBayIdx: bayIdx,
      wasInEntApp: false,
      wasInEntClr: false,
    };

    this.callbacks.onLogEvent(`Antrian masuk: EV ${next.plate} melaju dari ENTRANCE ke ${bayId}`);
  }

  /** Mobil EV tiba di bay: colok kabel, baterai mulai terisi, papan slot ikut diperbarui */
  private dockIncomingEv(inc: ActiveIncomingCar, bayIdx: number): void {
    const bay = this.evBays[bayIdx];
    if (!bay) return;

    inc.mesh.group.position.set(bay.bx, 0, 13.3);
    inc.mesh.group.rotation.set(0, 0, 0);
    bay.currentCarId = inc.carId;
    bay.currentMesh = inc.mesh;
    bay.facingNorth = false;
    bay.occupied = true;
    bay.reservedCarId = null;
    bay.fullHoldTimer = 0;
    bay.nextArrivalTimer = 0;
    bay.cable.visible = true;
    bay.bolt.visible = true;
    bay.battGroup.visible = true;
    // Mobil baru datang dengan baterai rendah (sekitar 18 sampai 40%)
    this.evBatteries[bayIdx] = 18 + Math.random() * 22;

    const rec = this.carRecords.get(inc.carId);
    if (rec) {
      rec.info.status = 'parked';
      rec.info.chargingKwh = 0;
      if (this.selectedCarId === inc.carId) {
        this.callbacks.onSelectedCarUpdate({ ...rec.info });
      }
    }

    this.spawnWifiPing(new THREE.Vector3(bay.bx, 1.2, 13.3), 0x14b8a6);
    this.callbacks.onLogEvent(
      `EV ${inc.plate} colok kabel di EV${bayIdx + 1} · mulai mengisi dari ${Math.round(this.evBatteries[bayIdx])}%`
    );
    if (this.autoTelemetry) {
      this.sendGatewaySignal(() => this.emitTelemetry());
    } else {
      this.emitTelemetry();
    }
  }

  /** Ada tujuan untuk mobil terdepan di antrian? (slot biasa kosong, atau bay EV yang sudah dipesan) */
  private queueHeadHasDestination(): boolean {
    const head = this.entranceQueue[0];
    if (!head) return false;
    if (head.evBayIdx !== undefined) {
      const bay = this.evBays[head.evBayIdx];
      return !!bay && !bay.occupied && bay.reservedCarId === head.carId;
    }
    return this.slotVisuals.some((s) => !s.state.occupied);
  }

  public driveCarOut(): void {
    if (this.carPhase !== 'parked') {
      this.driveCarToSlot();
      return;
    }
    const slot = this.slotVisuals.find((s) => s.config.id === this.targetSlotId)!;
    this.waypoints = this.computeExitPathFromSlot(slot.config);
    this.waypointIdx = 0;
    this.carPhase = 'driving_out';

    const heroRec = this.carRecords.get('hero');
    if (heroRec) {
      heroRec.info.status = 'exiting';
      if (this.selectedCarId === 'hero') {
        this.callbacks.onSelectedCarUpdate({ ...heroRec.info });
      }
    }

    this.callbacks.onCarStateChange('driving_out');
    this.callbacks.onLogEvent(`Mobil keluar dari ${slot.config.id} menuju EXIT`);
  }

  private computePathToSlot(slot: SlotConfig): WaypointStep[] {
    if (slot.z < 0) {
      // Top row (A1..A4 or B1..B3): drive down entrance (-13,-15.6) -> (-13,-6) -> east/west along Z=-6 -> slot
      return [
        { pos: new THREE.Vector3(-13, 0, -6.0) },
        { pos: new THREE.Vector3(slot.x, 0, -6.0) },
        { pos: new THREE.Vector3(slot.x, 0, slot.z) },
      ];
    }
    // Bottom row (A5, A6, B6): Entrance (-13,-15.6) -> (-13,-6) -> (-3,-6) -> down Spine (-3,+8.5) -> slot.x -> slot
    return [
      { pos: new THREE.Vector3(-13, 0, -6.0) },
      { pos: new THREE.Vector3(-3.0, 0, -6.0) },
      { pos: new THREE.Vector3(-3.0, 0, 8.5) },
      { pos: new THREE.Vector3(slot.x, 0, 8.5) },
      { pos: new THREE.Vector3(slot.x, 0, slot.z) },
    ];
  }

  private computeExitPathFromSlot(slot: SlotConfig): WaypointStep[] {
    if (slot.z < 0) {
      return [
        { pos: new THREE.Vector3(slot.x, 0, -6.0), reverse: true },
        { pos: new THREE.Vector3(-3.0, 0, -6.0) },
        { pos: new THREE.Vector3(-3.0, 0, 18.8) },
      ];
    }
    return [
      { pos: new THREE.Vector3(slot.x, 0, 8.5), reverse: true },
      { pos: new THREE.Vector3(-3.0, 0, 8.5) },
      { pos: new THREE.Vector3(-3.0, 0, 18.8) },
    ];
  }

  public toggleGateManual(): void {
    this.manualGateOverride = true;
    this.entranceGateOpen = !this.entranceGateOpen;
    this.exitGateOpen = this.entranceGateOpen;
    this.callbacks.onLogEvent(
      `Palang Gate ${this.entranceGateOpen ? 'NAIK (Terbuka)' : 'TURUN (Tertutup)'}`
    );
  }

  public toggleTestSlotLight(): void {
    const slot = this.slotVisuals.find((s) => s.config.id === this.targetSlotId) ?? this.slotVisuals[5];
    const currentRed = slot.state.lightOverride ?? slot.state.occupied;
    slot.state.lightOverride = !currentRed;
    this.refreshSlotColor(slot);
    this.spawnWifiPing(slot.sensorPos, slot.state.lightOverride ? 0xef4444 : 0x22c55e);
    this.callbacks.onLogEvent(
      `Lampu Slot ${slot.config.id} diuji: ${slot.state.lightOverride ? 'MERAH' : 'HIJAU'}`
    );
  }

  public pingAllSensors(): void {
    for (const node of this.sensorNodes) {
      this.spawnWifiPing(node.pos, 0x0ea5e9);
    }
    const target = this.slotVisuals.find((s) => s.config.id === this.targetSlotId);
    if (target) {
      this.spawnWifiPing(target.sensorPos, 0x22c55e);
    }
    this.callbacks.onLogEvent('Sensor IoT memancarkan gelombang ping Wi-Fi');
  }

  public sendGatewaySignal(onDelivered?: () => void): void {
    const src = this.sensorNodes[0]?.pos ?? new THREE.Vector3(-9.5, 1.35, -11);
    // Packet 1: Sensor -> Gateway
    this.spawnPacket(src, this.gatewayPos, 0x0ea5e9, 1.9, () => {
      // Packet 2: Gateway -> Smart Park IoT App on right
      this.spawnPacket(this.gatewayPos, this.appTargetPos, 0x6366f1, 1.6, () => {
        this.callbacks.onAppSignalReceived();
        onDelivered?.();
      });
    });
    this.callbacks.onLogEvent('Gateway mengirim paket telemetri ke Smart Park IoT App');
  }

  public pulseEvCharging(): void {
    this.evChargingActive = !this.evChargingActive;
    if (this.evChargingActive) {
      this.evBatteries = [Math.min(99, this.evBatteries[0] + 6), Math.min(99, this.evBatteries[1] + 5)];
    }
    this.emitTelemetry();
    this.callbacks.onLogEvent(
      `EV Charging ${this.evChargingActive ? 'AKTIF (Petir & Pengisian Baterai)' : 'Dijeda'}`
    );
  }

  public pulseSolarSunlight(): void {
    this.sunIntensity = this.sunIntensity >= 1.35 ? 0.7 : 1.4;
    this.sunSweepTime = 0;
    this.emitTelemetry();
    this.callbacks.onLogEvent(
      `Cahaya Matahari Solar Panel: ${(this.sunIntensity * 100).toFixed(0)}% · ±${solarIrradiance(this.sunIntensity)} W/m² · ${solarOutputKw(this.sunIntensity)} kW`
    );
  }

  public exitCarById(carId: string): void {
    if (carId === 'hero') {
      this.driveCarOut();
      return;
    }

    const rec = this.carRecords.get(carId);
    if (!rec || rec.info.status !== 'parked') return;

    // 1. EV Bay car exiting (mobil bawaan ev_1/ev_2 atau EV yang datang dari antrian)
    const evBay = this.evBays.find((b) => b.occupied && b.currentCarId === carId);
    if (evBay && evBay.currentMesh) {
      const bay = evBay;
      const evIdx = bay.idx;
      const evMesh = evBay.currentMesh;
      const facingNorth = bay.facingNorth;

      bay.occupied = false;
      bay.currentCarId = null;
      bay.currentMesh = null;
      bay.fullHoldTimer = 0;
      bay.nextArrivalTimer = EV_NEXT_ARRIVAL_SECONDS;
      this.evBatteries[evIdx] = 0;
      bay.cable.visible = false;
      bay.bolt.visible = false;
      bay.battGroup.visible = false;
      rec.info.status = 'exiting';
      if (this.selectedCarId === carId) {
        this.callbacks.onSelectedCarUpdate({ ...rec.info });
      }

      const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(bay.bx, 0.55, 13.3)
        .setLinearDamping(3.5)
        .setAngularDamping(5.0)
        .enabledRotations(false, true, false);
      const body = this.world.createRigidBody(bodyDesc);
      const q = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        facingNorth ? Math.PI : 0
      );
      body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
      const collider = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.8, 0.5, 1.65).setMass(1200).setFriction(0.05),
        body
      );

      this.activeExitCars.push({
        carId,
        mesh: evMesh,
        body,
        collider,
        waypoints: [
          // EV yang masuk maju harus mundur dulu keluar dari bay
          { pos: new THREE.Vector3(bay.bx, 0, 8.5), reverse: !facingNorth },
          { pos: new THREE.Vector3(-3.0, 0, 8.5), reverse: false },
          { pos: new THREE.Vector3(-3.0, 0, 18.8), reverse: false },
        ],
        waypointIdx: 0,
        slotId: rec.info.slotId,
        isEV: true,
        evIndex: evIdx,
        wasInExitApp: false,
        wasInExitClr: false,
        vacatedSlot: true,
      });

      if (this.autoTelemetry) {
        this.sendGatewaySignal(() => this.emitTelemetry());
      } else {
        this.emitTelemetry();
      }
      this.callbacks.onLogEvent(
        `EV ${rec.info.plate} cabut kabel & keluar dari ${rec.info.slotId} menuju EXIT`
      );
      return;
    }

    // 2. Slot car exiting (pre-parked A7/A8/B4/B5 OR newly parked queued cars!)
    const slot = this.slotVisuals.find((s) => s.parkedCarId === carId);
    if (!slot || !slot.staticCar) return;

    if (slot.staticCollider) {
      this.world.removeCollider(slot.staticCollider, true);
      slot.staticCollider = undefined;
    }

    rec.info.status = 'exiting';
    if (this.selectedCarId === carId) {
      this.callbacks.onSelectedCarUpdate({ ...rec.info });
    }

    const yaw = slot.config.facingZ > 0 ? Math.PI : 0;
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(slot.config.x, 0.55, slot.config.z)
      .setLinearDamping(3.5)
      .setAngularDamping(5.0)
      .enabledRotations(false, true, false);
    const body = this.world.createRigidBody(bodyDesc);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.8, 0.5, 1.65).setMass(1200).setFriction(0.05),
      body
    );

    const waypoints: WaypointStep[] =
      slot.config.z < 0
        ? [
            { pos: new THREE.Vector3(slot.config.x, 0, -6.0), reverse: true },
            { pos: new THREE.Vector3(-3.0, 0, -6.0), reverse: false },
            { pos: new THREE.Vector3(-3.0, 0, 18.8), reverse: false },
          ]
        : [
            { pos: new THREE.Vector3(slot.config.x, 0, 8.5), reverse: true },
            { pos: new THREE.Vector3(-3.0, 0, 8.5), reverse: false },
            { pos: new THREE.Vector3(-3.0, 0, 18.8), reverse: false },
          ];

    this.activeExitCars.push({
      carId,
      mesh: slot.staticCar,
      body,
      collider,
      waypoints,
      waypointIdx: 0,
      slotId: slot.config.id,
      isEV: false,
      wasInExitApp: false,
      wasInExitClr: false,
      vacatedSlot: false,
    });

    this.callbacks.onLogEvent(
      `Mobil ${rec.info.plate} mundur keluar dari Slot ${slot.config.id} menuju EXIT`
    );
  }

  private disposeDynamicCar(carId: string, mesh: CarMeshHandle): void {
    const partSet = new Set(mesh.clickableParts);
    this.clickableMeshes = this.clickableMeshes.filter((m) => !partSet.has(m));
    this.layerGroups.car.remove(mesh.group);
    this.carRecords.delete(carId);
    if (this.selectedCarId === carId) {
      this.selectCar(null);
    }
  }

  public resetAll(): void {
    // Clean up any active exiting dynamic vehicles
    for (const ec of this.activeExitCars) {
      this.world.removeRigidBody(ec.body);
      if (!ec.carId.startsWith('parked_') && !ec.carId.startsWith('ev_')) {
        this.disposeDynamicCar(ec.carId, ec.mesh);
      }
    }
    this.activeExitCars = [];

    // Clean up active incoming queued vehicle & waiting queue
    if (this.activeIncomingCar) {
      this.world.removeRigidBody(this.activeIncomingCar.body);
      this.layerGroups.car.remove(this.activeIncomingCar.mesh.group);
      this.carRecords.delete(this.activeIncomingCar.carId);
      this.activeIncomingCar = null;
    }
    for (const q of this.entranceQueue) {
      this.layerGroups.car.remove(q.mesh.group);
      this.carRecords.delete(q.carId);
    }
    this.entranceQueue = [];
    this.queueCounter = 0;
    this.hasAutoSpawnedQueueAfterFirst = false;
    this.autoDispatchQueue = false;
    this.queueDispatchTimer = 0;
    this.autoExitTimer = 0;

    this.resetHeroCarToEntrance();
    this.heroCarMesh.group.visible = true;
    for (const slot of this.slotVisuals) {
      // Remove any queued cars that parked in initially-empty slots
      if (!slot.config.initiallyOccupied && slot.staticCar) {
        this.scene.remove(slot.staticCar.group);
        this.layerGroups.car.remove(slot.staticCar.group);
        if (slot.parkedCarId) {
          this.carRecords.delete(slot.parkedCarId);
        }
        slot.staticCar = undefined;
        slot.parkedCarId = undefined;
      }
      if (!slot.config.initiallyOccupied && slot.staticCollider) {
        this.world.removeCollider(slot.staticCollider, true);
        slot.staticCollider = undefined;
      }

      slot.state.occupied = slot.config.initiallyOccupied;
      slot.state.lightOverride = null;
      slot.wasInside = false;
      this.refreshSlotColor(slot);

      if (slot.config.initiallyOccupied && slot.staticCar) {
        slot.staticCar.group.visible = true;
        slot.staticCar.group.position.set(slot.config.x, 0, slot.config.z);
        slot.staticCar.group.rotation.set(0, slot.config.facingZ > 0 ? Math.PI : 0, 0);
        slot.parkedCarId = `parked_${slot.config.id}`;

        if (!slot.staticCollider) {
          slot.staticCollider = this.world.createCollider(
            RAPIER.ColliderDesc.cuboid(0.85, 0.65, 1.7).setTranslation(slot.config.x, 0.65, slot.config.z)
          );
        }

        const rec = this.carRecords.get(`parked_${slot.config.id}`);
        if (rec) {
          const initialSec = slot.config.initialParkedSeconds ?? 3600;
          rec.info.status = 'parked';
          rec.info.parkedSeconds = initialSec;
          rec.info.entryTimestamp = this.computePastTimestamp(initialSec);
        }
      }
    }

    // Restore EV bays
    for (const bay of this.evBays) {
      // Buang EV dinamis yang sedang mengisi daya, kembalikan mobil EV bawaan
      const originalId = `ev_${bay.idx + 1}`;
      if (bay.currentCarId && bay.currentCarId !== originalId && bay.currentMesh) {
        this.disposeDynamicCar(bay.currentCarId, bay.currentMesh);
      }
      bay.currentCarId = originalId;
      bay.currentMesh = bay.evCar;
      bay.facingNorth = true;
      bay.reservedCarId = null;
      bay.nextArrivalTimer = 0;
      bay.fullHoldTimer = 0;
      bay.occupied = true;
      bay.cable.visible = true;
      bay.bolt.visible = true;
      bay.battGroup.visible = true;
      bay.evCar.group.visible = true;
      bay.evCar.group.position.set(bay.bx, 0, 13.3);
      bay.evCar.group.rotation.set(0, Math.PI, 0);

      const rec = this.carRecords.get(`ev_${bay.idx + 1}`);
      if (rec) {
        const evInitialSec = bay.idx === 0 ? 2760 : 4080;
        rec.info.status = 'parked';
        rec.info.parkedSeconds = evInitialSec;
        rec.info.entryTimestamp = this.computePastTimestamp(evInitialSec);
        rec.info.chargingKwh = bay.idx === 0 ? 11.4 : 15.8;
      }
    }

    this.entranceGateOpen = false;
    this.exitGateOpen = false;
    this.manualGateOverride = false;
    this.paymentHolds.clear();
    this.exitPassIds.clear();
    this.exitLaneYielding.clear();
    this.entryHolds.clear();
    this.entryPassIds.clear();
    this.payment.reset();
    this.registerParkedCards();
    this.evChargingActive = true;
    this.evBatteries = [62, 78];
    this.evArrivalCounter = 0;
    this.sunIntensity = 1.0;
    for (const key of Object.keys(this.layerGroups) as LayerId[]) {
      this.setLayerVisible(key, true);
      this.setLayerElevation(key, 0);
    }
    this.ensureUnlimitedQueue(true);
    this.notifyQueueCount();
    this.emitTelemetry();
    this.resetGateCounter();
    this.callbacks.onLogEvent('Simulasi direset · 10 Available · 4 Occupied');
  }

  private resetHeroCarToEntrance(): void {
    this.carPhase = 'ready';
    this.waypoints = [];
    this.waypointIdx = 0;
    this.wasInEntApproach = false;
    this.wasInExitApproach = false;
    this.heroCarBody.setTranslation({ x: -13, y: 0.55, z: -16.0 }, true);
    this.heroCarBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.heroCarBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.heroCarBody.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    this.heroCarMesh.group.position.set(-13, 0, -16.0);
    this.heroCarMesh.group.rotation.set(0, 0, 0);

    const heroRec = this.carRecords.get('hero');
    if (heroRec) {
      heroRec.info.status = 'ready';
      heroRec.info.slotId = '';
      heroRec.info.parkedSeconds = 0;
      heroRec.info.entryTimestamp = '--:--:--';
      if (this.selectedCarId === 'hero') {
        this.callbacks.onSelectedCarUpdate({ ...heroRec.info });
      }
    }

    this.callbacks.onCarStateChange('ready');
  }

  public selectCar(carId: string | null): void {
    this.selectedCarId = carId;
    if (!carId) {
      this.selectionRing.visible = false;
      this.callbacks.onSelectedCarUpdate(null);
      return;
    }
    const rec = this.carRecords.get(carId);
    if (!rec) return;
    this.selectionRing.visible = true;
    this.selectionRing.position.set(rec.group.position.x, 0.09, rec.group.position.z);
    this.callbacks.onSelectedCarUpdate({ ...rec.info });
    this.callbacks.onLogEvent(`Inspeksi mobil ${rec.info.plate} (${rec.info.slotId || 'Jalur'})`);
  }

  public addSimulatedHour(carId: string): void {
    const rec = this.carRecords.get(carId);
    if (!rec) return;
    rec.info.parkedSeconds += 3600;
    this.payment.shiftEntryBack(carId, 3600);
    if (rec.info.isEV) {
      rec.info.chargingKwh = Number((rec.info.chargingKwh + 4.5).toFixed(1));
    }
    if (this.selectedCarId === carId) {
      this.callbacks.onSelectedCarUpdate({ ...rec.info });
    }
  }

  public handleClick(object: THREE.Object3D): void {
    let curr: THREE.Object3D | null = object;
    while (curr) {
      if (curr.userData?.carId) {
        this.selectCar(curr.userData.carId as string);
        return;
      }
      if (curr.userData?.slotId) {
        const slotId = curr.userData.slotId as string;
        const slot = this.slotVisuals.find((s) => s.config.id === slotId);
        if (slot && !slot.state.occupied) {
          this.driveCarToSlot(slotId);
        } else if (slot) {
          this.spawnWifiPing(slot.sensorPos, 0xef4444);
        }
        return;
      }
      if (curr.userData?.layer === 'gate') {
        this.toggleGateManual();
        return;
      }
      if (curr.userData?.layer === 'iotSensor') {
        this.pingAllSensors();
        return;
      }
      if (curr.userData?.layer === 'gateway') {
        this.sendGatewaySignal();
        return;
      }
      if (curr.userData?.layer === 'evCharging') {
        this.pulseEvCharging();
        return;
      }
      if (curr.userData?.layer === 'solarPanel') {
        this.pulseSolarSunlight();
        return;
      }
      curr = curr.parent;
    }
  }

  public getClickableMeshes(): THREE.Object3D[] {
    return this.clickableMeshes;
  }

  // ==================== ANIMATION & PHYSICS LOOP ====================

  public update(dtRaw: number): void {
    const dt = Math.min(dtRaw, 0.05) * this.speedMultiplier;
    this.elapsed += dtRaw;

    this.updateCarPhysics(dt);
    this.updateActiveIncomingCar(dt);
    this.updateActiveExitCars(dt);
    this.world.step();
    this.syncCarVisuals(dt);
    this.syncActiveIncomingCarVisuals(dt);
    this.syncActiveExitCarVisuals(dt);
    this.updateEntranceQueueMotion(dtRaw);
    this.checkRapierSensors();
    this.updateGates(dtRaw);
    this.updateWifiRings(dtRaw);
    this.updateDataPackets(dtRaw);
    this.updateEvCharging(dtRaw);
    this.updateSolarSunlight(dtRaw);
    this.updateCarTimersAndScanners(dtRaw);
    this.updateSlotBoardFlash(dtRaw);
    this.payment.update(dtRaw);
    this.updateExitLaneQueue();
    this.updateReaderLed();

    this.ambientPingTimer += dtRaw;
    if (this.ambientPingTimer > 3.2) {
      this.ambientPingTimer = 0;
      if (this.layerGroups.iotSensor.visible) {
        for (const node of this.sensorNodes) {
          this.spawnWifiPing(node.pos, 0x0ea5e9, 0.65);
        }
      }
    }

    if (this.showPhysicsDebug) {
      const { vertices, colors } = this.world.debugRender();
      this.debugLines.geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
      this.debugLines.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    }
  }

  private updateCarPhysics(dt: number): void {
    if (this.carPhase !== 'driving_in' && this.carPhase !== 'driving_out') {
      return;
    }

    if (this.waypointIdx >= this.waypoints.length) {
      if (this.carPhase === 'driving_in') {
        this.carPhase = 'parked';
        this.heroCarBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
        this.heroCarBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
        this.callbacks.onCarStateChange('parked');
        if (this.entranceQueue.length > 0 && this.autoDispatchQueue) {
          this.queueDispatchTimer = 1.0;
        }
      } else if (this.carPhase === 'driving_out') {
        this.carPhase = 'exited';
        this.heroCarMesh.group.visible = false;
        this.heroCarBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
        this.heroCarBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
        this.heroCarBody.setTranslation({ x: -13, y: -50, z: -50 }, true);
        if (this.selectedCarId === 'hero') {
          this.selectCar(null);
        }
        this.callbacks.onCarStateChange('exited');
        this.notifyQueueCount();
      }
      return;
    }

    if (this.isHeldAtGate('hero')) {
      const v = this.heroCarBody.linvel();
      this.heroCarBody.setLinvel({ x: 0, y: v.y, z: 0 }, true);
      this.heroCarBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
      return;
    }

    const pos = this.heroCarBody.translation();
    const step = this.waypoints[this.waypointIdx];
    const target = step.pos;
    const dx = target.x - pos.x;
    const dz = target.z - pos.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.45) {
      this.waypointIdx++;
      return;
    }

    // Desired yaw in Three.js (+Z is 0, +X is +PI/2)
    const desiredYaw = Math.atan2(dx, dz);
    const rot = this.heroCarBody.rotation();
    const q = new THREE.Quaternion(rot.x, rot.y, rot.z, rot.w);
    const euler = new THREE.Euler().setFromQuaternion(q, 'YXZ');

    if (step.reverse) {
      let diff = desiredYaw - (euler.y + Math.PI);
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const steerAngVel = THREE.MathUtils.clamp(diff * 4.5, -2.5, 2.5);
      this.heroCarBody.setAngvel({ x: 0, y: steerAngVel, z: 0 }, true);

      const speed = 4.0 * this.speedMultiplier;
      const currVel = this.heroCarBody.linvel();
      this.heroCarBody.setLinvel(
        { x: -Math.sin(euler.y) * speed, y: currVel.y, z: -Math.cos(euler.y) * speed },
        true
      );
    } else {
      let diff = desiredYaw - euler.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;

      // Smooth steering angular velocity
      const steerAngVel = THREE.MathUtils.clamp(diff * 5.2, -3.5, 3.5);
      this.heroCarBody.setAngvel({ x: 0, y: steerAngVel, z: 0 }, true);

      // Move along car's current forward heading (slow down when turning sharply or near final slot)
      const isFinalLeg = this.waypointIdx === this.waypoints.length - 1;
      const baseSpeed = isFinalLeg ? Math.min(5.2, 2.2 + dist * 0.9) : 6.4;
      const turnFactor = Math.max(0.25, Math.cos(Math.min(Math.abs(diff), Math.PI / 2)));
      const speed = baseSpeed * turnFactor * this.speedMultiplier;

      const vx = Math.sin(euler.y) * speed;
      const vz = Math.cos(euler.y) * speed;
      const currVel = this.heroCarBody.linvel();
      this.heroCarBody.setLinvel({ x: vx, y: currVel.y, z: vz }, true);
    }
    void dt;
  }

  private syncCarVisuals(dt: number): void {
    const pos = this.heroCarBody.translation();
    const rot = this.heroCarBody.rotation();
    this.heroCarMesh.group.position.set(pos.x, pos.y - 0.55, pos.z);
    this.heroCarMesh.group.quaternion.set(rot.x, rot.y, rot.z, rot.w);

    const vel = this.heroCarBody.linvel();
    const speed = Math.hypot(vel.x, vel.z);
    for (const w of this.heroCarMesh.wheels) {
      w.rotation.x += speed * dt * 3.0;
    }
  }

  private checkRapierSensors(): void {
    // 1. Entrance Gate Zone Sensor: opens when car approaches, closes IMMEDIATELY when rear bumper clears!
    const inEntZone =
      this.carPhase === 'driving_in' &&
      this.world.intersectionPair(this.heroCarCollider, this.entranceApproachSensor);
    if (inEntZone && !this.wasInEntApproach) {
      this.spawnWifiPing(this.sensorNodes[0].pos, 0x0ea5e9);
      this.entranceScanTimer = 1.65;
      const heroRec = this.carRecords.get('hero');
      // Palang naik setelah kartu ditempel dan data masuk tertulis
      this.requestEntryTap('hero', heroRec?.info.plate ?? 'B 7742 IOT');
      const nowStr = this.formatNowTime();
      if (heroRec) {
        heroRec.info.entryTimestamp = nowStr;
        this.callbacks.onPlateScan({
          direction: 'ENTRANCE',
          plate: heroRec.info.plate,
          vehicleType: heroRec.info.vehicleType,
          timestamp: nowStr,
          confidence: 99.4,
          slotId: this.targetSlotId,
        });
      }
      this.callbacks.onLogEvent(
        `ANPR ENTRANCE: Scan plat ${heroRec?.info.plate ?? 'B 7742 IOT'} · menunggu tap kartu`
      );
    }
    if (!inEntZone && this.wasInEntApproach && this.carPhase === 'driving_in') {
      this.releaseEntryPass('hero');
      if (!this.manualGateOverride) {
        this.entranceGateOpen = false;
      }
      this.callbacks.onLogEvent('Mobil melewati ENTRANCE · Palang Gate langsung TERTUTUP');
      this.recordGatePass('IN', this.carRecords.get('hero')?.info.plate ?? 'B 7742 IOT');
      if (!this.hasAutoSpawnedQueueAfterFirst) {
        this.hasAutoSpawnedQueueAfterFirst = true;
        this.addQueueCar(undefined, false);
      }
    }
    this.wasInEntApproach = inEntZone;

    // 2. Exit Gate Zone Sensor: opens on approach, closes IMMEDIATELY when rear bumper clears!
    const inExtZone =
      this.carPhase === 'driving_out' &&
      this.world.intersectionPair(this.heroCarCollider, this.exitApproachSensor);
    if (inExtZone && !this.wasInExitApproach) {
      this.spawnWifiPing(this.exitSensorPos(), 0xf87171);
      this.exitScanTimer = 1.65;
      const heroRec = this.carRecords.get('hero');
      const nowStr = this.formatNowTime();
      if (heroRec) {
        const fee = calculateParkingFee(heroRec.info.parkedSeconds, false, 0);
        this.requestExitPayment('hero', heroRec.info);
        this.callbacks.onPlateScan({
          direction: 'EXIT',
          plate: heroRec.info.plate,
          vehicleType: heroRec.info.vehicleType,
          timestamp: nowStr,
          confidence: 99.1,
          slotId: heroRec.info.slotId || this.targetSlotId,
          durationSec: heroRec.info.parkedSeconds,
          estimatedFee: fee.totalFee,
        });
        this.callbacks.onLogEvent(
          `ANPR EXIT: Scan plat ${heroRec.info.plate} · Tagihan ${formatRupiah(fee.totalFee)}`
        );
      }
    }
    if (!inExtZone && this.wasInExitApproach && this.carPhase === 'driving_out') {
      this.releaseExitPass('hero');
      this.callbacks.onLogEvent('Mobil melewati EXIT · Palang Exit langsung TERTUTUP');
      this.recordGatePass('OUT', this.carRecords.get('hero')?.info.plate ?? 'B 7742 IOT');
    }
    this.wasInExitApproach = inExtZone;

    // 4. Parking slot sensors
    let changed = false;
    for (const slot of this.slotVisuals) {
      if (slot.staticCollider) continue;
      const inside = this.world.intersectionPair(this.heroCarCollider, slot.sensorCollider);
      if (inside && !slot.wasInside) {
        slot.state.occupied = true;
        slot.state.lightOverride = null;
        this.refreshSlotColor(slot);
        this.spawnWifiPing(slot.sensorPos, 0xef4444);
        const heroRec = this.carRecords.get('hero');
        if (heroRec) {
          heroRec.info.slotId = slot.config.id;
          heroRec.info.status = 'parked';
          if (this.selectedCarId === 'hero') {
            this.callbacks.onSelectedCarUpdate({ ...heroRec.info });
          }
        }
        this.callbacks.onLogEvent(
          `Slot ${slot.config.id} terisi! Lampu Hijau → Merah · Sensor → Gateway`
        );
        changed = true;
      } else if (!inside && slot.wasInside && slot.state.occupied) {
        slot.state.occupied = false;
        slot.state.lightOverride = null;
        this.refreshSlotColor(slot);
        this.spawnWifiPing(slot.sensorPos, 0x22c55e);
        this.callbacks.onLogEvent(`Slot ${slot.config.id} kosong kembali (Merah → Hijau)`);
        changed = true;
      }
      slot.wasInside = inside;
    }

    if (changed) {
      if (this.autoTelemetry) {
        this.sendGatewaySignal(() => this.emitTelemetry());
      } else {
        this.emitTelemetry();
      }
    }

    // 5. Check Exit Gate Zone Sensor for any selected exiting cars
    for (const ec of this.activeExitCars) {
      const inExt = this.world.intersectionPair(ec.collider, this.exitApproachSensor);
      if (inExt && !ec.wasInExitApp) {
        this.spawnWifiPing(this.exitSensorPos(), 0xf87171);
        this.exitScanTimer = 1.65;
        const rec = this.carRecords.get(ec.carId);
        if (rec) {
          this.requestExitPayment(ec.carId, rec.info);
          const fee = calculateParkingFee(
            rec.info.parkedSeconds,
            rec.info.isEV,
            rec.info.chargingKwh
          );
          this.callbacks.onPlateScan({
            direction: 'EXIT',
            plate: rec.info.plate,
            vehicleType: rec.info.vehicleType,
            timestamp: this.formatNowTime(),
            confidence: 99.3,
            slotId: ec.slotId,
            durationSec: rec.info.parkedSeconds,
            estimatedFee: fee.totalFee,
          });
          this.callbacks.onLogEvent(
            `ANPR EXIT: Scan plat ${rec.info.plate} · Tagihan ${formatRupiah(fee.totalFee)}`
          );
        }
      }
      if (!inExt && ec.wasInExitApp) {
        this.releaseExitPass(ec.carId);
        this.callbacks.onLogEvent(`Mobil ${ec.slotId} melewati EXIT · Palang Exit langsung TERTUTUP`);
        this.recordGatePass('OUT', this.carRecords.get(ec.carId)?.info.plate ?? ec.slotId);
      }
      ec.wasInExitApp = inExt;
    }

    // 6. Check Entrance Gate Zone & Slot sensors for active queued incoming car
    if (this.activeIncomingCar) {
      const inc = this.activeIncomingCar;
      const inApp = this.world.intersectionPair(inc.collider, this.entranceApproachSensor);
      if (inApp && !inc.wasInEntApp) {
        this.spawnWifiPing(this.sensorNodes[0].pos, 0x0ea5e9);
        this.requestEntryTap(inc.carId, inc.plate);
        this.entranceScanTimer = 1.65;
        const rec = this.carRecords.get(inc.carId);
        const nowStr = this.formatNowTime();
        if (rec) {
          rec.info.entryTimestamp = nowStr;
        }
        this.callbacks.onPlateScan({
          direction: 'ENTRANCE',
          plate: inc.plate,
          vehicleType: inc.vehicleType,
          timestamp: nowStr,
          confidence: 99.5,
          slotId: inc.targetSlotId,
        });
        this.callbacks.onLogEvent(
          `ANPR ENTRANCE: Scan antrian ${inc.plate} · menunggu tap kartu`
        );
      }
      if (!inApp && inc.wasInEntApp) {
        this.releaseEntryPass(inc.carId);
        if (!this.manualGateOverride) {
          this.entranceGateOpen = false;
        }
        this.callbacks.onLogEvent(
          `Antrian ${inc.plate} melewati ENTRANCE · Palang Gate langsung TERTUTUP`
        );
        this.recordGatePass('IN', inc.plate);
      }
      inc.wasInEntApp = inApp;

      const targetSlot = this.slotVisuals.find((s) => s.config.id === inc.targetSlotId);
      if (targetSlot && !targetSlot.state.occupied) {
        const inSlot = this.world.intersectionPair(inc.collider, targetSlot.sensorCollider);
        if (inSlot && !targetSlot.wasInside) {
          targetSlot.state.occupied = true;
          targetSlot.state.lightOverride = null;
          this.refreshSlotColor(targetSlot);
          this.spawnWifiPing(targetSlot.sensorPos, 0xef4444);
          this.callbacks.onLogEvent(
            `Slot ${targetSlot.config.id} terisi (${inc.plate})! Lampu Hijau → Merah`
          );
          if (this.autoTelemetry) {
            this.sendGatewaySignal(() => this.emitTelemetry());
          } else {
            this.emitTelemetry();
          }
          targetSlot.wasInside = true;
        }
      }
    }
  }

  private triggerAutoExitOneCar(): void {
    // Pick an occupied non-EV slot car that is currently parked & not selected by the user
    const candidates: string[] = [];
    for (const slot of this.slotVisuals) {
      if (!slot.state.occupied) continue;
      if (slot.parkedCarId && slot.parkedCarId !== this.selectedCarId) {
        const rec = this.carRecords.get(slot.parkedCarId);
        if (rec && rec.info.status === 'parked') {
          candidates.push(slot.parkedCarId);
        }
      }
    }
    if (this.carPhase === 'parked' && this.selectedCarId !== 'hero') {
      candidates.push('hero');
    }
    if (candidates.length === 0) return;

    // Pick longest-parked car to exit
    candidates.sort((a, b) => {
      const ra = this.carRecords.get(a)?.info.parkedSeconds ?? 0;
      const rb = this.carRecords.get(b)?.info.parkedSeconds ?? 0;
      return rb - ra;
    });
    this.exitCarById(candidates[0]);
  }

  private updateEntranceQueueMotion(dt: number): void {
    if (this.unlimitedMode) {
      this.ensureUnlimitedQueue();
    }

    // Roll waiting queue cars smoothly up to Entrance stop line (-16.0, -20.4, -24.8, ...)
    const leadOffset = this.carPhase === 'ready' ? 1 : 0;
    for (let i = 0; i < this.entranceQueue.length; i++) {
      const q = this.entranceQueue[i];
      const targetZ = -16.0 - (i + leadOffset) * 4.4;
      if (q.currentZ < targetZ) {
        const step = Math.min(targetZ - q.currentZ, dt * 4.8 * this.speedMultiplier);
        q.currentZ += step;
        q.mesh.group.position.set(-13, 0, q.currentZ);
        for (const w of q.mesh.wheels) {
          w.rotation.x += step * 3.0;
        }
      }
    }

    const availableCount = this.slotVisuals.filter((s) => !s.state.occupied).length;

    // Auto-dispatch next car from queue whenever lane & slot are ready
    if (
      this.autoDispatchQueue &&
      this.carPhase !== 'driving_in' &&
      !this.activeIncomingCar &&
      this.entranceQueue.length > 0 &&
      this.queueHeadHasDestination() &&
      this.queueDispatchTimer <= 0
    ) {
      this.queueDispatchTimer = 0.9;
    }

    if (this.queueDispatchTimer > 0) {
      this.queueDispatchTimer -= dt;
      if (this.queueDispatchTimer <= 0) {
        this.queueDispatchTimer = 0;
        if (this.autoDispatchQueue && this.carPhase !== 'driving_in' && !this.activeIncomingCar) {
          this.dispatchNextQueuedCar();
        }
      }
    }

    // In Unlimited Mode, periodically rotate out older parked cars when slots get low so traffic never stops
    if (this.unlimitedMode && this.autoDispatchQueue && availableCount <= 3) {
      this.autoExitTimer += dt * this.speedMultiplier;
      if (this.autoExitTimer >= 5.5 && this.activeExitCars.length === 0) {
        this.autoExitTimer = 0;
        this.triggerAutoExitOneCar();
      }
    } else {
      this.autoExitTimer = 0;
    }
  }

  private updateActiveIncomingCar(dt: number): void {
    const inc = this.activeIncomingCar;
    if (!inc) return;

    if (inc.waypointIdx >= inc.waypoints.length) {
      const slot =
        inc.evBayIdx === undefined
          ? this.slotVisuals.find((s) => s.config.id === inc.targetSlotId)
          : undefined;
      if (inc.evBayIdx !== undefined) {
        this.dockIncomingEv(inc, inc.evBayIdx);
      }
      if (slot) {
        slot.state.occupied = true;
        slot.state.lightOverride = null;
        slot.wasInside = false;
        this.refreshSlotColor(slot);
        slot.staticCar = inc.mesh;
        slot.parkedCarId = inc.carId;
        inc.mesh.group.position.set(slot.config.x, 0, slot.config.z);
        inc.mesh.group.rotation.set(0, slot.config.facingZ > 0 ? Math.PI : 0, 0);
        if (!slot.staticCollider) {
          slot.staticCollider = this.world.createCollider(
            RAPIER.ColliderDesc.cuboid(0.85, 0.65, 1.7).setTranslation(
              slot.config.x,
              0.65,
              slot.config.z
            )
          );
        }
      }

      const rec = this.carRecords.get(inc.carId);
      if (rec) {
        rec.info.status = 'parked';
        if (this.selectedCarId === inc.carId) {
          this.callbacks.onSelectedCarUpdate({ ...rec.info });
        }
      }

      this.world.removeRigidBody(inc.body);
      this.activeIncomingCar = null;

      if (this.entranceQueue.length > 0 && this.autoDispatchQueue) {
        this.queueDispatchTimer = 1.0;
      }
      return;
    }

    if (this.isHeldAtGate(inc.carId)) {
      const v = inc.body.linvel();
      inc.body.setLinvel({ x: 0, y: v.y, z: 0 }, true);
      inc.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      return;
    }

    const pos = inc.body.translation();
    const step = inc.waypoints[inc.waypointIdx];
    const dx = step.pos.x - pos.x;
    const dz = step.pos.z - pos.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.45) {
      inc.waypointIdx++;
      return;
    }

    const desiredYaw = Math.atan2(dx, dz);
    const rot = inc.body.rotation();
    const q = new THREE.Quaternion(rot.x, rot.y, rot.z, rot.w);
    const euler = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    let diff = desiredYaw - euler.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    const steer = THREE.MathUtils.clamp(diff * 5.2, -3.5, 3.5);
    inc.body.setAngvel({ x: 0, y: steer, z: 0 }, true);

    const isFinal = inc.waypointIdx === inc.waypoints.length - 1;
    const baseSpeed = isFinal ? Math.min(5.2, 2.2 + dist * 0.9) : 6.4;
    const turnFactor = Math.max(0.25, Math.cos(Math.min(Math.abs(diff), Math.PI / 2)));
    const speed = baseSpeed * turnFactor * this.speedMultiplier;

    const currVel = inc.body.linvel();
    inc.body.setLinvel(
      { x: Math.sin(euler.y) * speed, y: currVel.y, z: Math.cos(euler.y) * speed },
      true
    );
    void dt;
  }

  private syncActiveIncomingCarVisuals(dt: number): void {
    const inc = this.activeIncomingCar;
    if (!inc) return;
    const pos = inc.body.translation();
    const rot = inc.body.rotation();
    inc.mesh.group.position.set(pos.x, pos.y - 0.55, pos.z);
    inc.mesh.group.quaternion.set(rot.x, rot.y, rot.z, rot.w);

    const vel = inc.body.linvel();
    const speed = Math.hypot(vel.x, vel.z);
    for (const w of inc.mesh.wheels) {
      w.rotation.x += speed * dt * 3.0;
    }
  }

  private updateActiveExitCars(dt: number): void {
    for (let i = this.activeExitCars.length - 1; i >= 0; i--) {
      const ec = this.activeExitCars[i];
      if (ec.waypointIdx >= ec.waypoints.length) {
        ec.mesh.group.visible = false;
        this.world.removeRigidBody(ec.body);
        if (this.selectedCarId === ec.carId) {
          this.selectCar(null);
        }
        // Dispose dynamically spawned queued cars so unlimited mode stays leak-free
        if (!ec.carId.startsWith('parked_') && !ec.carId.startsWith('ev_')) {
          const partSet = new Set(ec.mesh.clickableParts);
          this.clickableMeshes = this.clickableMeshes.filter((m) => !partSet.has(m));
          this.layerGroups.car.remove(ec.mesh.group);
          this.carRecords.delete(ec.carId);
        }
        this.activeExitCars.splice(i, 1);
        continue;
      }

      if (this.isHeldAtGate(ec.carId)) {
        const v = ec.body.linvel();
        ec.body.setLinvel({ x: 0, y: v.y, z: 0 }, true);
        ec.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        continue;
      }

      const step = ec.waypoints[ec.waypointIdx];
      const pos = ec.body.translation();
      const dx = step.pos.x - pos.x;
      const dz = step.pos.z - pos.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.45) {
        ec.waypointIdx++;
        // Flip slot light Red -> Green once car backs into the aisle
        if (!ec.vacatedSlot && ec.waypointIdx >= 1) {
          ec.vacatedSlot = true;
          const slot = this.slotVisuals.find((s) => s.config.id === ec.slotId);
          if (slot) {
            slot.state.occupied = false;
            slot.state.lightOverride = null;
            this.refreshSlotColor(slot);
            this.spawnWifiPing(slot.sensorPos, 0x22c55e);
            this.callbacks.onLogEvent(
              `Slot ${slot.config.id} kini KOSONG (Merah → Hijau) · Sensor → Gateway`
            );
            if (this.autoTelemetry) {
              this.sendGatewaySignal(() => this.emitTelemetry());
            } else {
              this.emitTelemetry();
            }
          }
        }
        continue;
      }

      const rot = ec.body.rotation();
      const q = new THREE.Quaternion(rot.x, rot.y, rot.z, rot.w);
      const euler = new THREE.Euler().setFromQuaternion(q, 'YXZ');
      const desiredYaw = Math.atan2(dx, dz);

      if (step.reverse) {
        // Reverse gear: align rear (+PI) toward desiredYaw and drive along -forward
        let diff = desiredYaw - (euler.y + Math.PI);
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const steer = THREE.MathUtils.clamp(diff * 4.5, -2.5, 2.5);
        ec.body.setAngvel({ x: 0, y: steer, z: 0 }, true);

        const speed = 4.0 * this.speedMultiplier;
        const currVel = ec.body.linvel();
        ec.body.setLinvel(
          { x: -Math.sin(euler.y) * speed, y: currVel.y, z: -Math.cos(euler.y) * speed },
          true
        );
      } else {
        let diff = desiredYaw - euler.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const steer = THREE.MathUtils.clamp(diff * 5.2, -3.5, 3.5);
        ec.body.setAngvel({ x: 0, y: steer, z: 0 }, true);

        const turnFactor = Math.max(0.25, Math.cos(Math.min(Math.abs(diff), Math.PI / 2)));
        const speed = 6.0 * turnFactor * this.speedMultiplier;
        const currVel = ec.body.linvel();
        ec.body.setLinvel(
          { x: Math.sin(euler.y) * speed, y: currVel.y, z: Math.cos(euler.y) * speed },
          true
        );
      }
      void dt;
    }
  }

  private syncActiveExitCarVisuals(dt: number): void {
    for (const ec of this.activeExitCars) {
      const pos = ec.body.translation();
      const rot = ec.body.rotation();
      ec.mesh.group.position.set(pos.x, pos.y - 0.55, pos.z);
      ec.mesh.group.quaternion.set(rot.x, rot.y, rot.z, rot.w);

      const vel = ec.body.linvel();
      const speed = Math.hypot(vel.x, vel.z);
      for (const w of ec.mesh.wheels) {
        w.rotation.x += speed * dt * 3.0;
      }
    }
  }

  private refreshSlotColor(slot: SlotVisual): void {
    const isRed = slot.state.lightOverride ?? slot.state.occupied;
    const hex = isRed ? 0xef4444 : 0x22c55e;
    slot.padMat.color.setHex(hex);
    slot.padMat.emissive.setHex(hex);
    slot.ledMat.color.setHex(hex);
    slot.ledMat.emissive.setHex(hex);
  }

  private updateGates(dt: number): void {
    const targetEnt = this.entranceGateOpen ? 1.38 : 0;
    const targetExt = this.exitGateOpen ? 1.38 : 0;
    const entRate = this.entranceGateOpen ? 12 : 18;
    const extRate = this.exitGateOpen ? 12 : 18;
    this.entranceGateAngle = THREE.MathUtils.lerp(
      this.entranceGateAngle,
      targetEnt,
      Math.min(1, dt * entRate)
    );
    this.exitGateAngle = THREE.MathUtils.lerp(
      this.exitGateAngle,
      targetExt,
      Math.min(1, dt * extRate)
    );
    if (!this.entranceGateOpen && this.entranceGateAngle < 0.02) this.entranceGateAngle = 0;
    if (!this.exitGateOpen && this.exitGateAngle < 0.02) this.exitGateAngle = 0;

    this.entranceArmPivot.rotation.z = this.entranceGateAngle;
    this.exitArmPivot.rotation.z = this.exitGateAngle;

    // Move Rapier gate collider out of the lane when gate is raised > 0.6 rad
    this.entranceGateCollider.setTranslation({
      x: -13,
      y: this.entranceGateAngle > 0.6 ? 6.0 : 0.7,
      z: -11,
    });
    this.exitGateCollider.setTranslation({
      x: -3,
      y: this.exitGateAngle > 0.6 ? 6.0 : 0.7,
      z: 14.5,
    });
  }

  private spawnWifiPing(origin: THREE.Vector3, colorHex: number, initialScale = 0.2): void {
    const ringGeo = new THREE.RingGeometry(0.32, 0.44, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(ringGeo, ringMat);
    mesh.position.set(origin.x, origin.y, origin.z);
    mesh.scale.setScalar(initialScale);
    this.layerGroups.iotSensor.add(mesh);
    this.wifiRings.push({ mesh, age: 0, maxAge: 1.35, origin: origin.clone() });
  }

  private updateWifiRings(dt: number): void {
    for (let i = this.wifiRings.length - 1; i >= 0; i--) {
      const r = this.wifiRings[i];
      r.age += dt;
      const t = r.age / r.maxAge;
      if (t >= 1) {
        this.layerGroups.iotSensor.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.wifiRings.splice(i, 1);
        continue;
      }
      const scale = 0.3 + t * 5.2;
      r.mesh.scale.setScalar(scale);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
    }
  }

  private spawnPacket(
    from: THREE.Vector3,
    to: THREE.Vector3,
    colorHex: number,
    speed: number,
    onArrive?: () => void
  ): void {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 12, 12),
      new THREE.MeshBasicMaterial({ color: colorHex })
    );
    const mid = from.clone().lerp(to, 0.5);
    mid.y += 3.2;
    mesh.position.copy(from);
    this.layerGroups.gateway.add(mesh);
    this.dataPackets.push({ mesh, p0: from.clone(), p1: mid, p2: to.clone(), progress: 0, speed, onArrive });
  }

  private updateDataPackets(dt: number): void {
    // Blink gateway LED
    const pulse = 1.0 + 0.6 * Math.sin(this.elapsed * 7.5);
    this.gatewayLedMat.emissiveIntensity = pulse;

    for (let i = this.dataPackets.length - 1; i >= 0; i--) {
      const p = this.dataPackets[i];
      p.progress += dt * p.speed;
      if (p.progress >= 1) {
        this.layerGroups.gateway.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        const cb = p.onArrive;
        this.dataPackets.splice(i, 1);
        cb?.();
        continue;
      }
      const t = p.progress;
      const inv = 1 - t;
      p.mesh.position.set(
        inv * inv * p.p0.x + 2 * inv * t * p.p1.x + t * t * p.p2.x,
        inv * inv * p.p0.y + 2 * inv * t * p.p1.y + t * t * p.p2.y,
        inv * inv * p.p0.z + 2 * inv * t * p.p1.z + t * t * p.p2.z
      );
    }
  }

  private updateEvCharging(dt: number): void {
    if (!this.evChargingActive) {
      for (const bolt of this.evBolts) bolt.material.opacity = 0.25;
      return;
    }

    // Blinking lightning bolts
    const blinkA = 0.35 + 0.65 * Math.abs(Math.sin(this.elapsed * 9.0));
    const blinkB = 0.35 + 0.65 * Math.abs(Math.cos(this.elapsed * 9.0));
    if (this.evBolts[0]) {
      this.evBolts[0].material.opacity = blinkA;
      this.evBolts[0].scale.setScalar(0.95 + blinkA * 0.25);
    }
    if (this.evBolts[1]) {
      this.evBolts[1].material.opacity = blinkB;
      this.evBolts[1].scale.setScalar(0.95 + blinkB * 0.25);
    }

    // Isi baterai tiap bay; begitu 100% mobil cabut kabel & keluar, lalu EV baru datang
    const prevRounded = this.evBatteries.map((v) => Math.round(v));
    for (const bay of this.evBays) {
      const i = bay.idx;
      if (bay.occupied && bay.currentCarId) {
        const rec = this.carRecords.get(bay.currentCarId);
        if (!rec || rec.info.status !== 'parked') continue;
        if (this.evBatteries[i] < 100) {
          this.evBatteries[i] = Math.min(100, this.evBatteries[i] + dt * (EV_CHARGE_RATES[i] ?? 2.8));
          if (this.evBatteries[i] >= 100) {
            this.callbacks.onLogEvent(`EV ${rec.info.plate} di EV${i + 1} baterai PENUH 100%`);
          }
        } else {
          bay.fullHoldTimer += dt;
          if (bay.fullHoldTimer >= EV_FULL_HOLD_SECONDS) {
            bay.fullHoldTimer = 0;
            this.exitCarById(bay.currentCarId);
          }
        }
      } else if (!bay.occupied && !bay.reservedCarId && bay.nextArrivalTimer > 0) {
        bay.nextArrivalTimer -= dt;
        if (bay.nextArrivalTimer <= 0) {
          bay.nextArrivalTimer = 0;
          this.queueArrivingEv(bay);
        }
      }
    }

    this.evBatteries.forEach((pct, i) => {
      const ratio = THREE.MathUtils.clamp(pct / 100, 0.08, 1);
      const fill = this.evFillMeshes[i];
      if (fill) {
        fill.scale.x = ratio;
        fill.position.x = -0.5 * (1 - ratio);
      }
      const mat = this.evFillMats[i];
      if (mat) {
        const col = pct > 75 ? 0x22c55e : pct > 40 ? 0x14b8a6 : 0xf59e0b;
        mat.color.setHex(col);
        mat.emissive.setHex(col);
      }
    });

    if (this.evBatteries.some((v, i) => Math.round(v) !== prevRounded[i])) {
      this.emitTelemetry();
    }
  }

  /** EV baru datang ke ENTRANCE dan memesan bay yang kosong */
  private queueArrivingEv(bay: EvBayHandle): void {
    this.addQueueCar(undefined, false, undefined, false, bay.idx);
    const queued = this.entranceQueue[this.entranceQueue.length - 1];
    if (queued && queued.evBayIdx === bay.idx) {
      bay.reservedCarId = queued.carId;
    }
  }

  private updateSolarSunlight(dt: number): void {
    this.sunSweepTime += dt * 0.45 * this.sunIntensity;
    const sweep = (this.sunSweepTime % 1) * 9.0 - 18.1;
    this.solarShimmerMesh.position.x = sweep;
    (this.solarShimmerMesh.material as THREE.MeshBasicMaterial).opacity =
      0.18 + 0.28 * this.sunIntensity;

    this.sunBeams.forEach((beam, idx) => {
      const mat = beam.material as THREE.MeshBasicMaterial;
      mat.opacity = (0.07 + 0.08 * Math.sin(this.elapsed * 2.2 + idx)) * this.sunIntensity;
    });

    const sunScale = 0.8 + 0.35 * this.sunIntensity + 0.06 * Math.sin(this.elapsed * 3);
    this.sunOrb.scale.setScalar(sunScale);
  }

  public emitTelemetry(): void {
    let zoneAAvail = 0;
    let zoneAOcc = 0;
    let zoneBAvail = 0;
    let zoneBOcc = 0;

    const slots = this.slotVisuals.map((s) => {
      if (s.config.zone === 'A') {
        if (s.state.occupied) zoneAOcc++;
        else zoneAAvail++;
      } else {
        if (s.state.occupied) zoneBOcc++;
        else zoneBAvail++;
      }
      return { ...s.state };
    });

    const activeEvCount = this.evBays.filter((b) => b.occupied).length;

    this.updateSlotBoard({
      available: zoneAAvail + zoneBAvail,
      total: this.slotVisuals.length,
      zoneAAvail,
      zoneBAvail,
      evAvail: this.evBays.length - activeEvCount,
      evTotal: this.evBays.length,
    });

    this.callbacks.onTelemetryChange({
      totalAvailable: zoneAAvail + zoneBAvail,
      totalOccupied: zoneAOcc + zoneBOcc,
      zoneAAvail,
      zoneAOcc,
      zoneBAvail,
      zoneBOcc,
      evChargingCount: activeEvCount,
      evBatteries: [Math.round(this.evBatteries[0]), Math.round(this.evBatteries[1])],
      solarKw: solarOutputKw(this.sunIntensity),
      slots,
    });
  }

  private updateCarTimersAndScanners(dt: number): void {
    // Animate 3D laser scan beams at Entrance and Exit
    if (this.entranceScanTimer > 0) {
      this.entranceScanTimer = Math.max(0, this.entranceScanTimer - dt);
      const pulse = 0.25 + 0.5 * Math.abs(Math.sin(this.elapsed * 14));
      (this.entranceScanBeam.material as THREE.MeshBasicMaterial).opacity = pulse;
    } else {
      (this.entranceScanBeam.material as THREE.MeshBasicMaterial).opacity = 0;
    }

    if (this.exitScanTimer > 0) {
      this.exitScanTimer = Math.max(0, this.exitScanTimer - dt);
      const pulse = 0.25 + 0.5 * Math.abs(Math.sin(this.elapsed * 14));
      (this.exitScanBeam.material as THREE.MeshBasicMaterial).opacity = pulse;
    } else {
      (this.exitScanBeam.material as THREE.MeshBasicMaterial).opacity = 0;
    }

    // Keep selection ring tracking selected car (e.g. if Hero Car is moving)
    if (this.selectedCarId) {
      const rec = this.carRecords.get(this.selectedCarId);
      if (rec) {
        this.selectionRing.position.set(rec.group.position.x, 0.09, rec.group.position.z);
        const s = 1.0 + 0.06 * Math.sin(this.elapsed * 5);
        this.selectionRing.scale.setScalar(s);
      }
    }

    // Tick parkedSeconds once per real second
    this.carTickAccum += dt;
    if (this.carTickAccum >= 1.0) {
      const step = Math.floor(this.carTickAccum);
      this.carTickAccum -= step;

      for (const [, rec] of this.carRecords) {
        if (rec.info.status === 'parked' || rec.info.status === 'entering') {
          rec.info.parkedSeconds += step;
          if (rec.info.isEV && this.evChargingActive && rec.info.status === 'parked') {
            rec.info.chargingKwh = Number((rec.info.chargingKwh + 0.02 * step).toFixed(2));
          }
        }
      }

      if (this.selectedCarId) {
        const sel = this.carRecords.get(this.selectedCarId);
        if (sel) {
          this.callbacks.onSelectedCarUpdate({ ...sel.info });
        }
      }
    }
  }
}

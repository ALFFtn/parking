export type LayerId =
  | 'car'
  | 'gate'
  | 'slotLights'
  | 'iotSensor'
  | 'gateway'
  | 'appLink'
  | 'evCharging'
  | 'solarPanel';

export type ZoneId = 'A' | 'B';

export interface SlotConfig {
  id: string;
  zone: ZoneId;
  x: number;
  z: number;
  facingZ: number; // +1 faces +Z, -1 faces -Z
  initiallyOccupied: boolean;
  parkedColor?: number;
  plate?: string;
  vehicleType?: string;
  initialParkedSeconds?: number;
}

export interface SlotRuntimeState {
  id: string;
  zone: ZoneId;
  occupied: boolean;
  lightOverride: boolean | null; // allows manual Green/Red testing per layer
}

export interface LayerMeta {
  id: LayerId;
  name: string;
  subtitle: string;
  icon: string;
  badgeBg: string;
  badgeColor: string;
  actionLabel: string;
  hasElevation: boolean;
}

export interface TelemetrySnapshot {
  totalAvailable: number;
  totalOccupied: number;
  zoneAAvail: number;
  zoneAOcc: number;
  zoneBAvail: number;
  zoneBOcc: number;
  evChargingCount: number;
  evBatteries: [number, number];
  solarKw: number;
  slots: SlotRuntimeState[];
}

export interface ParkedCarInfo {
  carId: string;
  plate: string;
  vehicleType: string;
  slotId: string;
  isEV: boolean;
  status: 'ready' | 'entering' | 'parked' | 'exiting';
  parkedSeconds: number;
  entryTimestamp: string;
  chargingKwh: number;
}

export interface PlateScanEvent {
  direction: 'ENTRANCE' | 'EXIT';
  plate: string;
  vehicleType: string;
  timestamp: string;
  confidence: number;
  slotId?: string;
  durationSec?: number;
  estimatedFee?: number;
}

export interface GateCounterEvent {
  direction: 'IN' | 'OUT';
  plate: string;
  timestamp: string;
}

export interface GateCounterSnapshot {
  entered: number; // kendaraan yang sudah melewati palang ENTRANCE
  exited: number; // kendaraan yang sudah melewati palang EXIT
  inside: number; // kendaraan di dalam area parkir saat ini
  lastEvent: GateCounterEvent | null;
}

/**
 * Model daya surya yang konsisten dengan kanopi carport di simulasi:
 * 8 panel x 550 Wp = 4,4 kWp. Daya = kWp x (iradiasi / 1000 W/m²) x rugi sistem.
 * Slider "Solar Sunlight Intensity" 150% dianggap matahari terik (1000 W/m², kondisi STC),
 * jadi 100% (bawaan) = ±667 W/m², kira-kira pagi menjelang siang.
 */
export const SOLAR_PANEL_COUNT = 8;
export const SOLAR_PANEL_WP = 550;
export const SOLAR_ARRAY_KWP = (SOLAR_PANEL_COUNT * SOLAR_PANEL_WP) / 1000; // 4,4 kWp
export const SOLAR_SYSTEM_DERATE = 0.85; // suhu, debu, kabel, dan efisiensi inverter
export const SOLAR_PEAK_INTENSITY = 1.5; // nilai slider yang setara 1000 W/m²

export function solarIrradiance(sunIntensity: number): number {
  return Math.round((Math.max(0, sunIntensity) / SOLAR_PEAK_INTENSITY) * 1000);
}

export function solarOutputKw(sunIntensity: number): number {
  const irr = Math.min(1, Math.max(0, sunIntensity) / SOLAR_PEAK_INTENSITY);
  return Number((SOLAR_ARRAY_KWP * irr * SOLAR_SYSTEM_DERATE).toFixed(1));
}

/** Free parking spaces shown to drivers on the Entrance gate board */
export interface SlotAvailability {
  available: number;
  total: number;
  zoneAAvail: number;
  zoneBAvail: number;
  evAvail: number;
  evTotal: number;
}

export function calculateParkingFee(
  totalSeconds: number,
  isEV = false,
  chargingKwh = 0
): {
  hoursBilled: number;
  parkingFee: number;
  evFee: number;
  totalFee: number;
} {
  if (totalSeconds <= 0) {
    return { hoursBilled: 0, parkingFee: 0, evFee: 0, totalFee: 0 };
  }
  const hoursBilled = Math.max(1, Math.ceil(totalSeconds / 3600));
  const parkingFee = 5000 + Math.max(0, hoursBilled - 1) * 3000;
  const evFee = isEV ? Math.round(chargingKwh * 2500) : 0;
  return {
    hoursBilled,
    parkingFee,
    evFee,
    totalFee: parkingFee + evFee,
  };
}

export function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

export function formatDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}j ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}d`;
}

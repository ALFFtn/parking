import * as THREE from 'three';

export function createSignTexture(
  text: string,
  options: {
    bg?: string;
    fg?: string;
    border?: string;
    width?: number;
    height?: number;
    fontSize?: number;
  } = {}
): THREE.CanvasTexture {
  const width = options.width ?? 512;
  const height = options.height ?? 160;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = options.bg ?? '#ffffff';
  ctx.beginPath();
  ctx.roundRect(6, 6, width - 12, height - 12, 22);
  ctx.fill();

  if (options.border) {
    ctx.lineWidth = 8;
    ctx.strokeStyle = options.border;
    ctx.stroke();
  }

  ctx.fillStyle = options.fg ?? '#0f172a';
  ctx.font = `800 ${options.fontSize ?? 64}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width / 2, height / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createSolarPanelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, '#1e3a8a');
  grad.addColorStop(0.5, '#1d4ed8');
  grad.addColorStop(1, '#172554');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle cell grid
  ctx.strokeStyle = 'rgba(191, 219, 254, 0.55)';
  ctx.lineWidth = 3;
  const cols = 8;
  const rows = 4;
  for (let c = 0; c <= cols; c++) {
    const x = (c * 512) / cols;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    const y = (r * 256) / rows;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Outer aluminum frame
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 246);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createBarrierStripeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  const stripes = 10;
  const w = 512 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#ef4444' : '#ffffff';
    ctx.fillRect(i * w, 0, w, 64);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLightningSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 128, 128);
  // Glow circle
  const rad = ctx.createRadialGradient(64, 64, 6, 64, 64, 58);
  rad.addColorStop(0, 'rgba(250, 204, 21, 0.9)');
  rad.addColorStop(0.5, 'rgba(56, 189, 248, 0.35)');
  rad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 128, 128);

  // Bolt
  ctx.fillStyle = '#fde047';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(72, 16);
  ctx.lineTo(36, 70);
  ctx.lineTo(62, 70);
  ctx.lineTo(52, 112);
  ctx.lineTo(94, 54);
  ctx.lineTo(66, 54);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWifiIconTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  ctx.strokeStyle = '#0ea5e9';
  ctx.lineCap = 'round';
  ctx.lineWidth = 8;

  for (const r of [22, 38, 54]) {
    ctx.beginPath();
    ctx.arc(64, 88, r, -Math.PI * 0.78, -Math.PI * 0.22);
    ctx.stroke();
  }
  ctx.fillStyle = '#0284c7';
  ctx.beginPath();
  ctx.arc(64, 92, 8, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLicensePlateTexture(plate: string, isEV = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 256, 80);

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 74);

  // Indonesian EV blue bottom strip if EV
  if (isEV) {
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(6, 58, 244, 16);
  }

  ctx.fillStyle = '#0f172a';
  ctx.font = '800 34px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(plate, 128, isEV ? 32 : 40);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createGateBoardCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  return canvas;
}

/**
 * Draws the driver-facing LED board at the Entrance gate: how many parking slots are free,
 * with a per-zone breakdown, or a PENUH (full) state when none are left.
 * `highlight` briefly lights up the main number right after it changes.
 */
export function drawSlotAvailabilityBoard(
  canvas: HTMLCanvasElement,
  data: {
    available: number;
    total: number;
    zoneAAvail: number;
    zoneBAvail: number;
    evAvail: number;
    evTotal: number;
  },
  highlight = false
): void {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  const full = data.available <= 0;
  const accent = full ? '#f87171' : '#4ade80';
  ctx.clearRect(0, 0, w, h);

  // Panel body
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(6, 6, w - 12, h - 12, 26);
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = full ? '#dc2626' : '#2563eb';
  ctx.stroke();

  // Header
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 38px Inter, system-ui, sans-serif';
  ctx.fillText('SLOT PARKIR', 36, 52);

  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(w - 112, 52, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#86efac';
  ctx.font = '700 26px Inter, system-ui, sans-serif';
  ctx.fillText('LIVE', w - 94, 53);

  ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.fillRect(30, 88, w - 60, 3);

  // Main figure: free slots, or PENUH
  if (highlight) {
    ctx.fillStyle = full ? 'rgba(248, 113, 113, 0.16)' : 'rgba(74, 222, 128, 0.16)';
    ctx.beginPath();
    ctx.roundRect(30, 102, w - 60, 150, 18);
    ctx.fill();
  }

  if (full) {
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = '800 104px Inter, system-ui, sans-serif';
    ctx.fillText('PENUH', w / 2, 166);
    ctx.fillStyle = '#fecaca';
    ctx.font = '700 26px Inter, system-ui, sans-serif';
    ctx.fillText('Tidak ada slot kosong', w / 2, 230);
  } else {
    ctx.textAlign = 'right';
    ctx.fillStyle = accent;
    ctx.font = "700 128px 'JetBrains Mono', ui-monospace, monospace";
    ctx.fillText(String(data.available), 290, 180);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 40px Inter, system-ui, sans-serif';
    ctx.fillText('SLOT KOSONG', 318, 152);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 28px Inter, system-ui, sans-serif';
    ctx.fillText(`dari ${data.total} slot`, 318, 204);
  }

  // Breakdown row: Zona A · Zona B · EV
  const chips: { label: string; value: number; color: string }[] = [
    { label: 'ZONA A', value: data.zoneAAvail, color: '#4ade80' },
    { label: 'ZONA B', value: data.zoneBAvail, color: '#4ade80' },
    { label: 'EV', value: data.evAvail, color: '#2dd4bf' },
  ];
  const chipW = (w - 60 - 2 * 14) / chips.length;
  chips.forEach((chip, i) => {
    const x0 = 30 + i * (chipW + 14);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.beginPath();
    ctx.roundRect(x0, 268, chipW, 62, 14);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 24px Inter, system-ui, sans-serif';
    ctx.fillText(chip.label, x0 + 16, 300);

    ctx.textAlign = 'right';
    ctx.fillStyle = chip.value > 0 ? chip.color : '#f87171';
    ctx.font = "700 36px 'JetBrains Mono', ui-monospace, monospace";
    ctx.fillText(String(chip.value), x0 + chipW - 16, 301);
  });
}

export type PaymentReaderScreenState = 'idle' | 'wait' | 'busy' | 'ok' | 'fail';

export function createPaymentReaderCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 220;
  return canvas;
}

/**
 * Layar kecil reader e-money di gerbang ENTRANCE/EXIT (sisi pengemudi).
 * Warna latar mengikuti status: biru = siap, kuning = tagihan/menunggu tap, ungu = proses,
 * hijau = lunas, merah = ditolak.
 */
export function drawPaymentReaderScreen(
  canvas: HTMLCanvasElement,
  state: PaymentReaderScreenState,
  line1: string,
  line2: string,
  terminalId = 'EXIT-01'
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const palette: Record<PaymentReaderScreenState, { bg: string; fg: string; sub: string }> = {
    idle: { bg: '#0b1b33', fg: '#7dd3fc', sub: '#94a3b8' },
    wait: { bg: '#2a1f05', fg: '#fde047', sub: '#fef3c7' },
    busy: { bg: '#1e1b4b', fg: '#c4b5fd', sub: '#e0e7ff' },
    ok: { bg: '#052e16', fg: '#4ade80', sub: '#dcfce7' },
    fail: { bg: '#3b0a0a', fg: '#f87171', sub: '#fee2e2' },
  };
  const c = palette[state];
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  // Logo NFC sederhana (tiga busur)
  ctx.strokeStyle = c.fg;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(34, 44, 10 + i * 11, -Math.PI / 4, Math.PI / 4);
    ctx.stroke();
  }
  ctx.fillStyle = c.sub;
  ctx.font = '600 20px Inter, system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(terminalId, w - 16, 30);

  ctx.textAlign = 'center';
  ctx.fillStyle = c.fg;
  let size = 50;
  ctx.font = `800 ${size}px Inter, system-ui, sans-serif`;
  while (ctx.measureText(line1).width > w - 28 && size > 26) {
    size -= 2;
    ctx.font = `800 ${size}px Inter, system-ui, sans-serif`;
  }
  ctx.fillText(line1, w / 2, 118);

  ctx.fillStyle = c.sub;
  let subSize = 24;
  ctx.font = `600 ${subSize}px Inter, system-ui, sans-serif`;
  while (ctx.measureText(line2).width > w - 24 && subSize > 13) {
    subSize -= 1;
    ctx.font = `600 ${subSize}px Inter, system-ui, sans-serif`;
  }
  ctx.fillText(line2, w / 2, 176);
}

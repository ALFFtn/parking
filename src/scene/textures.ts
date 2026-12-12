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

export function createGateCounterCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  return canvas;
}

/**
 * Draws the LED-style "GATE COUNTER" board shown next to the Entrance gate.
 * `highlight` briefly lights up the column that just changed.
 */
export function drawGateCounterBoard(
  canvas: HTMLCanvasElement,
  data: { entered: number; exited: number; inside: number },
  highlight: 'IN' | 'OUT' | null = null
): void {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Panel body
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(6, 6, w - 12, h - 12, 26);
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#2563eb';
  ctx.stroke();

  // Header
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 40px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('GATE COUNTER', 36, 54);

  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(w - 112, 54, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#86efac';
  ctx.font = '700 26px Inter, system-ui, sans-serif';
  ctx.fillText('LIVE', w - 94, 55);

  ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.fillRect(30, 92, w - 60, 3);

  // Columns: MASUK · KELUAR · DI DALAM
  const columns: { key: 'IN' | 'OUT' | 'INSIDE'; label: string; value: number; color: string; glow: string }[] = [
    { key: 'IN', label: 'MASUK', value: data.entered, color: '#4ade80', glow: 'rgba(74, 222, 128, 0.18)' },
    { key: 'OUT', label: 'KELUAR', value: data.exited, color: '#f87171', glow: 'rgba(248, 113, 113, 0.18)' },
    { key: 'INSIDE', label: 'DI DALAM', value: data.inside, color: '#38bdf8', glow: 'rgba(56, 189, 248, 0.18)' },
  ];
  const colW = (w - 60) / columns.length;
  columns.forEach((col, i) => {
    const x0 = 30 + i * colW;
    const cx = x0 + colW / 2;

    if (highlight === col.key || (highlight && col.key === 'INSIDE')) {
      ctx.fillStyle = col.glow;
      ctx.beginPath();
      ctx.roundRect(x0 + 8, 108, colW - 16, h - 132, 18);
      ctx.fill();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = col.color;
    ctx.font = '800 30px Inter, system-ui, sans-serif';
    ctx.fillText(col.label, cx, 140);

    ctx.font = "700 112px 'JetBrains Mono', ui-monospace, monospace";
    ctx.fillText(String(col.value), cx, 246);

    if (i > 0) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.fillRect(x0, 118, 2, h - 150);
    }
  });
}

import { LayerId, LayerMeta } from '../types';

export const LAYER_METAS: LayerMeta[] = [
  {
    id: 'car',
    name: 'Mobil (Car)',
    subtitle: 'ENTRANCE → muter → slot kosong',
    icon: '🚗',
    badgeBg: '#dbeafe',
    badgeColor: '#1d4ed8',
    actionLabel: '▶ Jalan',
    hasElevation: true,
  },
  {
    id: 'gate',
    name: 'Palang / Gate',
    subtitle: 'Naik-turun otomatis / manual',
    icon: '🚧',
    badgeBg: '#fee2e2',
    badgeColor: '#b91c1c',
    actionLabel: '↕ Naik/Turun',
    hasElevation: true,
  },
  {
    id: 'slotLights',
    name: 'Lampu Slot',
    subtitle: 'Hijau ↔ Merah pas parkir',
    icon: '💡',
    badgeBg: '#dcfce7',
    badgeColor: '#15803d',
    actionLabel: '🔄 Uji Warna',
    hasElevation: true,
  },
  {
    id: 'iotSensor',
    name: 'Sensor IoT',
    subtitle: 'Efek ping / gelombang wifi',
    icon: '📶',
    badgeBg: '#e0f2fe',
    badgeColor: '#0369a1',
    actionLabel: '📡 Ping Wi-Fi',
    hasElevation: true,
  },
  {
    id: 'gateway',
    name: 'IoT Gateway',
    subtitle: 'Kirim paket sinyal ke App',
    icon: '🛰️',
    badgeBg: '#e0e7ff',
    badgeColor: '#4338ca',
    actionLabel: '⚡ Kirim Sinyal',
    hasElevation: true,
  },
  {
    id: 'appLink',
    name: 'App di Kanan',
    subtitle: 'Available 10→9, Occupied 4→5',
    icon: '📱',
    badgeBg: '#f1f5f9',
    badgeColor: '#0f172a',
    actionLabel: '✨ Pulse App',
    hasElevation: false,
  },
  {
    id: 'evCharging',
    name: 'EV Charging',
    subtitle: 'Petir kedip + baterai ngisi',
    icon: '⚡',
    badgeBg: '#ccfbf1',
    badgeColor: '#0f766e',
    actionLabel: '🔋 Toggle Cas',
    hasElevation: true,
  },
  {
    id: 'solarPanel',
    name: 'Solar Carport',
    subtitle: 'Kanopi surya di atas EV Charging',
    icon: '☀️',
    badgeBg: '#fef3c7',
    badgeColor: '#b45309',
    actionLabel: '☀ Sinar Surya',
    hasElevation: true,
  },
];

export interface LayerPanelCallbacks {
  onTriggerLayer: (id: LayerId) => void;
  onToggleVisibility: (id: LayerId, visible: boolean) => void;
  onElevationChange: (id: LayerId, yOffset: number) => void;
  onRunAutoDemo: () => void;
  onResetAll: () => void;
  onAddQueueCar: () => void;
  onToggleUnlimited: (enabled: boolean) => void;
}

export class LayerPanel {
  private listEl = document.getElementById('layer-list')!;
  private panelEl = document.getElementById('layer-panel')!;
  private chevronEl = document.getElementById('panel-chevron')!;
  private autoDemoBtn = document.getElementById('btn-auto-demo') as HTMLButtonElement;
  private resetBtn = document.getElementById('btn-reset-all') as HTMLButtonElement;
  private addQueueBtn = document.getElementById('btn-add-queue') as HTMLButtonElement;
  private unlimitedBtn = document.getElementById('btn-unlimited-toggle') as HTMLButtonElement;
  private queueBadge = document.getElementById('queue-count-badge')!;
  private unlimitedEnabled = true;
  private visState: Record<LayerId, boolean> = {
    car: true,
    gate: true,
    slotLights: true,
    iotSensor: true,
    gateway: true,
    appLink: true,
    evCharging: true,
    solarPanel: true,
  };
  private actionBtns = new Map<LayerId, HTMLButtonElement>();
  private sliders = new Map<LayerId, HTMLInputElement>();
  private sliderVals = new Map<LayerId, HTMLElement>();
  private visBtns = new Map<LayerId, HTMLButtonElement>();

  constructor(private callbacks: LayerPanelCallbacks) {
    this.render();
    this.bindHeaderActions();
  }

  private bindHeaderActions(): void {
    document.getElementById('btn-toggle-panel')?.addEventListener('click', () => {
      const collapsed = this.panelEl.classList.toggle('collapsed');
      this.chevronEl.textContent = collapsed ? '+' : '−';
    });

    this.autoDemoBtn.addEventListener('click', () => this.callbacks.onRunAutoDemo());
    this.resetBtn.addEventListener('click', () => this.callbacks.onResetAll());
    this.addQueueBtn?.addEventListener('click', () => this.callbacks.onAddQueueCar());
    this.unlimitedBtn?.addEventListener('click', () => {
      this.unlimitedEnabled = !this.unlimitedEnabled;
      this.unlimitedBtn.classList.toggle('active', this.unlimitedEnabled);
      this.unlimitedBtn.textContent = this.unlimitedEnabled ? '♾ Unlimited: ON' : '♾ Unlimited: OFF';
      this.callbacks.onToggleUnlimited(this.unlimitedEnabled);
    });
  }

  private render(): void {
    this.listEl.innerHTML = '';

    for (const meta of LAYER_METAS) {
      const card = document.createElement('div');
      card.className = 'layer-card';
      card.dataset.layer = meta.id;

      const top = document.createElement('div');
      top.className = 'layer-top';

      const titleGroup = document.createElement('div');
      titleGroup.className = 'layer-title-group';
      titleGroup.innerHTML = `
        <div class="layer-badge" style="background:${meta.badgeBg};color:${meta.badgeColor}">${meta.icon}</div>
        <div style="min-width:0">
          <div class="layer-name">${meta.name}</div>
          <div class="layer-sub">${meta.subtitle}</div>
        </div>
      `;

      const rightControls = document.createElement('div');
      rightControls.className = 'layer-controls-right';

      const visBtn = document.createElement('button');
      visBtn.className = 'vis-btn';
      visBtn.title = 'Tampilkan / Sembunyikan Layer';
      visBtn.textContent = '👁';
      visBtn.addEventListener('click', () => {
        this.visState[meta.id] = !this.visState[meta.id];
        visBtn.classList.toggle('off', !this.visState[meta.id]);
        this.callbacks.onToggleVisibility(meta.id, this.visState[meta.id]);
      });
      this.visBtns.set(meta.id, visBtn);

      const actionBtn = document.createElement('button');
      actionBtn.className = 'action-btn';
      actionBtn.textContent = meta.actionLabel;
      actionBtn.addEventListener('click', () => {
        card.classList.add('active-layer');
        setTimeout(() => card.classList.remove('active-layer'), 700);
        this.callbacks.onTriggerLayer(meta.id);
      });
      this.actionBtns.set(meta.id, actionBtn);

      rightControls.append(visBtn, actionBtn);
      top.append(titleGroup, rightControls);
      card.appendChild(top);

      if (meta.hasElevation) {
        const sliderRow = document.createElement('div');
        sliderRow.className = 'layer-slider-row';

        const lbl = document.createElement('span');
        lbl.textContent = 'Angkat Layer (Y)';

        const slider = document.createElement('input');
        slider.type = 'range';
        slider.min = '0';
        slider.max = '4';
        slider.step = '0.1';
        slider.value = '0';

        const valEl = document.createElement('span');
        valEl.className = 'layer-offset-val';
        valEl.textContent = '0.0m';

        slider.addEventListener('input', () => {
          const v = Number(slider.value);
          valEl.textContent = `${v.toFixed(1)}m`;
          this.callbacks.onElevationChange(meta.id, v);
        });

        this.sliders.set(meta.id, slider);
        this.sliderVals.set(meta.id, valEl);

        sliderRow.append(lbl, slider, valEl);
        card.appendChild(sliderRow);
      }

      this.listEl.appendChild(card);
    }
  }

  public setCarButtonLabel(label: string): void {
    const btn = this.actionBtns.get('car');
    if (btn) btn.textContent = label;
  }

  public setAutoDemoRunning(running: boolean): void {
    this.autoDemoBtn.classList.toggle('running', running);
    this.autoDemoBtn.textContent = running ? '⏳ Simulasi Berjalan...' : '▶ Jalankan Simulasi Penuh';
  }

  public setQueueCount(count: number): void {
    if (this.queueBadge) {
      this.queueBadge.textContent = this.unlimitedEnabled
        ? `Antrian: ${count} (∞)`
        : `Antrian: ${count}`;
    }
  }

  public resetControls(): void {
    for (const id of Object.keys(this.visState) as LayerId[]) {
      this.visState[id] = true;
      this.visBtns.get(id)?.classList.remove('off');
      const s = this.sliders.get(id);
      if (s) s.value = '0';
      const v = this.sliderVals.get(id);
      if (v) v.textContent = '0.0m';
    }
    this.setCarButtonLabel('▶ Jalan');
    this.setAutoDemoRunning(false);
  }
}

import { SOLAR_ARRAY_KWP, TelemetrySnapshot } from '../types';

export interface AppSettingsHandlers {
  onSpeedChange: (val: number) => void;
  onSunChange: (val: number) => void;
  onAutoTelemetryChange: (val: boolean) => void;
  onPhysicsDebugChange: (val: boolean) => void;
}

export class AppDashboard {
  private phoneFrame = document.getElementById('phone-frame')!;
  private rxBadge = document.getElementById('gateway-rx-badge')!;

  private valAvailable = document.getElementById('val-available')!;
  private valOccupied = document.getElementById('val-occupied')!;
  private valEv = document.getElementById('val-ev')!;

  private cardAvailable = document.getElementById('card-available')!;
  private cardOccupied = document.getElementById('card-occupied')!;

  private zoneAAvail = document.getElementById('zone-a-avail')!;
  private zoneAOcc = document.getElementById('zone-a-occ')!;
  private zoneBAvail = document.getElementById('zone-b-avail')!;
  private zoneBOcc = document.getElementById('zone-b-occ')!;
  private zoneARow = document.getElementById('zone-a-row')!;
  private zoneBRow = document.getElementById('zone-b-row')!;
  private evStationText = document.getElementById('ev-station-text')!;

  private evAvgPct = document.getElementById('ev-avg-pct')!;
  private appSolarKw = document.getElementById('app-solar-kw')!;
  private appGatewayStatus = document.getElementById('app-gateway-status')!;
  private eventFeed = document.getElementById('app-event-feed')!;

  // Analytics elements
  private anaOccPct = document.getElementById('ana-occ-pct')!;
  private anaOccBar = document.getElementById('ana-occ-bar')!;
  private anaEv1Pct = document.getElementById('ana-ev1-pct')!;
  private anaEv1Bar = document.getElementById('ana-ev1-bar')!;
  private anaEv2Pct = document.getElementById('ana-ev2-pct')!;
  private anaEv2Bar = document.getElementById('ana-ev2-bar')!;
  private anaSolarPct = document.getElementById('ana-solar-pct')!;
  private anaSolarBar = document.getElementById('ana-solar-bar')!;
  private miniSlotGrid = document.getElementById('mini-slot-grid')!;

  private lastAvailable = -1;
  private lastOccupied = -1;
  private lastZoneAOcc = -1;
  private lastZoneBOcc = -1;

  constructor(settings: AppSettingsHandlers) {
    this.setupNavTabs();
    this.setupSettings(settings);
    this.updateClock();
    setInterval(() => this.updateClock(), 15000);
  }

  private updateClock(): void {
    const el = document.getElementById('app-clock');
    if (!el) return;
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    el.textContent = `${hh}:${mm}`;
  }

  private setupNavTabs(): void {
    const btns = document.querySelectorAll<HTMLButtonElement>('.app-bottom-nav .nav-btn');
    const tabs: Record<string, HTMLElement | null> = {
      home: document.getElementById('app-tab-home'),
      analytics: document.getElementById('app-tab-analytics'),
      payment: document.getElementById('app-tab-payment'),
      settings: document.getElementById('app-tab-settings'),
    };

    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab ?? 'home';
        btns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        for (const [key, panel] of Object.entries(tabs)) {
          panel?.classList.toggle('hidden', key !== target);
        }
      });
    });
  }

  private setupSettings(handlers: AppSettingsHandlers): void {
    const speedInput = document.getElementById('setting-speed') as HTMLInputElement;
    const sunInput = document.getElementById('setting-sun') as HTMLInputElement;
    const autoTel = document.getElementById('setting-auto-telemetry') as HTMLInputElement;
    const debugPhys = document.getElementById('setting-debug-physics') as HTMLInputElement;

    speedInput?.addEventListener('input', () => handlers.onSpeedChange(Number(speedInput.value)));
    sunInput?.addEventListener('input', () => handlers.onSunChange(Number(sunInput.value)));
    autoTel?.addEventListener('change', () => handlers.onAutoTelemetryChange(autoTel.checked));
    debugPhys?.addEventListener('change', () => handlers.onPhysicsDebugChange(debugPhys.checked));
  }

  public flashSignal(): void {
    this.phoneFrame.classList.add('signal-flash');
    this.rxBadge.classList.add('rx-active');
    this.appGatewayStatus.textContent = 'Syncing packet · -38 dBm';
    setTimeout(() => {
      this.phoneFrame.classList.remove('signal-flash');
      this.rxBadge.classList.remove('rx-active');
      this.appGatewayStatus.textContent = 'Connected · -42 dBm';
    }, 650);
  }

  public pushLog(message: string): void {
    const item = document.createElement('div');
    item.className = 'event-item new';
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    item.textContent = `[${ts}] ${message}`;
    this.eventFeed.prepend(item);

    while (this.eventFeed.children.length > 12) {
      this.eventFeed.lastElementChild?.remove();
    }
    setTimeout(() => item.classList.remove('new'), 1400);
  }

  public updateTelemetry(data: TelemetrySnapshot): void {
    if (this.lastAvailable !== -1 && data.totalAvailable !== this.lastAvailable) {
      this.popElement(this.cardAvailable);
    }
    if (this.lastOccupied !== -1 && data.totalOccupied !== this.lastOccupied) {
      this.popElement(this.cardOccupied);
    }
    if (this.lastZoneAOcc !== -1 && data.zoneAOcc !== this.lastZoneAOcc) {
      this.highlightRow(this.zoneARow);
    }
    if (this.lastZoneBOcc !== -1 && data.zoneBOcc !== this.lastZoneBOcc) {
      this.highlightRow(this.zoneBRow);
    }

    this.lastAvailable = data.totalAvailable;
    this.lastOccupied = data.totalOccupied;
    this.lastZoneAOcc = data.zoneAOcc;
    this.lastZoneBOcc = data.zoneBOcc;

    this.valAvailable.textContent = String(data.totalAvailable);
    this.valOccupied.textContent = String(data.totalOccupied);
    this.valEv.textContent = String(data.evChargingCount);

    this.zoneAAvail.textContent = `${data.zoneAAvail} Available`;
    this.zoneAOcc.textContent = `${data.zoneAOcc} Occupied`;
    this.zoneBAvail.textContent = `${data.zoneBAvail} Available`;
    this.zoneBOcc.textContent = `${data.zoneBOcc} Occupied`;
    this.evStationText.textContent = `${data.evChargingCount} Charging`;

    const avgEv = Math.round((data.evBatteries[0] + data.evBatteries[1]) / 2);
    this.evAvgPct.textContent = `${avgEv}%`;
    this.appSolarKw.textContent = `${data.solarKw} kW`;

    // Analytics
    const total = data.totalAvailable + data.totalOccupied;
    const occPct = total > 0 ? Math.round((data.totalOccupied / total) * 100) : 0;
    this.anaOccPct.textContent = `${occPct}%`;
    this.anaOccBar.style.width = `${occPct}%`;

    this.anaEv1Pct.textContent = `${data.evBatteries[0]}%`;
    this.anaEv1Bar.style.width = `${data.evBatteries[0]}%`;
    this.anaEv2Pct.textContent = `${data.evBatteries[1]}%`;
    this.anaEv2Bar.style.width = `${data.evBatteries[1]}%`;

    // Persentase terhadap kapasitas puncak array (4,4 kWp)
    const solarPct = Math.min(100, Math.round((data.solarKw / SOLAR_ARRAY_KWP) * 100));
    this.anaSolarPct.textContent = `${solarPct}%`;
    this.anaSolarBar.style.width = `${solarPct}%`;

    // Mini slot grid
    this.miniSlotGrid.innerHTML = '';
    for (const s of data.slots) {
      const pill = document.createElement('div');
      pill.className = `mini-slot-pill ${s.occupied ? 'occ' : 'avail'}`;
      pill.textContent = s.id;
      this.miniSlotGrid.appendChild(pill);
    }
  }

  private popElement(el: HTMLElement): void {
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
    setTimeout(() => el.classList.remove('pop'), 900);
  }

  private highlightRow(el: HTMLElement): void {
    el.classList.add('highlight');
    setTimeout(() => el.classList.remove('highlight'), 1100);
  }
}

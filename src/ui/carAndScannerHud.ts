import {
  ParkedCarInfo,
  PlateScanEvent,
  calculateParkingFee,
  formatDuration,
  formatRupiah,
} from '../types';

export interface HudCallbacks {
  onAddSimulatedHour: (carId: string) => void;
  onRequestExitCar: (carId: string) => void;
  onDeselectCar: () => void;
}

export class CarAndScannerHud {
  // ANPR elements
  private anprOverlay = document.getElementById('anpr-overlay')!;
  private anprBadge = document.getElementById('anpr-badge')!;
  private anprConf = document.getElementById('anpr-conf')!;
  private anprPlateBox = document.getElementById('anpr-plate-box')!;
  private anprPlateText = document.getElementById('anpr-plate-text')!;
  private anprDirection = document.getElementById('anpr-direction')!;
  private anprVehicle = document.getElementById('anpr-vehicle')!;
  private anprTime = document.getElementById('anpr-time')!;
  private anprFeeRow = document.getElementById('anpr-fee-row')!;
  private anprFeeText = document.getElementById('anpr-fee-text')!;

  // Car Inspector elements
  private ciCard = document.getElementById('car-inspector-card')!;
  private ciPlate = document.getElementById('ci-plate')!;
  private ciSlot = document.getElementById('ci-slot')!;
  private ciVehicleStatus = document.getElementById('ci-vehicle-status')!;
  private ciEntryTime = document.getElementById('ci-entry-time')!;
  private ciDuration = document.getElementById('ci-duration')!;
  private ciHoursBilled = document.getElementById('ci-hours-billed')!;
  private ciParkingFee = document.getElementById('ci-parking-fee')!;
  private ciEvFeeRow = document.getElementById('ci-ev-fee-row')!;
  private ciEvKwh = document.getElementById('ci-ev-kwh')!;
  private ciEvFee = document.getElementById('ci-ev-fee')!;
  private ciTotalFee = document.getElementById('ci-total-fee')!;
  private btnAddHour = document.getElementById('btn-ci-add-hour') as HTMLButtonElement;
  private btnExit = document.getElementById('btn-ci-exit') as HTMLButtonElement;

  private selectedCarId: string | null = null;

  constructor(private callbacks: HudCallbacks) {
    document.getElementById('btn-anpr-close')?.addEventListener('click', () => {
      this.anprOverlay.classList.add('hidden');
    });

    document.getElementById('btn-ci-close')?.addEventListener('click', () => {
      this.selectedCarId = null;
      this.ciCard.classList.add('hidden');
      this.callbacks.onDeselectCar();
    });

    this.btnAddHour.addEventListener('click', () => {
      if (this.selectedCarId) {
        this.callbacks.onAddSimulatedHour(this.selectedCarId);
      }
    });

    this.btnExit.addEventListener('click', () => {
      if (this.selectedCarId) {
        this.callbacks.onRequestExitCar(this.selectedCarId);
      }
    });
  }

  public showPlateScan(event: PlateScanEvent): void {
    this.anprOverlay.classList.remove('hidden', 'scanning', 'exit-mode');
    void this.anprOverlay.offsetWidth; // trigger animation restart
    this.anprOverlay.classList.add('scanning');

    const isExit = event.direction === 'EXIT';
    this.anprOverlay.classList.toggle('exit-mode', isExit);

    this.anprBadge.textContent = isExit
      ? '📷 SCAN PLAT KELUAR (EXIT)'
      : '📷 SCAN PLAT MASUK (ENTRANCE)';
    this.anprBadge.classList.toggle('exit', isExit);

    this.anprConf.textContent = `OCR ${event.confidence.toFixed(1)}%`;
    this.anprPlateText.textContent = event.plate;
    this.anprPlateBox.classList.toggle('ev-plate', event.vehicleType.includes('EV'));
    this.anprDirection.textContent = isExit ? 'EXIT GATE · BAYAR' : 'ENTRANCE GATE · MASUK';
    this.anprVehicle.textContent = event.slotId
      ? `${event.vehicleType} · Slot ${event.slotId}`
      : event.vehicleType;
    this.anprTime.textContent = event.timestamp;

    if (isExit && event.durationSec !== undefined && event.estimatedFee !== undefined) {
      this.anprFeeRow.classList.remove('hidden');
      this.anprFeeText.textContent = `${formatDuration(event.durationSec)} · ${formatRupiah(event.estimatedFee)}`;
    } else {
      this.anprFeeRow.classList.add('hidden');
    }

    setTimeout(() => {
      this.anprOverlay.classList.remove('scanning');
    }, 1850);
  }

  public showCarInspector(car: ParkedCarInfo | null): void {
    if (!car) {
      this.selectedCarId = null;
      this.ciCard.classList.add('hidden');
      return;
    }

    this.selectedCarId = car.carId;
    this.ciCard.classList.remove('hidden');

    this.ciPlate.textContent = car.plate;
    this.ciPlate.classList.toggle('ev', car.isEV);
    this.ciSlot.textContent = car.slotId ? `Slot ${car.slotId}` : 'Jalur Masuk';

    const statusLabel: Record<ParkedCarInfo['status'], string> = {
      ready: 'Siap Masuk (ENTRANCE)',
      entering: 'Sedang Masuk Menuju Slot',
      parked: 'Sedang Parkir',
      exiting: 'Menuju Gerbang EXIT',
    };
    this.ciVehicleStatus.textContent = `${car.vehicleType} · ${statusLabel[car.status]}`;
    this.ciEntryTime.textContent = car.entryTimestamp;
    this.ciDuration.textContent = formatDuration(car.parkedSeconds);

    const fee = calculateParkingFee(car.parkedSeconds, car.isEV, car.chargingKwh);
    this.ciHoursBilled.textContent = `${fee.hoursBilled} jam`;
    this.ciParkingFee.textContent = formatRupiah(fee.parkingFee);

    if (car.isEV) {
      this.ciEvFeeRow.classList.remove('hidden');
      this.ciEvKwh.textContent = `${car.chargingKwh.toFixed(1)} kWh`;
      this.ciEvFee.textContent = formatRupiah(fee.evFee);
    } else {
      this.ciEvFeeRow.classList.add('hidden');
    }

    this.ciTotalFee.textContent = formatRupiah(fee.totalFee);

    // Show "Keluar via EXIT" button for ANY parked car
    const canExit = car.status === 'parked';
    this.btnExit.classList.toggle('hidden', !canExit);
  }

  public getSelectedCarId(): string | null {
    return this.selectedCarId;
  }
}

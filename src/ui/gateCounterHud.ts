import { GateCounterSnapshot } from '../types';

/**
 * Shows the gate entry/exit vehicle counter in two places:
 * the header pill on the 3D viewport and the "Gate Counter" card in the Smart Park IoT App.
 */
export class GateCounterHud {
  private hudIn = document.getElementById('gc-hud-in')!;
  private hudOut = document.getElementById('gc-hud-out')!;
  private hudInside = document.getElementById('gc-hud-inside')!;

  private appIn = document.getElementById('gc-app-in')!;
  private appOut = document.getElementById('gc-app-out')!;
  private appInside = document.getElementById('gc-app-inside')!;
  private appLast = document.getElementById('gc-app-last')!;

  private last: GateCounterSnapshot | null = null;

  public update(data: GateCounterSnapshot): void {
    const prev = this.last;
    this.last = { ...data };

    this.setValue(this.hudIn, data.entered, prev !== null && data.entered !== prev.entered);
    this.setValue(this.hudOut, data.exited, prev !== null && data.exited !== prev.exited);
    this.setValue(this.hudInside, data.inside, prev !== null && data.inside !== prev.inside);

    this.setValue(this.appIn, data.entered, prev !== null && data.entered !== prev.entered);
    this.setValue(this.appOut, data.exited, prev !== null && data.exited !== prev.exited);
    this.setValue(this.appInside, data.inside, prev !== null && data.inside !== prev.inside);

    if (data.lastEvent) {
      const ev = data.lastEvent;
      const arrow = ev.direction === 'IN' ? '↓ Masuk' : '↑ Keluar';
      this.appLast.textContent = `Terakhir: ${ev.plate} · ${arrow} · ${ev.timestamp}`;
      this.appLast.classList.toggle('in', ev.direction === 'IN');
      this.appLast.classList.toggle('out', ev.direction === 'OUT');
    } else {
      this.appLast.textContent = 'Belum ada kendaraan melewati gate';
      this.appLast.classList.remove('in', 'out');
    }
  }

  private setValue(el: HTMLElement, value: number, changed: boolean): void {
    el.textContent = String(value);
    if (!changed) return;
    el.classList.remove('gc-bump');
    void el.offsetWidth;
    el.classList.add('gc-bump');
    setTimeout(() => el.classList.remove('gc-bump'), 700);
  }
}

import {
  ACQUIRER,
  EntryLogItem,
  EntrySessionView,
  ISSUERS,
  MDR_RATE,
  PaymentSessionView,
  TerminalView,
  TxRecord,
} from '../payment/emoneyTerminal';
import { formatDuration, formatRupiah } from '../types';

export interface EmoneyHudHandlers {
  onTopUp: () => void;
  onOtherCard: () => void;
  onUploadNow: () => void;
  onToggleOnline: (online: boolean) => void;
  onToggleLowBalance: () => void;
  onToggleCardRemoved: () => void;
  onToggleNoEntry: () => void;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Tampilan kartu e-money:
 * - panel "Tap masuk" (ENTRANCE) dan "Bayar e-money" (EXIT) di kanan bawah viewport
 * - tab "Bayar" di Smart Park IoT App (status terminal, batch, settlement, log transaksi)
 */
export class EmoneyHud {
  // Panel di viewport
  private panel = document.getElementById('emoney-panel')!;
  private plate = document.getElementById('em-plate')!;
  private card = document.getElementById('em-card')!;
  private entry = document.getElementById('em-entry')!;
  private entrySrc = document.getElementById('em-entry-src')!;
  private exit = document.getElementById('em-exit')!;
  private duration = document.getElementById('em-duration')!;
  private feeLabel = document.getElementById('em-fee-label')!;
  private fee = document.getElementById('em-fee')!;
  private steps = document.getElementById('em-steps')!;
  private result = document.getElementById('em-result')!;
  private detail = document.getElementById('em-detail')!;
  private actions = document.getElementById('em-actions')!;
  private foot = document.getElementById('em-foot')!;

  // Tab Bayar
  private uplink = document.getElementById('em-uplink')!;
  private onlineToggle = document.getElementById('em-online-toggle') as HTMLInputElement;
  private pendingCount = document.getElementById('em-pending-count')!;
  private pendingAmount = document.getElementById('em-pending-amount')!;
  private pendingSub = document.getElementById('em-pending-sub')!;
  private uploadBtn = document.getElementById('btn-em-upload') as HTMLButtonElement;
  private settlement = document.getElementById('em-settlement')!;
  private txList = document.getElementById('em-tx-list')!;
  private total = document.getElementById('em-total')!;
  private lowBtn = document.getElementById('btn-em-low')!;
  private removedBtn = document.getElementById('btn-em-removed')!;

  // Panel tap masuk
  private entryPanel = document.getElementById('emoney-entry-panel')!;
  private entryPlate = document.getElementById('em-entry-plate')!;
  private entryCard = document.getElementById('em-entry-card')!;
  private entrySteps = document.getElementById('em-entry-steps')!;
  private entryResult = document.getElementById('em-entry-result')!;
  private entryList = document.getElementById('em-entry-list')!;
  private inside = document.getElementById('em-inside')!;
  private noEntryBtn = document.getElementById('btn-em-noentry')!;
  private entryDismissedCarId: string | null = null;
  private lastEntryKey = '';

  private hideTimer: number | null = null;
  private dismissedCarId: string | null = null;
  private lastSettlementId: string | null = null;
  private lastTxKey = '';

  constructor(handlers: EmoneyHudHandlers) {
    document.getElementById('btn-em-close')?.addEventListener('click', () => {
      this.dismissedCarId = this.panel.dataset.carId ?? null;
      this.panel.classList.add('hidden');
    });
    document.getElementById('btn-em-topup')?.addEventListener('click', () => handlers.onTopUp());
    document.getElementById('btn-em-othercard')?.addEventListener('click', () => handlers.onOtherCard());
    this.uploadBtn.addEventListener('click', () => handlers.onUploadNow());
    this.onlineToggle.addEventListener('change', () => handlers.onToggleOnline(this.onlineToggle.checked));
    this.lowBtn.addEventListener('click', () => handlers.onToggleLowBalance());
    this.removedBtn.addEventListener('click', () => handlers.onToggleCardRemoved());
    this.noEntryBtn.addEventListener('click', () => handlers.onToggleNoEntry());
    document.getElementById('btn-em-entry-close')?.addEventListener('click', () => {
      this.entryDismissedCarId = this.entryPanel.dataset.carId ?? null;
      this.entryPanel.classList.add('hidden');
    });
  }

  // ------------------------------------------------------------ panel tap masuk

  public showEntrySession(v: EntrySessionView | null): void {
    if (!v) {
      this.entryPanel.classList.add('hidden');
      this.entryPanel.dataset.carId = '';
      this.entryDismissedCarId = null;
      return;
    }
    if (this.entryPanel.dataset.carId !== v.carId) this.entryDismissedCarId = null;
    this.entryPanel.dataset.carId = v.carId;
    if (this.entryDismissedCarId !== v.carId) this.entryPanel.classList.remove('hidden');

    const iss = ISSUERS[v.issuer];
    this.entryPlate.textContent = v.plate;
    this.entryCard.textContent = `${iss.brand} · ${iss.bank} · ••${v.last4}`;
    this.entryCard.style.background = iss.color;
    this.entrySteps.innerHTML = this.stepsHtml(v.steps);
    this.entryResult.className = `em-result ${v.done ? 'ok' : 'run'}`;
    this.entryResult.textContent = v.done
      ? `✓ Data masuk ${v.entryTime} tersimpan di kartu · palang naik`
      : v.queueBehind > 0
        ? `${v.message} · ${v.queueBehind} antre`
        : v.message;
  }

  private stepsHtml(steps: { label: string; detail: string; state: string }[]): string {
    return steps
      .map((s) => {
        const icon = s.state === 'ok' ? '✓' : s.state === 'fail' ? '✕' : s.state === 'active' ? '●' : '○';
        return `<li class="em-step ${s.state}"><span class="em-step-icon">${icon}</span><div><b>${esc(
          s.label
        )}</b>${s.detail ? `<small>${esc(s.detail)}</small>` : ''}</div></li>`;
      })
      .join('');
  }

  // ------------------------------------------------------------ live panel

  public showSession(v: PaymentSessionView | null): void {
    if (!v) {
      this.panel.classList.add('hidden');
      this.panel.dataset.carId = '';
      this.dismissedCarId = null;
      return;
    }

    const isNewCar = this.panel.dataset.carId !== v.carId;
    this.panel.dataset.carId = v.carId;
    if (isNewCar) this.dismissedCarId = null;
    if (this.dismissedCarId !== v.carId) this.panel.classList.remove('hidden');

    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }

    const iss = ISSUERS[v.issuer];
    this.plate.textContent = v.plate;
    this.card.textContent = `${iss.brand} · ${iss.bank} · ••${v.last4}`;
    this.card.style.background = iss.color;
    this.entry.textContent = v.entryTime ?? (v.entrySource === 'flat' ? 'tidak ada' : '--:--:--');
    const srcLabel = { card: 'dari kartu', anpr: 'dari ANPR', flat: 'tanpa data' };
    this.entrySrc.textContent = v.entrySource ? srcLabel[v.entrySource] : '';
    this.entrySrc.className = `em-src ${v.entrySource ?? ''}`;
    this.exit.textContent = v.exitTime;
    this.duration.textContent = v.durationSec !== null ? formatDuration(v.durationSec) : '--';
    this.feeLabel.textContent = v.feeLabel;
    this.fee.textContent = v.fee !== null ? formatRupiah(v.fee) : '—';

    this.steps.innerHTML = this.stepsHtml(v.steps);

    this.panel.classList.remove('approved', 'declined', 'removed');
    this.result.className = 'em-result';
    if (v.status === 'approved') {
      this.panel.classList.add('approved');
      this.result.classList.add('ok');
      this.result.textContent = v.recovered
        ? '✓ LUNAS (dipulihkan dari log kartu) · palang naik'
        : '✓ LUNAS · palang EXIT naik';
    } else if (v.status === 'declined') {
      this.panel.classList.add('declined');
      this.result.classList.add('fail');
      this.result.textContent = '✕ SALDO TIDAK CUKUP · palang tetap tertutup';
    } else if (v.status === 'card_removed') {
      this.panel.classList.add('removed');
      this.result.classList.add('warn');
      this.result.textContent = '⚠ Kartu tercabut · tap ulang, reader cek log di chip';
    } else {
      this.result.classList.add('run');
      this.result.textContent = v.message;
    }

    const lines: string[] = [];
    if (v.balanceBefore !== null && v.balanceAfter !== null) {
      lines.push(`Saldo chip ${formatRupiah(v.balanceBefore)} → <b>${formatRupiah(v.balanceAfter)}</b>`);
    } else if (v.status === 'declined' && v.balanceBefore !== null && v.fee !== null) {
      lines.push(`Saldo chip ${formatRupiah(v.balanceBefore)}, kurang ${formatRupiah(v.fee - v.balanceBefore)}`);
    }
    if (v.txId && v.mac) {
      lines.push(`<span class="mono">${esc(v.txId)} · MAC ${esc(v.mac)}</span>`);
      lines.push('Log transaksi disimpan di gate, menunggu upload batch ke bank');
    }
    this.detail.innerHTML = lines.join('<br>');
    this.detail.classList.toggle('hidden', lines.length === 0);

    this.actions.classList.toggle('hidden', v.status !== 'declined');
    const footBits: string[] = [];
    if (v.status === 'declined' && v.autoResolveIn !== null) {
      footBits.push(`Tanpa pilihan, pengemudi top-up otomatis dalam ${v.autoResolveIn} dtk`);
    }
    if (v.queueBehind > 0) footBits.push(`${v.queueBehind} mobil antre di belakang`);
    this.foot.textContent = footBits.join(' · ');
    this.foot.classList.toggle('hidden', footBits.length === 0);

    if (v.status === 'approved') {
      this.hideTimer = window.setTimeout(() => {
        this.hideTimer = null;
        if (this.panel.dataset.carId === v.carId) this.panel.classList.add('hidden');
      }, 7000);
    }
  }

  // ------------------------------------------------------------ app tab

  public updateTerminal(t: TerminalView): void {
    this.uplink.textContent = t.online ? '● ONLINE' : '● OFFLINE';
    this.uplink.classList.toggle('online', t.online);
    this.uplink.classList.toggle('offline', !t.online);
    if (this.onlineToggle.checked !== t.online) this.onlineToggle.checked = t.online;

    this.pendingCount.textContent = `${t.pendingCount} transaksi`;
    this.pendingAmount.textContent = formatRupiah(t.pendingAmount);
    if (t.uploading) {
      this.pendingSub.textContent = 'Mengirim batch ke server operator dan bank acquirer…';
    } else if (!t.online && t.pendingCount > 0) {
      this.pendingSub.textContent = 'Uplink putus: transaksi aman di penyimpanan gate, dikirim saat online lagi';
    } else if (t.nextAutoUploadIn !== null) {
      this.pendingSub.textContent = `Upload otomatis di 5 transaksi atau dalam ${t.nextAutoUploadIn} dtk`;
    } else {
      this.pendingSub.textContent = 'Upload otomatis tiap 5 transaksi atau 60 detik';
    }
    this.uploadBtn.disabled = t.uploading;
    this.uploadBtn.textContent = t.uploading ? '⏳ Mengirim batch…' : '⬆ Upload batch ke bank';

    this.total.textContent = `${t.totalTx} tx · net ${formatRupiah(t.settledNetTotal)}`;
    this.inside.textContent = `${t.insideCount} kartu di dalam`;
    const entryKey = t.entryLog.map((e) => `${e.time}:${e.plate}`).join(',');
    if (entryKey !== this.lastEntryKey) {
      this.lastEntryKey = entryKey;
      this.entryList.innerHTML =
        t.entryLog.length === 0
          ? '<div class="em-empty">Belum ada mobil yang tap masuk</div>'
          : t.entryLog.map((e) => this.entryRow(e)).join('');
    }

    const s = t.lastSettlement;
    if (s && s.batchId !== this.lastSettlementId) {
      this.lastSettlementId = s.batchId;
      const acq = ISSUERS[ACQUIRER];
      const rows = s.byIssuer
        .map((r) => {
          const iss = ISSUERS[r.issuer];
          const tag = r.route === 'on-us' ? 'on-us' : 'kliring';
          return `<div class="em-set-row"><span><i class="em-dot" style="background:${iss.color}"></i>${esc(
            iss.brand
          )} ×${r.count}</span><span class="em-route ${tag}">${
            r.route === 'on-us' ? 'On-us' : 'Kliring antarbank'
          }</span><b>${formatRupiah(r.amount)}</b></div>`;
        })
        .join('');
      this.settlement.innerHTML = `
        <div class="em-set-head"><span class="mono">${esc(s.batchId)}</span><span>${s.txCount} tx · MAC valid ${s.macValid}/${s.txCount}</span></div>
        ${rows}
        <div class="em-set-sum"><span>Bruto</span><b>${formatRupiah(s.gross)}</b></div>
        <div class="em-set-sum"><span>MDR ${(MDR_RATE * 100).toFixed(0)}% (simulasi)</span><b>− ${formatRupiah(s.mdr)}</b></div>
        <div class="em-set-sum net"><span>Masuk rekening operator</span><b>${formatRupiah(s.net)}</b></div>
        <div class="em-sub">Acquirer contoh: ${esc(acq.bank)} · upload ${esc(s.uploadedAt)}, settle ${esc(
          s.settledAt
        )} (di dunia nyata dana biasanya cair H+1)</div>`;
    } else if (!s && this.lastSettlementId !== null) {
      this.lastSettlementId = null;
      this.settlement.textContent = 'Belum ada settlement';
    }

    const key = t.recent.map((r) => `${r.txId}:${r.status}`).join(',');
    if (key !== this.lastTxKey) {
      this.lastTxKey = key;
      this.txList.innerHTML =
        t.recent.length === 0
          ? '<div class="em-empty">Belum ada mobil yang bayar di EXIT</div>'
          : t.recent.map((r) => this.txRow(r)).join('');
    }

    this.lowBtn.classList.toggle('active', t.nextLowBalance);
    this.removedBtn.classList.toggle('active', t.nextCardRemoved);
    this.lowBtn.textContent = t.nextLowBalance
      ? '✓ Mobil berikutnya: saldo kurang (aktif)'
      : 'Mobil berikutnya: saldo kurang';
    this.noEntryBtn.classList.toggle('active', t.nextNoEntry);
    this.noEntryBtn.textContent = t.nextNoEntry
      ? '✓ Mobil berikutnya: kartu tanpa data masuk (aktif)'
      : 'Mobil berikutnya: kartu tanpa data masuk';
    this.removedBtn.textContent = t.nextCardRemoved
      ? '✓ Mobil berikutnya: kartu dicabut (aktif)'
      : 'Mobil berikutnya: kartu dicabut';
  }

  private entryRow(e: EntryLogItem): string {
    const iss = ISSUERS[e.issuer];
    return `<div class="em-tx">
      <div class="em-tx-top"><span class="mono">${esc(e.time)}</span><b class="mono">${esc(e.plate)}</b><span class="em-st uploaded">ENTRANCE-01</span></div>
      <div class="em-tx-bot"><span><i class="em-dot" style="background:${iss.color}"></i>${esc(iss.brand)} ••${esc(
        e.last4
      )} · data masuk ditulis ke chip${e.overwritten ? ' (menimpa data lama)' : ''}</span></div>
    </div>`;
  }

  private txRow(r: TxRecord): string {
    const iss = ISSUERS[r.issuer];
    const statusLabel = { pending: 'Di gate', uploaded: 'Di bank', settled: 'Settled' }[r.status];
    return `<div class="em-tx">
      <div class="em-tx-top"><span class="mono">${esc(r.time)}</span><b class="mono">${esc(r.plate)}</b><b>${formatRupiah(
        r.amount
      )}</b></div>
      <div class="em-tx-bot"><span><i class="em-dot" style="background:${iss.color}"></i>${esc(iss.brand)} ••${esc(
        r.last4
      )} · masuk ${esc(r.entryTime)}${r.entrySource === 'anpr' ? ' (ANPR)' : r.entrySource === 'flat' ? ' (tarif rata)' : ''} · sisa ${formatRupiah(r.balanceAfter)}${r.recovered ? ' · pulih' : ''}</span><span class="em-st ${r.status}">${statusLabel}</span></div>
    </div>`;
  }
}

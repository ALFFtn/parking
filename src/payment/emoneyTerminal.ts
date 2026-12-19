/**
 * Simulasi pembayaran kartu e-money (kartu prabayar NFC) di gerbang EXIT.
 *
 * Semua di sini SIMULASI untuk demo: tidak ada koneksi ke bank, tidak ada kriptografi asli,
 * dan angka (saldo, MDR, jadwal settlement) hanya contoh yang masuk akal.
 *
 * Alur yang dimodelkan:
 * 1. Kartu ditempel ke reader (NFC 13,56 MHz, ISO 14443).
 * 2. Kartu dan SAM (Secure Access Module) milik bank penerbit saling autentikasi.
 * 3. Reader membaca saldo dari chip, lalu memotong tarif LANGSUNG di chip (offline, tanpa internet).
 * 4. SAM membuat MAC (tanda tangan) untuk bukti transaksi, disimpan di gate.
 * 5. Bukti transaksi dikumpulkan jadi batch, di-upload ke server operator lalu ke bank acquirer.
 * 6. Bank memverifikasi MAC, lalu settlement ke rekening operator setelah dipotong MDR.
 */

export type IssuerId = 'mandiri' | 'bni' | 'bca' | 'bri';

export interface IssuerInfo {
  brand: string;
  bank: string;
  color: string;
}

export const ISSUERS: Record<IssuerId, IssuerInfo> = {
  mandiri: { brand: 'e-money', bank: 'Mandiri', color: '#1d4ed8' },
  bni: { brand: 'TapCash', bank: 'BNI', color: '#ea580c' },
  bca: { brand: 'Flazz', bank: 'BCA', color: '#0369a1' },
  bri: { brand: 'BRIZZI', bank: 'BRI', color: '#0891b2' },
};

export const ISSUER_IDS: IssuerId[] = ['mandiri', 'bni', 'bca', 'bri'];

/** Bank acquirer operator parkir di simulasi ini. Hanya contoh, ganti sesuai kebutuhan demo. */
export const ACQUIRER: IssuerId = 'bni';
/** MDR (biaya layanan bank ke merchant). Angka simulasi. */
export const MDR_RATE = 0.01;
/** Batas saldo kartu e-money tanpa registrasi (aturan BI): Rp2 juta. */
export const MAX_UNREGISTERED_BALANCE = 2_000_000;
export const TERMINAL_ID = 'EXIT-01';
export const TOPUP_AMOUNT = 50_000;
/** Upload otomatis saat batch mencapai jumlah ini... */
export const AUTO_UPLOAD_COUNT = 5;
/** ...atau saat transaksi tertua sudah menunggu selama ini (detik). */
export const AUTO_UPLOAD_SECONDS = 60;
/** Waktu tunggu sebelum pengemudi "otomatis" menyelesaikan saldo kurang (detik). */
export const DECLINE_AUTO_RESOLVE_SECONDS = 10;

export interface CardLogEntry {
  terminalId: string;
  seq: number;
  amount: number;
  balanceAfter: number;
  counter: number;
  time: string;
}

export interface EmoneyCard {
  uid: string;
  issuer: IssuerId;
  last4: string;
  balance: number;
  counter: number; // penghitung transaksi di chip, naik setiap saldo berubah
  log: CardLogEntry[]; // log transaksi terakhir yang tersimpan di chip (maks 5)
}

export type TxStatus = 'pending' | 'uploaded' | 'settled';

export interface TxRecord {
  txId: string;
  seq: number;
  terminalId: string;
  samId: string;
  issuer: IssuerId;
  uid: string;
  last4: string;
  plate: string;
  entryTime: string;
  exitTime: string;
  durationSec: number;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  cardCounter: number;
  time: string;
  mac: string;
  status: TxStatus;
  batchId?: string;
  recovered?: boolean;
}

export interface SettlementIssuerRow {
  issuer: IssuerId;
  count: number;
  amount: number;
  route: 'on-us' | 'kliring';
}

export interface SettlementReport {
  batchId: string;
  uploadedAt: string;
  settledAt: string;
  txCount: number;
  macValid: number;
  gross: number;
  mdr: number;
  net: number;
  byIssuer: SettlementIssuerRow[];
}

export type StepId = 'wait' | 'detect' | 'auth' | 'read' | 'debit' | 'sign';
export type StepState = 'todo' | 'active' | 'ok' | 'fail';
export type SessionStatus = 'running' | 'approved' | 'declined' | 'card_removed';

export interface PaymentStepView {
  id: StepId;
  label: string;
  detail: string;
  state: StepState;
}

export interface PaymentSessionView {
  carId: string;
  plate: string;
  issuer: IssuerId;
  last4: string;
  uid: string;
  entryTime: string;
  exitTime: string;
  durationSec: number;
  fee: number;
  feeLabel: string;
  steps: PaymentStepView[];
  status: SessionStatus;
  balanceBefore: number | null;
  balanceAfter: number | null;
  mac: string | null;
  txId: string | null;
  message: string;
  autoResolveIn: number | null;
  queueBehind: number;
  recovered: boolean;
}

export interface TerminalView {
  online: boolean;
  uploading: boolean;
  pendingCount: number;
  pendingAmount: number;
  nextAutoUploadIn: number | null;
  lastSettlement: SettlementReport | null;
  recent: TxRecord[];
  totalTx: number;
  settledNetTotal: number;
  nextLowBalance: boolean;
  nextCardRemoved: boolean;
}

export interface PaymentRequest {
  carId: string;
  plate: string;
  entryTime: string;
  exitTime: string;
  durationSec: number;
  fee: number;
  feeLabel: string;
}

export type ReaderVisualState = 'idle' | 'wait' | 'busy' | 'ok' | 'fail';

export interface TerminalCallbacks {
  onSession: (view: PaymentSessionView | null) => void;
  onTerminal: (view: TerminalView) => void;
  onLog: (msg: string) => void;
  /** true = transaksi lunas, palang boleh naik */
  onGateDecision: (carId: string, approved: boolean) => void;
  onReaderDisplay: (state: ReaderVisualState, line1: string, line2: string) => void;
  /** Scene menganimasikan paket data, lalu memanggil deliver() saat sampai di server */
  onUpload: (txCount: number, deliver: () => void) => void;
}

const STEP_ORDER: StepId[] = ['wait', 'detect', 'auth', 'read', 'debit', 'sign'];

const STEP_LABEL: Record<StepId, string> = {
  wait: 'Tempel kartu',
  detect: 'Kartu terdeteksi',
  auth: 'Autentikasi kartu ↔ SAM',
  read: 'Baca saldo di chip',
  debit: 'Potong tarif di chip',
  sign: 'SAM tanda tangani transaksi',
};

// Durasi tiap langkah (detik nyata) supaya alurnya terbaca saat demo.
const STEP_SECONDS: Record<StepId, number> = {
  wait: 0.8,
  detect: 0.45,
  auth: 0.55,
  read: 0.45,
  debit: 0.55,
  sign: 0.45,
};

interface ActiveSession {
  req: PaymentRequest;
  card: EmoneyCard;
  stepIdx: number;
  stepTimer: number;
  steps: PaymentStepView[];
  status: SessionStatus;
  balanceBefore: number | null;
  balanceAfter: number | null;
  mac: string | null;
  txId: string | null;
  message: string;
  autoResolveTimer: number | null;
  retryTimer: number | null;
  failCardRemoval: boolean;
  /** Transaksi yang sudah tertulis di kartu tetapi responsnya tidak sampai ke reader */
  unconfirmed: { seq: number; balanceBefore: number; counter: number } | null;
  recovered: boolean;
}

function hashString(input: string, seed: number): number {
  // FNV-1a 32-bit
  let h = (0x811c9dc5 ^ seed) >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Kunci SAM per bank penerbit. Bank memegang salinannya untuk verifikasi. (Simulasi) */
function samKey(issuer: IssuerId): string {
  return `SIM-SAM-KEY-${issuer.toUpperCase()}-2026`;
}

/** MAC simulasi: hash 64-bit dari isi transaksi + kunci SAM. Bukan kriptografi asli. */
export function computeSimMac(tx: Omit<TxRecord, 'mac' | 'status' | 'batchId'>): string {
  const payload = [
    tx.txId,
    tx.terminalId,
    tx.samId,
    tx.uid,
    tx.cardCounter,
    tx.amount,
    tx.balanceBefore,
    tx.balanceAfter,
    tx.time,
  ].join('|');
  const key = samKey(tx.issuer);
  const a = hashString(`${key}|${payload}`, 0x1234);
  const b = hashString(`${payload}|${key}`, 0x9e37);
  return (a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')).toUpperCase();
}

function nowClock(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

function dateStamp(): string {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

function rupiah(n: number): string {
  return `Rp ${n.toLocaleString('id-ID')}`;
}

export class EmoneyExitTerminal {
  private cards = new Map<string, EmoneyCard>();
  private session: ActiveSession | null = null;
  private queue: PaymentRequest[] = [];
  private queueStartDelay = 0;
  private records: TxRecord[] = [];
  private seq = 0;
  private batchSeq = 0;
  private online = true;
  private uploading = false;
  private settleTimer: number | null = null;
  private inFlight: { batchId: string; uploadedAt: string; txIds: Set<string> } | null = null;
  private lastSettlement: SettlementReport | null = null;
  private settledNetTotal = 0;
  private oldestPendingAge = 0;
  private nextLowBalance = false;
  private nextCardRemoved = false;
  private lastViewHideTimer: number | null = null;

  constructor(private cb: TerminalCallbacks) {
    this.cb.onReaderDisplay('idle', 'TAP KARTU', 'e-money · TapCash · Flazz · BRIZZI');
    this.emitTerminal();
  }

  // ---------------------------------------------------------------- public API

  public requestPayment(req: PaymentRequest): void {
    if (this.session || this.queueStartDelay > 0) {
      this.queue.push(req);
      this.cb.onLog(`E-money: ${req.plate} antre di reader EXIT (${this.queue.length} menunggu)`);
      this.emitSession();
      return;
    }
    this.startSession(req);
  }

  public isHolding(carId: string): boolean {
    return this.session?.req.carId === carId || this.queue.some((q) => q.carId === carId);
  }

  public setOnline(online: boolean): void {
    if (this.online === online) return;
    this.online = online;
    this.cb.onLog(
      online
        ? 'Uplink gate EXIT tersambung lagi · batch yang tertunda akan dikirim'
        : 'Uplink gate EXIT PUTUS · tap kartu tetap jalan offline, log disimpan di gate'
    );
    this.emitTerminal();
  }

  public isOnline(): boolean {
    return this.online;
  }

  public uploadNow(): void {
    this.tryUpload(true);
  }

  public toggleNextLowBalance(): void {
    this.nextLowBalance = !this.nextLowBalance;
    this.emitTerminal();
  }

  public toggleNextCardRemoved(): void {
    this.nextCardRemoved = !this.nextCardRemoved;
    this.emitTerminal();
  }

  /** Pengemudi menyelesaikan saldo kurang. */
  public resolveDecline(action: 'topup' | 'othercard'): void {
    const s = this.session;
    if (!s || s.status !== 'declined') return;
    if (action === 'topup') {
      const before = s.card.balance;
      s.card.balance = Math.min(MAX_UNREGISTERED_BALANCE, s.card.balance + TOPUP_AMOUNT);
      s.card.counter++;
      this.cb.onLog(
        `E-money: ${s.req.plate} top-up ${rupiah(s.card.balance - before)} lewat m-banking + NFC HP (saldo tertunda ditulis ke chip) · tap ulang`
      );
    } else {
      const others = ISSUER_IDS.filter((i) => i !== s.card.issuer);
      const issuer = others[hashString(s.req.carId + s.card.uid, 7) % others.length];
      s.card = this.makeCard(`${s.req.carId}#2`, issuer, 100_000 + (hashString(s.req.carId, 3) % 15) * 10_000);
      this.cards.set(s.req.carId, s.card);
      this.cb.onLog(
        `E-money: ${s.req.plate} ganti kartu ke ${ISSUERS[issuer].brand} ${ISSUERS[issuer].bank} · tap ulang`
      );
    }
    this.restartSession(s);
  }

  public reset(): void {
    this.cards.clear();
    this.session = null;
    this.queue = [];
    this.queueStartDelay = 0;
    this.records = [];
    this.seq = 0;
    this.batchSeq = 0;
    this.online = true;
    this.uploading = false;
    this.settleTimer = null;
    this.inFlight = null;
    this.lastSettlement = null;
    this.settledNetTotal = 0;
    this.oldestPendingAge = 0;
    this.nextLowBalance = false;
    this.nextCardRemoved = false;
    this.lastViewHideTimer = null;
    this.cb.onSession(null);
    this.cb.onReaderDisplay('idle', 'TAP KARTU', 'e-money · TapCash · Flazz · BRIZZI');
    this.emitTerminal();
  }

  /** Dipanggil tiap frame dengan waktu nyata (tidak ikut slider kecepatan). */
  public update(dt: number): void {
    this.updateSession(dt);

    if (!this.session && this.queueStartDelay > 0) {
      this.queueStartDelay = Math.max(0, this.queueStartDelay - dt);
      if (this.queueStartDelay === 0 && this.queue.length > 0) {
        this.startSession(this.queue.shift()!);
      }
    }

    if (this.lastViewHideTimer !== null && !this.session) {
      this.lastViewHideTimer -= dt;
      if (this.lastViewHideTimer <= 0) {
        this.lastViewHideTimer = null;
        this.cb.onReaderDisplay('idle', 'TAP KARTU', 'e-money · TapCash · Flazz · BRIZZI');
      }
    }

    // Upload otomatis
    const pending = this.pendingRecords();
    if (pending.length > 0) {
      this.oldestPendingAge += dt;
    } else {
      this.oldestPendingAge = 0;
    }
    if (
      this.online &&
      !this.uploading &&
      pending.length > 0 &&
      (pending.length >= AUTO_UPLOAD_COUNT || this.oldestPendingAge >= AUTO_UPLOAD_SECONDS)
    ) {
      this.tryUpload(false);
    }

    // Settlement di bank (jeda singkat setelah batch diterima)
    if (this.settleTimer !== null) {
      this.settleTimer -= dt;
      if (this.settleTimer <= 0) {
        this.settleTimer = null;
        this.settleInFlight();
      }
    }

    // Hitung mundur upload otomatis di tampilan (hemat: ~4x per detik cukup)
    this.uiTick += dt;
    if (this.uiTick > 0.25) {
      this.uiTick = 0;
      if (pending.length > 0) this.emitTerminal();
    }
  }

  private uiTick = 0;

  // ---------------------------------------------------------------- cards

  private makeCard(key: string, issuer: IssuerId, balance: number): EmoneyCard {
    const h1 = hashString(key, 11);
    const h2 = hashString(key, 29);
    const uid = `04${h1.toString(16).padStart(8, '0').slice(0, 8)}${(h2 & 0xffff).toString(16).padStart(4, '0')}`.toUpperCase();
    return {
      uid: uid.slice(0, 14),
      issuer,
      last4: String(1000 + (h2 % 9000)),
      balance,
      counter: 20 + (h1 % 180),
      log: [],
    };
  }

  private cardFor(req: PaymentRequest): EmoneyCard {
    let card = this.cards.get(req.carId);
    if (!card) {
      const h = hashString(req.carId + req.plate, 5);
      const issuer = ISSUER_IDS[h % ISSUER_IDS.length];
      // ±12% pengemudi saldonya tipis; sisanya Rp25.000 sampai Rp250.000
      const low = h % 100 < 12;
      const balance = low
        ? 1_000 + (hashString(req.plate, 9) % 8) * 500
        : 25_000 + (hashString(req.plate, 13) % 451) * 500;
      card = this.makeCard(req.carId + req.plate, issuer, balance);
      this.cards.set(req.carId, card);
    }
    if (this.nextLowBalance) {
      this.nextLowBalance = false;
      card.balance = Math.max(500, Math.floor((req.fee - 2_500) / 500) * 500);
      this.cb.onLog(`Skenario demo: kartu ${req.plate} dibuat bersaldo kurang (${rupiah(card.balance)})`);
    }
    return card;
  }

  // ---------------------------------------------------------------- session

  private freshSteps(): PaymentStepView[] {
    return STEP_ORDER.map((id) => ({ id, label: STEP_LABEL[id], detail: '', state: 'todo' as StepState }));
  }

  private startSession(req: PaymentRequest): void {
    const card = this.cardFor(req);
    const failCardRemoval = this.nextCardRemoved;
    if (failCardRemoval) this.nextCardRemoved = false;
    this.session = {
      req,
      card,
      stepIdx: 0,
      stepTimer: 0,
      steps: this.freshSteps(),
      status: 'running',
      balanceBefore: null,
      balanceAfter: null,
      mac: null,
      txId: null,
      message: `Tagihan ${rupiah(req.fee)} · silakan tempel kartu`,
      autoResolveTimer: null,
      retryTimer: null,
      failCardRemoval,
      unconfirmed: null,
      recovered: false,
    };
    this.lastViewHideTimer = null;
    this.session.steps[0].state = 'active';
    this.session.steps[0].detail = `Layar reader: ${rupiah(req.fee)}`;
    this.cb.onReaderDisplay('wait', rupiah(req.fee), 'TEMPEL KARTU');
    this.cb.onLog(`E-money EXIT: ${req.plate} · tagihan ${rupiah(req.fee)} · menunggu tap kartu`);
    this.emitSession();
    this.emitTerminal();
  }

  private restartSession(s: ActiveSession): void {
    s.stepIdx = 0;
    s.stepTimer = 0;
    s.steps = this.freshSteps();
    s.steps[0].state = 'active';
    s.steps[0].detail = `Layar reader: ${rupiah(s.req.fee)}`;
    s.status = 'running';
    s.autoResolveTimer = null;
    s.retryTimer = null;
    s.balanceBefore = null;
    s.balanceAfter = null;
    s.message = 'Tap ulang kartu';
    this.cb.onReaderDisplay('wait', rupiah(s.req.fee), 'TAP ULANG');
    this.emitSession();
  }

  private updateSession(dt: number): void {
    const s = this.session;
    if (!s) return;

    if (s.status === 'declined') {
      if (s.autoResolveTimer !== null) {
        const prevSec = Math.ceil(s.autoResolveTimer);
        s.autoResolveTimer -= dt;
        if (s.autoResolveTimer <= 0) {
          s.autoResolveTimer = null;
          this.resolveDecline('topup');
          return;
        }
        if (Math.ceil(s.autoResolveTimer) !== prevSec) this.emitSession();
      }
      return;
    }

    if (s.status === 'card_removed') {
      if (s.retryTimer !== null) {
        s.retryTimer -= dt;
        if (s.retryTimer <= 0) {
          s.retryTimer = null;
          this.cb.onLog(`E-money: ${s.req.plate} tap ulang setelah kartu tercabut`);
          this.restartSession(s);
        }
      }
      return;
    }

    if (s.status !== 'running') return;

    s.stepTimer += dt;
    const stepId = STEP_ORDER[s.stepIdx];
    if (s.stepTimer < STEP_SECONDS[stepId]) return;
    s.stepTimer = 0;

    const ok = this.completeStep(s, stepId);
    if (!ok || this.session !== s || s.status !== 'running') return;

    s.stepIdx++;
    if (s.stepIdx >= STEP_ORDER.length) {
      this.approve(s);
      return;
    }
    const next = s.steps[s.stepIdx];
    next.state = 'active';
    this.emitSession();
  }

  /** Menyelesaikan satu langkah. false = sesi berhenti (gagal). */
  private completeStep(s: ActiveSession, stepId: StepId): boolean {
    const step = s.steps[s.stepIdx];
    const card = s.card;
    const iss = ISSUERS[card.issuer];

    switch (stepId) {
      case 'wait':
        step.state = 'ok';
        step.detail = `Kartu ${iss.brand} ditempel ke reader`;
        this.cb.onReaderDisplay('busy', 'MEMPROSES', 'jangan angkat kartu');
        break;
      case 'detect':
        step.state = 'ok';
        step.detail = `NFC ISO 14443-A · UID ${card.uid}`;
        break;
      case 'auth':
        step.state = 'ok';
        step.detail = `Mutual auth dengan SAM ${iss.bank} · kunci cocok`;
        break;
      case 'read': {
        step.state = 'ok';
        s.balanceBefore = s.unconfirmed ? s.unconfirmed.balanceBefore : card.balance;
        // Pemulihan: cek log di chip, apakah transaksi sebelumnya ternyata sudah terpotong
        if (s.unconfirmed) {
          const found = card.log.find(
            (l) => l.terminalId === TERMINAL_ID && l.seq === s.unconfirmed!.seq
          );
          if (found) {
            s.recovered = true;
            s.balanceAfter = found.balanceAfter;
            step.detail = `Log chip: transaksi #${found.seq} sudah terpotong · saldo ${rupiah(found.balanceAfter)}`;
            const debit = s.steps[s.stepIdx + 1];
            debit.state = 'ok';
            debit.detail = 'Tidak dipotong ulang (cegah potong dua kali)';
            s.stepIdx++; // lompati debit
            break;
          }
        }
        step.detail = `Saldo ${rupiah(card.balance)} · tagihan ${rupiah(s.req.fee)}`;
        if (card.balance < s.req.fee) {
          this.decline(s);
          return false;
        }
        break;
      }
      case 'debit': {
        const before = card.balance;
        const seq = this.seq + 1;
        // Tulis saldo baru + log ke chip
        card.balance = before - s.req.fee;
        card.counter++;
        card.log.unshift({
          terminalId: TERMINAL_ID,
          seq,
          amount: s.req.fee,
          balanceAfter: card.balance,
          counter: card.counter,
          time: nowClock(),
        });
        if (card.log.length > 5) card.log.length = 5;

        if (s.failCardRemoval) {
          // Chip sudah menulis, tapi kartu dicabut sebelum reader menerima konfirmasi
          s.failCardRemoval = false;
          s.unconfirmed = { seq, balanceBefore: before, counter: card.counter };
          this.seq = seq; // nomor urut sudah dipakai
          step.state = 'fail';
          step.detail = 'Kartu dicabut sebelum respons diterima · status belum pasti';
          s.status = 'card_removed';
          s.retryTimer = 2.4;
          s.message = 'Kartu tercabut. Reader minta tap ulang dan akan cek log di chip.';
          this.cb.onReaderDisplay('fail', 'TAP ULANG', 'kartu tercabut');
          this.cb.onLog(
            `E-money: kartu ${s.req.plate} tercabut saat potong saldo · gate tetap tertutup, tunggu tap ulang`
          );
          this.emitSession();
          return false;
        }

        this.seq = seq;
        s.balanceAfter = card.balance;
        step.state = 'ok';
        step.detail = `${rupiah(before)} − ${rupiah(s.req.fee)} = ${rupiah(card.balance)}`;
        break;
      }
      case 'sign':
        step.state = 'ok';
        step.detail = 'MAC dibuat · log disimpan di gate';
        break;
    }
    this.emitSession();
    return true;
  }

  private decline(s: ActiveSession): void {
    const step = s.steps[s.stepIdx + 1];
    step.state = 'fail';
    step.detail = `Saldo kurang ${rupiah(s.req.fee - s.card.balance)}`;
    s.status = 'declined';
    s.autoResolveTimer = DECLINE_AUTO_RESOLVE_SECONDS;
    s.message = 'Saldo tidak cukup. Palang tetap tertutup.';
    this.cb.onReaderDisplay('fail', 'SALDO KURANG', `saldo ${rupiah(s.card.balance)}`);
    this.cb.onLog(
      `E-money DITOLAK: ${s.req.plate} saldo ${rupiah(s.card.balance)} < tagihan ${rupiah(s.req.fee)} · palang EXIT tetap TERTUTUP`
    );
    this.cb.onGateDecision(s.req.carId, false);
    this.emitSession();
  }

  private approve(s: ActiveSession): void {
    const card = s.card;
    const seq = s.unconfirmed ? s.unconfirmed.seq : this.seq;
    const counter = s.unconfirmed ? s.unconfirmed.counter : card.counter;
    const balanceBefore = s.balanceBefore ?? card.balance + s.req.fee;
    const balanceAfter = s.balanceAfter ?? card.balance;

    const base = {
      txId: `${TERMINAL_ID.replace('-', '')}-${dateStamp()}-${String(seq).padStart(5, '0')}`,
      seq,
      terminalId: TERMINAL_ID,
      samId: `SAM-${card.issuer.toUpperCase()}-0${1 + ISSUER_IDS.indexOf(card.issuer)}`,
      issuer: card.issuer,
      uid: card.uid,
      last4: card.last4,
      plate: s.req.plate,
      entryTime: s.req.entryTime,
      exitTime: s.req.exitTime,
      durationSec: s.req.durationSec,
      amount: s.req.fee,
      balanceBefore,
      balanceAfter,
      cardCounter: counter,
      time: nowClock(),
      recovered: s.recovered || undefined,
    };
    const mac = computeSimMac(base);
    const rec: TxRecord = { ...base, mac, status: 'pending' };
    this.records.unshift(rec);
    this.trimRecords();

    s.status = 'approved';
    s.mac = mac;
    s.txId = rec.txId;
    s.message = s.recovered
      ? 'Transaksi dipulihkan dari log kartu. Lunas, palang naik.'
      : 'Lunas. Palang naik.';
    this.cb.onReaderDisplay('ok', 'LUNAS', `sisa ${rupiah(balanceAfter)}`);
    this.cb.onLog(
      `E-money LUNAS: ${s.req.plate} ${ISSUERS[card.issuer].brand} −${rupiah(s.req.fee)} · sisa ${rupiah(balanceAfter)} · MAC ${mac.slice(0, 8)}… · palang EXIT NAIK`
    );
    this.emitSession();

    // Reader bebas untuk mobil berikutnya
    const carId = s.req.carId;
    this.session = null;
    this.lastViewHideTimer = 3.5;
    this.queueStartDelay = this.queue.length > 0 ? 0.8 : 0;
    this.cb.onGateDecision(carId, true);
    this.emitTerminal();
  }

  // ---------------------------------------------------------------- batch & settlement

  /** Transaksi yang belum settle tidak pernah dibuang; yang sudah settle disimpan 40 terakhir. */
  private trimRecords(): void {
    let settledKept = 0;
    this.records = this.records.filter((r) => {
      if (r.status !== 'settled') return true;
      settledKept++;
      return settledKept <= 40;
    });
  }

  private pendingRecords(): TxRecord[] {
    const inFlightIds = this.inFlight?.txIds;
    return this.records.filter((r) => r.status === 'pending' && !inFlightIds?.has(r.txId));
  }

  private tryUpload(manual: boolean): void {
    if (this.uploading) {
      if (manual) this.cb.onLog('Upload batch masih berjalan');
      return;
    }
    const pending = this.pendingRecords();
    if (pending.length === 0) {
      if (manual) this.cb.onLog('Tidak ada transaksi yang menunggu upload');
      return;
    }
    if (!this.online) {
      if (manual) {
        this.cb.onLog(
          `Upload GAGAL: uplink putus · ${pending.length} transaksi tetap aman di penyimpanan gate`
        );
      }
      return;
    }

    this.uploading = true;
    this.batchSeq++;
    const batchId = `B-${dateStamp()}-${String(this.batchSeq).padStart(3, '0')}`;
    const txIds = new Set(pending.map((r) => r.txId));
    this.inFlight = { batchId, uploadedAt: nowClock(), txIds };
    const total = pending.reduce((n, r) => n + r.amount, 0);
    this.cb.onLog(
      `Upload batch ${batchId}: ${pending.length} transaksi · ${rupiah(total)} · gate → server operator`
    );
    this.emitTerminal();

    this.cb.onUpload(pending.length, () => {
      if (!this.inFlight || this.inFlight.batchId !== batchId) return;
      for (const r of this.records) {
        if (txIds.has(r.txId)) {
          r.status = 'uploaded';
          r.batchId = batchId;
        }
      }
      this.cb.onLog(`Batch ${batchId} diterima server operator · diteruskan ke bank acquirer`);
      this.settleTimer = 1.6;
      this.emitTerminal();
    });
  }

  private settleInFlight(): void {
    const flight = this.inFlight;
    if (!flight) return;
    const txs = this.records.filter((r) => flight.txIds.has(r.txId));

    let macValid = 0;
    const byIssuer = new Map<IssuerId, SettlementIssuerRow>();
    for (const r of txs) {
      // Bank menghitung ulang MAC dengan salinan kunci SAM miliknya
      const { mac, status: _s, batchId: _b, ...rest } = r;
      void _s;
      void _b;
      if (computeSimMac(rest) === mac) macValid++;
      const row = byIssuer.get(r.issuer) ?? {
        issuer: r.issuer,
        count: 0,
        amount: 0,
        route: r.issuer === ACQUIRER ? 'on-us' : 'kliring',
      };
      row.count++;
      row.amount += r.amount;
      byIssuer.set(r.issuer, row);
      r.status = 'settled';
    }

    const gross = txs.reduce((n, r) => n + r.amount, 0);
    const mdr = Math.round(gross * MDR_RATE);
    const report: SettlementReport = {
      batchId: flight.batchId,
      uploadedAt: flight.uploadedAt,
      settledAt: nowClock(),
      txCount: txs.length,
      macValid,
      gross,
      mdr,
      net: gross - mdr,
      byIssuer: [...byIssuer.values()].sort((a, b) => b.amount - a.amount),
    };
    this.lastSettlement = report;
    this.settledNetTotal += report.net;
    this.trimRecords();
    this.inFlight = null;
    this.uploading = false;
    this.oldestPendingAge = 0;

    const kliring = report.byIssuer.filter((r) => r.route === 'kliring').reduce((n, r) => n + r.count, 0);
    this.cb.onLog(
      `Settlement ${report.batchId}: MAC valid ${macValid}/${txs.length} · ${rupiah(gross)} − MDR ${rupiah(mdr)} = ${rupiah(report.net)} ke rekening operator` +
        (kliring > 0 ? ` · ${kliring} transaksi lewat kliring antarbank` : '')
    );
    this.emitTerminal();
  }

  // ---------------------------------------------------------------- views

  private emitSession(): void {
    const s = this.session;
    if (!s) return;
    this.cb.onSession({
      carId: s.req.carId,
      plate: s.req.plate,
      issuer: s.card.issuer,
      last4: s.card.last4,
      uid: s.card.uid,
      entryTime: s.req.entryTime,
      exitTime: s.req.exitTime,
      durationSec: s.req.durationSec,
      fee: s.req.fee,
      feeLabel: s.req.feeLabel,
      steps: s.steps.map((x) => ({ ...x })),
      status: s.status,
      balanceBefore: s.balanceBefore,
      balanceAfter: s.balanceAfter,
      mac: s.mac,
      txId: s.txId,
      message: s.message,
      autoResolveIn: s.autoResolveTimer !== null ? Math.ceil(s.autoResolveTimer) : null,
      queueBehind: this.queue.length,
      recovered: s.recovered,
    });
  }

  private emitTerminal(): void {
    const pending = this.pendingRecords();
    const nextAuto =
      pending.length > 0 && this.online && !this.uploading
        ? Math.max(0, Math.ceil(AUTO_UPLOAD_SECONDS - this.oldestPendingAge))
        : null;
    this.cb.onTerminal({
      online: this.online,
      uploading: this.uploading,
      pendingCount: pending.length,
      pendingAmount: pending.reduce((n, r) => n + r.amount, 0),
      nextAutoUploadIn: nextAuto,
      lastSettlement: this.lastSettlement,
      recent: this.records.slice(0, 6).map((r) => ({ ...r })),
      totalTx: this.seq,
      settledNetTotal: this.settledNetTotal,
      nextLowBalance: this.nextLowBalance,
      nextCardRemoved: this.nextCardRemoved,
    });
  }
}

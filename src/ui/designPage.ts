import { SLOT_CONFIGS } from '../scene/parkingScene';
import {
  SOLAR_ARRAY_KWP,
  SOLAR_PANEL_COUNT,
  SOLAR_PANEL_WP,
  SOLAR_SYSTEM_DERATE,
  solarOutputKw,
} from '../types';

/**
 * Halaman "Rancangan Sistem": rancangan versi nyata dari sistem parkir pintar yang
 * disimulasikan di 3D. Dimulai dari daftar bahan (bill of materials), lalu arsitektur,
 * jalur komunikasi, dan alur kerja. Dibuka dari tombol "Rancangan" di header atau #rancangan.
 */

interface BomItem {
  name: string;
  fn: string;
  qty: string;
  spec: string;
  /** true = tidak tampil di simulasi 3D, tapi dibutuhkan untuk versi nyata */
  realOnly?: boolean;
}

interface BomGroup {
  id: string;
  title: string;
  icon: string;
  tone: 'blue' | 'green' | 'teal' | 'amber' | 'indigo' | 'slate';
  note?: string;
  items: BomItem[];
}

const SLOT_COUNT = SLOT_CONFIGS.length; // 14 slot di simulasi (Zona A 8, Zona B 6)
const ZONE_A = SLOT_CONFIGS.filter((s) => s.zone === 'A').length;
const ZONE_B = SLOT_CONFIGS.filter((s) => s.zone === 'B').length;
const GATE_COUNT = 2; // ENTRANCE + EXIT
const EV_BAYS = 2;
const SOLAR_PANELS = SOLAR_PANEL_COUNT; // kanopi carport 2 baris x 4 kolom
const PANEL_WP = SOLAR_PANEL_WP;
const idNum = (n: number, digits = 1): string => n.toFixed(digits).replace('.', ',');

const BOM: BomGroup[] = [
  {
    id: 'gate',
    title: 'Gerbang Masuk & Keluar',
    icon: '🚧',
    tone: 'blue',
    note: 'Dua jalur: ENTRANCE dan EXIT, masing-masing dengan palang, kamera ANPR, dan sensor pendekat.',
    items: [
      {
        name: 'Palang pintu otomatis (boom barrier)',
        fn: 'Membuka dan menutup jalur kendaraan di gerbang',
        qty: `${GATE_COUNT} unit`,
        spec: 'Motor DC/BLDC 24 V, lengan 4–4,5 m, buka 1,5–3 s, input kontak kering atau RS485, auto-reverse saat terhalang',
      },
      {
        name: 'Kamera ANPR / LPR',
        fn: 'Membaca plat nomor saat masuk dan keluar (tiket tanpa kertas)',
        qty: `${GATE_COUNT} unit`,
        spec: 'IP camera 2–4 MP, IR illuminator, WDR ≥120 dB, PoE 802.3af, ONVIF/RTSP, model OCR plat Indonesia',
      },
      {
        name: 'Detektor loop induktif',
        fn: 'Mendeteksi mobil di depan palang (arming) dan di bawah palang (safety)',
        qty: `${GATE_COUNT} modul + ${GATE_COUNT * 2} loop`,
        spec: 'Modul 2 kanal 12/24 V, output relay, kawat loop 1,5 mm² ditanam di aspal',
      },
      {
        name: 'Pengendali gerbang (gate controller)',
        fn: 'Membaca loop, menggerakkan palang, menerima keputusan buka dari server',
        qty: `${GATE_COUNT} unit`,
        spec: 'ESP32-S3 + modul relay 2 kanal + transceiver RS485 (MAX485), catu 24 V → 5 V, housing IP65',
      },
      {
        name: 'Node sensor IoT gerbang',
        fn: 'Mendeteksi kendaraan yang mendekat dan mengirim kejadian ke gateway',
        qty: `${GATE_COUNT} unit`,
        spec: 'Sensor jarak LiDAR ToF (jangkauan ±12 m, UART) atau radar 24 GHz, ESP32, MQTT via Wi-Fi',
      },
      {
        name: 'Papan LED info slot kosong',
        fn: 'Menampilkan jumlah slot kosong per zona untuk pengemudi di ENTRANCE, atau PENUH',
        qty: '1 unit (dua sisi)',
        spec: 'Panel LED outdoor P4/P5 RGB, kontroler HUB75 (ESP32 atau kontroler LED khusus), IP65',
      },
      {
        name: 'Pembaca kartu RFID / e-money + QRIS',
        fn: 'Tap masuk (tulis data masuk ke kartu) di ENTRANCE dan bayar tarif di EXIT',
        qty: `${GATE_COUNT} unit`,
        spec: 'NFC 13,56 MHz (ISO 14443 A/B), slot SAM multi-bank (e-money, TapCash, Flazz, BRIZZI), layar tarif, QRIS dinamis, penyimpanan log offline, koneksi Ethernet',
      },
    ],
  },
  {
    id: 'slot',
    title: 'Area Slot Parkir',
    icon: '🅿️',
    tone: 'green',
    note: `${SLOT_COUNT} slot: Zona A ${ZONE_A} slot, Zona B ${ZONE_B} slot. Satu sensor dan satu lampu per slot.`,
    items: [
      {
        name: 'Sensor deteksi kendaraan per slot',
        fn: 'Mengetahui slot terisi atau kosong',
        qty: `${SLOT_COUNT} unit`,
        spec: 'Ultrasonik tahan air (JSN-SR04T, 25–450 cm) di bollard, atau sensor geomagnetik tanam untuk area terbuka',
      },
      {
        name: 'Lampu indikator slot',
        fn: 'Hijau = kosong, merah = terisi',
        qty: `${SLOT_COUNT} unit`,
        spec: 'LED RGB 12 V atau WS2812B dalam kubah difuser, IP65',
      },
      {
        name: 'Node slot (mikrokontroler)',
        fn: 'Membaca sensor, menyalakan lampu, mengirim status ke gateway',
        qty: `${SLOT_COUNT} unit`,
        spec: 'ESP32-C3, MQTT via Wi-Fi atau ESP-NOW. Opsi hemat: 1 node RS485 per baris (4 node) dengan kabel ke tiap sensor',
      },
      {
        name: 'Tiang bollard + housing',
        fn: 'Tempat sensor, lampu, dan node di ujung slot',
        qty: `${SLOT_COUNT} unit`,
        spec: 'Tiang baja ±80 cm, housing ABS/polikarbonat IP65, kabel gland',
      },
    ],
  },
  {
    id: 'ev',
    title: 'EV Charging & Solar Carport',
    icon: '⚡',
    tone: 'teal',
    note: `Daya surya di simulasi dihitung dari ${SOLAR_PANELS} panel ini: ${idNum(SOLAR_ARRAY_KWP)} kWp × (iradiasi ÷ 1000 W/m²) × ${idNum(SOLAR_SYSTEM_DERATE, 2)} (faktor rugi sistem). Saat matahari terik (1000 W/m²) keluarannya ±${idNum(solarOutputKw(1.5))} kW, cukup untuk sebagian daya charger, sisanya dari PLN.`,
    items: [
      {
        name: 'EV charger AC',
        fn: 'Mengisi baterai mobil listrik dan mencatat energi (kWh) untuk tagihan',
        qty: `${EV_BAYS} unit`,
        spec: 'Konektor Type 2 (IEC 62196), 7,4 kW 1 fasa atau 22 kW 3 fasa, OCPP 1.6J, meter kWh internal, RFID',
      },
      {
        name: 'Panel surya monokristalin',
        fn: 'Atap carport sekaligus sumber energi untuk charger',
        qty: `${SOLAR_PANELS} panel`,
        spec: `±${PANEL_WP} Wp per panel, efisiensi ≥21%, total ${idNum(SOLAR_ARRAY_KWP)} kWp`,
      },
      {
        name: 'Inverter on-grid / hibrida',
        fn: 'Mengubah DC panel menjadi AC dan sinkron dengan PLN',
        qty: '1 unit',
        spec: '5 kW, MPPT ganda, monitoring Modbus RS485/TCP',
      },
      {
        name: 'Power meter digital',
        fn: 'Mengukur produksi surya dan pemakaian charger',
        qty: '1 unit',
        spec: 'Meter 3 fasa, Modbus RTU (RS485), kelas akurasi 1',
        realOnly: true,
      },
      {
        name: 'Struktur carport',
        fn: 'Rangka penopang kanopi panel di atas bay EV',
        qty: '1 set (6 tiang)',
        spec: 'Baja galvanis, pondasi beton, kemiringan panel ±7°',
      },
      {
        name: 'Panel listrik & proteksi',
        fn: 'Pengaman jalur AC/DC charger dan surya',
        qty: '1 set',
        spec: 'MCB, RCD Type A + deteksi DC 6 mA (atau Type B) per charger, SPD AC/DC, kabel DC 4–6 mm²',
        realOnly: true,
      },
    ],
  },
  {
    id: 'network',
    title: 'Jaringan, Gateway & Server',
    icon: '📡',
    tone: 'indigo',
    items: [
      {
        name: 'IoT Gateway / Control Hub',
        fn: 'Mengumpulkan data semua node dan meneruskannya ke server',
        qty: '1 unit',
        spec: 'Raspberry Pi 5 (4 GB) atau gateway industri, broker MQTT lokal (Mosquitto), port RS485, buffer saat internet putus',
      },
      {
        name: 'Access point Wi-Fi outdoor',
        fn: 'Jaringan nirkabel untuk node slot dan node gerbang',
        qty: '2 unit',
        spec: 'Wi-Fi 2,4 GHz (untuk ESP32), IP65, PoE',
        realOnly: true,
      },
      {
        name: 'Switch PoE',
        fn: 'Menyambungkan kamera, access point, dan gateway',
        qty: '1 unit',
        spec: '8 port gigabit, anggaran PoE ≥ 60 W, mendukung VLAN',
        realOnly: true,
      },
      {
        name: 'Router internet',
        fn: 'Koneksi gateway ke cloud',
        qty: '1 unit',
        spec: 'Fiber atau 4G LTE sebagai cadangan (failover)',
        realOnly: true,
      },
      {
        name: 'UPS',
        fn: 'Menjaga gateway, switch, dan gerbang tetap hidup saat listrik padam',
        qty: '1 unit',
        spec: '1 kVA online, cukup ±30 menit untuk beban jaringan dan pengendali',
        realOnly: true,
      },
      {
        name: 'Server / cloud',
        fn: 'Database transaksi, perhitungan tarif, API, dan data realtime',
        qty: '1 layanan',
        spec: 'Node.js + Firebase atau VPS, MQTT over TLS, WebSocket untuk dashboard',
      },
      {
        name: 'Kabel & jalur kabel',
        fn: 'Daya dan data antar perangkat',
        qty: '1 lot',
        spec: 'UTP Cat6 outdoor, kabel RS485 twisted pair, kabel daya NYY, conduit HDPE',
        realOnly: true,
      },
    ],
  },
  {
    id: 'software',
    title: 'Perangkat Lunak',
    icon: '💻',
    tone: 'slate',
    items: [
      {
        name: 'Firmware node',
        fn: 'Program ESP32 untuk sensor slot, gerbang, dan papan LED',
        qty: '3 jenis',
        spec: 'Arduino / ESP-IDF, OTA update, MQTT dengan QoS 1',
      },
      {
        name: 'Engine pembaca plat (LPR)',
        fn: 'OCR plat nomor dari video kamera',
        qty: '1',
        spec: 'Di kamera (edge) atau di server, akurasi target ≥95%',
      },
      {
        name: 'Backend & billing',
        fn: 'Mencatat masuk/keluar, menghitung tarif parkir dan EV',
        qty: '1',
        spec: 'Tarif mengikuti simulasi: Rp 5.000 jam pertama, Rp 3.000/jam berikutnya, EV Rp 2.500/kWh',
      },
      {
        name: 'Dashboard operator + Smart Park IoT App',
        fn: 'Pantauan realtime slot, gerbang, EV, dan surya',
        qty: '2 aplikasi',
        spec: 'Web dashboard (React/TypeScript) dan aplikasi mobile pengguna',
      },
    ],
  },
];

const LINKS: { from: string; to: string; via: string }[] = [
  { from: 'Node slot (ESP32-C3)', to: 'Gateway', via: 'MQTT via Wi-Fi atau ESP-NOW' },
  { from: 'Gate controller', to: 'Gateway', via: 'RS485 (Modbus RTU) atau MQTT' },
  { from: 'Kamera ANPR', to: 'Server LPR', via: 'RTSP / event HTTP lewat switch PoE' },
  { from: 'EV charger', to: 'Server', via: 'OCPP 1.6J (WebSocket)' },
  { from: 'Inverter & power meter', to: 'Gateway', via: 'Modbus RS485 / TCP' },
  { from: 'Gateway', to: 'Cloud', via: 'MQTT over TLS (port 8883)' },
  { from: 'Cloud', to: 'Dashboard & App', via: 'WebSocket / Firebase realtime' },
];

const TOPICS: { topic: string; payload: string }[] = [
  { topic: 'parking/slot/A6/status', payload: '{"occupied": true, "ts": 1765555200}' },
  { topic: 'parking/gate/entrance/event', payload: '{"dir": "IN", "plate": "B 7742 IOT"}' },
  { topic: 'parking/gate/counter', payload: '{"in": 12, "out": 9, "inside": 9}' },
  { topic: 'parking/sign/entrance', payload: '{"free": 10, "total": 14, "zoneA": 6, "zoneB": 4, "ev": 0}' },
  { topic: 'parking/ev/1/session', payload: '{"kwh": 12.0, "soc": 64}' },
  { topic: 'parking/solar/power', payload: '{"kw": 2.5, "irr": 667}' },
];

const ARCH_LAYERS: { title: string; tone: BomGroup['tone']; items: string[] }[] = [
  {
    title: 'Perangkat Lapangan',
    tone: 'blue',
    items: ['Sensor slot + LED', 'Loop detector', 'Kamera ANPR', 'EV charger', 'Inverter & meter'],
  },
  { title: 'Kendali Lokal', tone: 'green', items: ['Node slot ESP32-C3', 'Gate controller ESP32-S3', 'Kontroler papan LED'] },
  { title: 'IoT Gateway', tone: 'indigo', items: ['Raspberry Pi 5', 'Broker MQTT lokal', 'Buffer offline'] },
  { title: 'Server / Cloud', tone: 'amber', items: ['API & database', 'Engine LPR', 'Billing & OCPP'] },
  { title: 'Aplikasi', tone: 'teal', items: ['Dashboard operator', 'Smart Park IoT App', 'Papan LED slot kosong'] },
];

const FLOWS: { title: string; icon: string; steps: string[] }[] = [
  {
    title: 'Kendaraan masuk',
    icon: '➡️',
    steps: [
      'Mobil berhenti di atas loop arming di depan palang ENTRANCE.',
      'Kamera ANPR membaca plat, server mencatat plat dan jam masuk (cadangan jika kartu bermasalah).',
      'Pengemudi menempel kartu e-money: reader menulis data masuk (gerbang + jam) ke chip, saldo belum dipotong.',
      'Setelah data masuk tertulis, gate controller membuka palang.',
      'Setelah loop safety kosong, palang turun dan penghitung "Masuk" bertambah 1.',
    ],
  },
  {
    title: 'Parkir di slot',
    icon: '🅿️',
    steps: [
      'Sensor slot mendeteksi mobil selama ±3 detik (debounce).',
      'Node slot mengubah lampu dari hijau ke merah.',
      'Status dikirim lewat MQTT ke gateway, lalu ke cloud.',
      'Dashboard, aplikasi, dan papan LED di ENTRANCE memperbarui jumlah slot kosong secara realtime.',
    ],
  },
  {
    title: 'Kendaraan keluar',
    icon: '⬅️',
    steps: [
      'Mobil mendekati EXIT, sensor IoT gerbang dan loop arming aktif.',
      'Kamera ANPR membaca plat, server menghitung durasi dan tarif (plus kWh untuk EV).',
      'Pengemudi menempel kartu yang sama: reader membaca jam masuk dari chip untuk menghitung tarif, memotong saldo langsung di chip (offline), menghapus data masuk, lalu SAM menandatangani bukti transaksi.',
      'Jika kartu tidak punya data masuk (tap masuk pakai kartu lain), jam masuk diambil dari log ANPR plat; jika itu juga tidak ada, berlaku tarif rata.',
      'Jika saldo kurang, palang tetap tertutup sampai pengemudi top-up atau memakai kartu lain.',
      'Palang naik, lalu turun setelah mobil lewat, dan penghitung "Keluar" bertambah 1.',
      'Bukti transaksi dikumpulkan jadi batch, di-upload ke bank acquirer, diverifikasi, lalu dana masuk ke rekening operator setelah dipotong MDR.',
    ],
  },
];

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function countItems(): number {
  return BOM.reduce((n, g) => n + g.items.length, 0);
}

function renderBom(): string {
  return BOM.map(
    (g) => `
      <div class="dp-bom-group">
        <div class="dp-bom-group-head">
          <span class="dp-tone-icon tone-${g.tone}">${g.icon}</span>
          <div>
            <h3>${esc(g.title)}</h3>
            ${g.note ? `<p>${esc(g.note)}</p>` : ''}
          </div>
          <span class="dp-count mono">${g.items.length} item</span>
        </div>
        <div class="dp-table-wrap">
          <table class="dp-table">
            <thead>
              <tr>
                <th class="dp-col-no">No</th>
                <th>Komponen</th>
                <th>Fungsi</th>
                <th class="dp-col-qty">Jumlah</th>
                <th>Spesifikasi tipikal</th>
              </tr>
            </thead>
            <tbody>
              ${g.items
                .map(
                  (it, i) => `
                <tr>
                  <td class="dp-col-no mono">${i + 1}</td>
                  <td class="dp-name">${esc(it.name)}${
                    it.realOnly ? ' <span class="dp-real-tag" title="Tidak tampil di simulasi 3D, dibutuhkan untuk versi nyata">versi nyata</span>' : ''
                  }</td>
                  <td>${esc(it.fn)}</td>
                  <td class="dp-col-qty mono">${esc(it.qty)}</td>
                  <td class="dp-spec">${esc(it.spec)}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>`
  ).join('');
}

function renderArchitecture(): string {
  const layers = ARCH_LAYERS.map(
    (l, i) => `
      <div class="dp-arch-layer tone-${l.tone}">
        <span class="dp-arch-step mono">${i + 1}</span>
        <h4>${esc(l.title)}</h4>
        <ul>${l.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      </div>
      ${i < ARCH_LAYERS.length - 1 ? '<div class="dp-arch-arrow" aria-hidden="true">→</div>' : ''}`
  ).join('');

  const links = LINKS.map(
    (l) => `
      <tr>
        <td>${esc(l.from)}</td>
        <td class="dp-arrow-cell">→</td>
        <td>${esc(l.to)}</td>
        <td class="mono dp-via">${esc(l.via)}</td>
      </tr>`
  ).join('');

  const topics = TOPICS.map(
    (t) => `
      <tr>
        <td class="mono dp-topic">${esc(t.topic)}</td>
        <td class="mono dp-payload">${esc(t.payload)}</td>
      </tr>`
  ).join('');

  return `
    <div class="dp-arch">${layers}</div>
    <div class="dp-two-col">
      <div class="dp-card">
        <h3>Jalur komunikasi</h3>
        <div class="dp-table-wrap">
          <table class="dp-table dp-compact">
            <thead><tr><th>Dari</th><th></th><th>Ke</th><th>Protokol</th></tr></thead>
            <tbody>${links}</tbody>
          </table>
        </div>
      </div>
      <div class="dp-card">
        <h3>Contoh topik MQTT</h3>
        <div class="dp-table-wrap">
          <table class="dp-table dp-compact">
            <thead><tr><th>Topik</th><th>Payload JSON</th></tr></thead>
            <tbody>${topics}</tbody>
          </table>
        </div>
      </div>
    </div>`;
}

function renderFlows(): string {
  return `<div class="dp-flows">${FLOWS.map(
    (f) => `
      <div class="dp-card dp-flow">
        <h3>${f.icon} ${esc(f.title)}</h3>
        <ol>${f.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      </div>`
  ).join('')}</div>`;
}

export class DesignPage {
  private root: HTMLElement;
  private body: HTMLElement;
  private openBtn: HTMLElement | null;

  constructor() {
    this.root = document.getElementById('design-page')!;
    this.body = document.getElementById('design-page-body')!;
    this.openBtn = document.getElementById('btn-open-design');
    this.render();

    this.openBtn?.addEventListener('click', () => this.open());
    document.getElementById('btn-close-design')?.addEventListener('click', () => this.close());
    document.getElementById('btn-print-design')?.addEventListener('click', () => window.print());

    this.root.querySelectorAll<HTMLAnchorElement>('.dp-nav a').forEach((a) => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        const target = document.getElementById(a.dataset.target ?? '');
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    window.addEventListener('hashchange', () => this.syncWithHash());
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen()) this.close();
    });
    this.syncWithHash();
  }

  public isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }

  public open(): void {
    if (location.hash !== '#rancangan') {
      location.hash = 'rancangan';
      return; // hashchange akan memanggil syncWithHash
    }
    this.show(true);
  }

  public close(): void {
    if (location.hash === '#rancangan') {
      history.replaceState(null, '', location.pathname + location.search);
    }
    this.show(false);
  }

  private syncWithHash(): void {
    this.show(location.hash === '#rancangan');
  }

  private show(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
    this.root.setAttribute('aria-hidden', String(!visible));
    document.body.classList.toggle('design-open', visible);
    if (visible) this.root.scrollTop = 0;
  }

  private render(): void {
    const kwp = idNum(SOLAR_ARRAY_KWP);
    this.body.innerHTML = `
      <section class="dp-hero">
        <div>
          <span class="dp-eyebrow">Rancangan Sistem · Versi Nyata</span>
          <h2>Dari simulasi 3D ke lahan parkir sungguhan</h2>
          <p>
            Halaman ini menerjemahkan setiap komponen di simulasi menjadi perangkat nyata:
            apa saja bahannya, berapa jumlahnya untuk tata letak ini, dan bagaimana semuanya terhubung
            dari sensor sampai dashboard.
          </p>
        </div>
        <div class="dp-stats">
          <div class="dp-stat"><strong class="mono">${SLOT_COUNT}</strong><span>Slot parkir</span></div>
          <div class="dp-stat"><strong class="mono">${GATE_COUNT}</strong><span>Gerbang ANPR</span></div>
          <div class="dp-stat"><strong class="mono">${EV_BAYS}</strong><span>Bay EV</span></div>
          <div class="dp-stat"><strong class="mono">${kwp}</strong><span>kWp surya</span></div>
          <div class="dp-stat"><strong class="mono">${countItems()}</strong><span>Jenis komponen</span></div>
        </div>
      </section>

      <nav class="dp-nav">
        <a href="#" data-target="dp-sec-bom">1 · Daftar Bahan</a>
        <a href="#" data-target="dp-sec-arch">2 · Arsitektur</a>
        <a href="#" data-target="dp-sec-flow">3 · Alur Kerja</a>
      </nav>

      <section class="dp-section" id="dp-sec-bom">
        <div class="dp-section-head">
          <h2>1. Daftar Bahan</h2>
          <p>
            Jumlah dihitung dari tata letak di simulasi. Spesifikasi adalah nilai tipikal sebagai titik awal,
            bukan merek wajib. Harga sengaja tidak dicantumkan karena bergantung pada vendor dan volume.
            Label <span class="dp-real-tag">versi nyata</span> menandai komponen yang tidak tampil di 3D tetapi dibutuhkan di lapangan.
          </p>
        </div>
        ${renderBom()}
      </section>

      <section class="dp-section" id="dp-sec-arch">
        <div class="dp-section-head">
          <h2>2. Arsitektur Sistem</h2>
          <p>Data mengalir dari perangkat lapangan, diproses di kendali lokal, dikumpulkan gateway, lalu disimpan dan ditampilkan dari cloud.</p>
        </div>
        ${renderArchitecture()}
      </section>

      <section class="dp-section" id="dp-sec-flow">
        <div class="dp-section-head">
          <h2>3. Alur Kerja</h2>
          <p>Urutan kejadian yang sama dengan yang dijalankan simulasi saat tombol "Jalankan Simulasi Penuh" ditekan.</p>
        </div>
        ${renderFlows()}
      </section>
    `;
  }
}

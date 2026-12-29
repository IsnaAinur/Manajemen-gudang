(function () {
  const session = window.ESAuth.requireRole('ADMIN', '../auth/login.html');
  if (!session) return;

  let activeTab = 'transactions'; // transactions | weekly | alerts | stocks
  let currentAlertCount = 0;
  let lastStocksRows = [];

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  const TAB_META = {
    transactions: { title: 'Laporan Mutasi Transaksi (Audit Log)', source: 'worker-service · db_worker' },
    weekly: { title: 'Laporan Rekapitulasi Arus Barang Mingguan', source: 'worker-service · db_worker' },
    alerts: { title: 'Laporan Peringatan Stok Kritis', source: 'worker-service · db_worker' },
    stocks: { title: 'Laporan Posisi Stok Lengkap', source: 'transaction-service · db_transaction' },
  };

  function updateTraceBadges(res) {
    if (!res) return;
    document.getElementById('servedByBadge').textContent = `Node: ${res.servedBy}`;
    document.getElementById('cidBadge').textContent = `CID: ${res.correlationId}`;
  }

  function showError(msg) {
    const el = document.getElementById('reportsError');
    if (!msg) {
      el.classList.add('hidden');
      el.textContent = '';
      return;
    }
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function updatePrintHeader(filterText = '') {
    const nowText = new Date().toLocaleString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const dateOnly = new Date().toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    document.getElementById('printReportTitle').textContent = TAB_META[activeTab].title;
    document.getElementById('printTimestamp').textContent = `Dicetak: ${nowText}`;
    document.getElementById('printActor').textContent = `Oleh: ${session.user.name}`;
    document.getElementById('printFilterSummary').textContent = filterText ? `Filter: ${filterText}` : '';
    document.getElementById('printSignDate').textContent = `Dicetak tanggal ${dateOnly}`;
    document.getElementById('printSignName').textContent = session.user.name || 'Administrator';
    document.getElementById('printSignNip').textContent = session.user.nip ? `NIP: ${session.user.nip}` : session.user.email;
  }

  function updateTabUi() {
    const map = {
      transactions: 'tabTransactions',
      weekly: 'tabWeekly',
      alerts: 'tabAlerts',
      stocks: 'tabStocks',
    };
    Object.entries(map).forEach(([key, id]) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.className = activeTab === key
        ? 'px-3.5 py-2 rounded text-xs font-semibold es-btn-primary'
        : 'px-3.5 py-2 rounded text-xs font-medium es-btn-outline';
    });

    document.getElementById('filterTransactions').classList.toggle('hidden', activeTab !== 'transactions');
    document.getElementById('filterStocks').classList.toggle('hidden', activeTab !== 'stocks');
    document.getElementById('weeklyChartCard').classList.toggle('hidden', activeTab !== 'weekly');
    document.getElementById('tableTitle').textContent = TAB_META[activeTab].title;
    document.getElementById('tableSourceBadge').textContent = `Sumber: ${TAB_META[activeTab].source}`;
  }

  function renderKpis(cards) {
    document.getElementById('reportKpis').innerHTML = cards.map((c) => `
      <div class="es-card p-4 ${c.accent}">
        <div class="text-xs font-semibold text-[#5E716A] uppercase">${esc(c.label)}</div>
        <div class="mt-1.5 text-2xl font-bold es-tabular ${c.color || 'text-[#13201C]'}">${esc(c.value)}</div>
      </div>
    `).join('');
  }

  function renderWeeklyChart(series) {
    const el = document.getElementById('weeklyChartContainer');
    if (!series || !series.length) {
      el.innerHTML = '<div class="py-8 text-center text-xs text-[#5E716A]">Belum ada data rekap mingguan.</div>';
      return;
    }

    const maxVal = Math.max(40, ...series.flatMap((d) => [d.inbound, d.outbound]));
    const top = Math.ceil(maxVal / 20) * 20;
    const w = 540, h = 195, left = 40, bottom = 160, chartH = 130;
    const groupW = (w - left - 16) / series.length;

    let grid = '';
    for (let i = 0; i <= 3; i++) {
      const val = Math.round((top / 3) * i);
      const y = bottom - (val / top) * chartH;
      grid += `<line x1="${left}" y1="${y}" x2="${w - 10}" y2="${y}" stroke="#DCE3DE" stroke-dasharray="3,3" />
               <text x="${left - 6}" y="${y + 4}" text-anchor="end" fill="#5E716A" font-size="11">${val}</text>`;
    }

    let bars = '';
    series.forEach((d, idx) => {
      const gx = left + idx * groupW + 24;
      const hIn = (d.inbound / top) * chartH;
      const hOut = (d.outbound / top) * chartH;
      bars += `<rect x="${gx}" y="${bottom - hIn}" width="24" height="${hIn}" rx="2" class="es-bar-in" />
               <text x="${gx + 12}" y="${bottom - hIn - 5}" text-anchor="middle" fill="#13201C" font-size="11" font-weight="600">${d.inbound}</text>
               <rect x="${gx + 30}" y="${bottom - hOut}" width="24" height="${hOut}" rx="2" class="es-bar-out" />
               <text x="${gx + 42}" y="${bottom - hOut - 5}" text-anchor="middle" fill="#13201C" font-size="11" font-weight="600">${d.outbound}</text>
               <text x="${gx + 27}" y="${bottom + 18}" text-anchor="middle" fill="#2F403A" font-size="12" font-weight="500">${esc(d.label)}</text>`;
    });

    el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" class="w-full max-w-2xl h-auto">
      ${grid}
      <line x1="${left}" y1="${bottom}" x2="${w - 10}" y2="${bottom}" stroke="#8A9C94" />
      ${bars}
    </svg>`;
  }

  function badgeClass(category) {
    if (category === 'INBOUND') return 'es-badge-green';
    if (category === 'OUTBOUND') return 'es-badge-amber';
    if (category === 'CANCEL') return 'es-badge-red';
    return 'es-badge-slate';
  }

  function statusBadgeClass(status) {
    if (status === 'AMAN') return 'es-badge-green';
    if (status === 'ORDER ULANG') return 'es-badge-amber';
    return 'es-badge-red';
  }

  async function loadAlertsCount() {
    try {
      const res = await window.ESApi.request('/alerts/active');
      currentAlertCount = res.data?.count ?? 0;
      window.ESLayout.renderSidebar({
        role: 'ADMIN',
        user: session.user,
        activeId: 'reports',
        alertCount: currentAlertCount,
      });
    } catch {
      // Abaikan jika worker-service tidak aktif.
    }
  }

  async function loadTransactionsReport() {
    const type = document.getElementById('txType').value;
    const from = document.getElementById('txFrom').value;
    const to = document.getElementById('txTo').value;
    const search = document.getElementById('txSearch').value.trim();

    const params = new URLSearchParams({ type });
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (search) params.set('search', search);

    const filterParts = [`Jenis=${type}`];
    if (from || to) filterParts.push(`Periode=${from || 'Awal'} s/d ${to || 'Sekarang'}`);
    if (search) filterParts.push(`Pencarian="${search}"`);
    updatePrintHeader(filterParts.join(' · '));

    document.getElementById('reportTableHead').innerHTML = `
      <tr class="text-xs uppercase text-[#5E716A] bg-[#F6F8F6] border-b border-[#DCE3DE]">
        <th class="px-3 py-2.5">No</th>
        <th class="px-3 py-2.5">Waktu</th>
        <th class="px-3 py-2.5">Jenis</th>
        <th class="px-3 py-2.5">No. Transaksi</th>
        <th class="px-3 py-2.5">Barang & SKU</th>
        <th class="px-3 py-2.5">Mutasi</th>
        <th class="px-3 py-2.5">Pihak Terkait</th>
        <th class="px-3 py-2.5">Petugas</th>
      </tr>`;

    const res = await window.ESApi.request(`/reports/transactions?${params.toString()}`);
    updateTraceBadges(res);
    const list = res.data?.data || [];
    const s = res.data?.summary || {};

    renderKpis([
      { label: 'Total Transaksi', value: s.total ?? 0, accent: 'es-accent-primary' },
      { label: 'Barang Masuk', value: s.inbound_count ?? 0, accent: 'es-accent-sage', color: 'text-[#1B6B56]' },
      { label: 'Barang Keluar', value: s.outbound_count ?? 0, accent: 'es-accent-ochre', color: 'text-[#C59B43]' },
      { label: 'Dibatalkan', value: s.cancel_count ?? 0, accent: 'es-accent-brick', color: 'text-[#A32A29]' },
    ]);

    const tbody = document.getElementById('reportTableBody');
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="px-4 py-8 text-center text-xs text-[#5E716A]">Tidak ada data transaksi sesuai filter.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map((r, i) => `
      <tr class="border-t border-[#DCE3DE]">
        <td class="px-3 py-2 text-xs es-tabular">${i + 1}</td>
        <td class="px-3 py-2 text-xs whitespace-nowrap es-tabular">${esc(r.occurred_at)}</td>
        <td class="px-3 py-2 text-xs"><span class="px-2 py-0.5 rounded font-semibold ${badgeClass(r.event_category)}">${esc(r.event_label)}</span></td>
        <td class="px-3 py-2 text-xs font-mono font-semibold text-[#145344] whitespace-nowrap">${esc(r.tx_number)}</td>
        <td class="px-3 py-2 text-xs">
          <div class="font-semibold">${esc(r.item_name)}</div>
          <div class="text-[11px] font-mono text-[#5E716A]">${esc(r.item_sku)}</div>
        </td>
        <td class="px-3 py-2 text-xs font-bold es-tabular whitespace-nowrap">${esc(r.qty_delta)}</td>
        <td class="px-3 py-2 text-xs">${esc(r.counterparty)}</td>
        <td class="px-3 py-2 text-xs whitespace-nowrap">${esc(r.actor_name)}</td>
      </tr>`).join('');
  }

  async function loadWeeklyReport() {
    updatePrintHeader('Seluruh periode mingguan yang tercatat di worker-service');
    document.getElementById('reportTableHead').innerHTML = `
      <tr class="text-xs uppercase text-[#5E716A] bg-[#F6F8F6] border-b border-[#DCE3DE]">
        <th class="px-3 py-2.5">No</th>
        <th class="px-3 py-2.5">Kode Minggu</th>
        <th class="px-3 py-2.5">Label</th>
        <th class="px-3 py-2.5 text-right">Barang Masuk (Unit)</th>
        <th class="px-3 py-2.5 text-right">Barang Keluar (Unit)</th>
        <th class="px-3 py-2.5 text-right">Selisih Bersih</th>
      </tr>`;

    const res = await window.ESApi.request('/reports/weekly');
    updateTraceBadges(res);
    const list = res.data?.data || [];
    const s = res.data?.summary || {};
    const net = s.net_total ?? 0;

    renderKpis([
      { label: 'Jumlah Minggu', value: s.week_count ?? 0, accent: 'es-accent-primary' },
      { label: 'Total Masuk', value: s.total_inbound ?? 0, accent: 'es-accent-sage', color: 'text-[#1B6B56]' },
      { label: 'Total Keluar', value: s.total_outbound ?? 0, accent: 'es-accent-ochre', color: 'text-[#C59B43]' },
      { label: 'Selisih Bersih', value: net >= 0 ? `+${net}` : String(net), accent: 'es-accent-slate', color: net >= 0 ? 'text-[#1B6B56]' : 'text-[#A32A29]' },
    ]);

    renderWeeklyChart(list);

    const tbody = document.getElementById('reportTableBody');
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="px-4 py-8 text-center text-xs text-[#5E716A]">Belum ada data rekap mingguan.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map((r, i) => `
      <tr class="border-t border-[#DCE3DE]">
        <td class="px-3 py-2.5 text-xs es-tabular">${i + 1}</td>
        <td class="px-3 py-2.5 text-xs font-mono font-semibold text-[#145344]">${esc(r.week_key)}</td>
        <td class="px-3 py-2.5 text-xs font-medium">${esc(r.label)}</td>
        <td class="px-3 py-2.5 text-xs text-right font-semibold text-[#1B6B56] es-tabular">${r.inbound}</td>
        <td class="px-3 py-2.5 text-xs text-right font-semibold text-[#C59B43] es-tabular">${r.outbound}</td>
        <td class="px-3 py-2.5 text-xs text-right font-bold es-tabular ${r.net >= 0 ? 'text-[#1B6B56]' : 'text-[#A32A29]'}">${r.net >= 0 ? `+${r.net}` : r.net}</td>
      </tr>`).join('');
  }

  async function loadAlertsReport() {
    updatePrintHeader('Daftar seluruh peringatan stok kritis');
    document.getElementById('reportTableHead').innerHTML = `
      <tr class="text-xs uppercase text-[#5E716A] bg-[#F6F8F6] border-b border-[#DCE3DE]">
        <th class="px-3 py-2.5">No</th>
        <th class="px-3 py-2.5">Kode SKU</th>
        <th class="px-3 py-2.5">Nama Barang</th>
        <th class="px-3 py-2.5 text-center">Stok Saat Ini</th>
        <th class="px-3 py-2.5 text-center">Stok Minimum</th>
        <th class="px-3 py-2.5 text-center">Kekurangan</th>
        <th class="px-3 py-2.5">Tingkat</th>
        <th class="px-3 py-2.5">Status</th>
      </tr>`;

    const res = await window.ESApi.request('/reports/alerts');
    updateTraceBadges(res);
    const list = res.data?.data || [];
    const s = res.data?.summary || {};

    renderKpis([
      { label: 'Total Alert', value: s.total ?? 0, accent: 'es-accent-primary' },
      { label: 'Masih Aktif (Open)', value: s.open_count ?? 0, accent: 'es-accent-brick', color: 'text-[#A32A29]' },
      { label: 'Selesai (Resolved)', value: s.resolved_count ?? 0, accent: 'es-accent-sage', color: 'text-[#1B6B56]' },
      { label: 'Prioritas PO', value: list.filter((x) => x.status === 'open').length, accent: 'es-accent-ochre', color: 'text-[#C59B43]' },
    ]);

    const tbody = document.getElementById('reportTableBody');
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="px-4 py-8 text-center text-xs text-[#5E716A]">Tidak ada peringatan stok kritis.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map((a, i) => `
      <tr class="border-t border-[#DCE3DE]">
        <td class="px-3 py-2.5 text-xs es-tabular">${i + 1}</td>
        <td class="px-3 py-2.5 text-xs font-mono font-semibold text-[#145344]">${esc(a.sku)}</td>
        <td class="px-3 py-2.5 text-xs font-semibold">${esc(a.name)}</td>
        <td class="px-3 py-2.5 text-xs text-center font-bold text-[#A32A29] es-tabular">${a.current_stock}</td>
        <td class="px-3 py-2.5 text-xs text-center es-tabular">${a.min_stock}</td>
        <td class="px-3 py-2.5 text-xs text-center font-semibold es-tabular">${a.deficit}</td>
        <td class="px-3 py-2.5 text-xs"><span class="px-2 py-0.5 rounded font-semibold ${a.severity === 'ORDER ULANG' ? 'es-badge-amber' : 'es-badge-red'}">${esc(a.severity)}</span></td>
        <td class="px-3 py-2.5 text-xs"><span class="px-2 py-0.5 rounded font-semibold ${a.status === 'open' ? 'es-badge-red' : 'es-badge-green'}">${esc(String(a.status).toUpperCase())}</span></td>
      </tr>`).join('');
  }

  async function loadStocksReport() {
    const filter = document.getElementById('stockStatusFilter').value;
    const search = document.getElementById('stockSearch').value.trim();
    const params = new URLSearchParams({ filter });
    if (search) params.set('search', search);

    const filterParts = [`Status=${filter.toUpperCase()}`];
    if (search) filterParts.push(`Pencarian="${search}"`);
    updatePrintHeader(filterParts.join(' · '));

    document.getElementById('reportTableHead').innerHTML = `
      <tr class="text-xs uppercase text-[#5E716A] bg-[#F6F8F6] border-b border-[#DCE3DE]">
        <th class="px-3 py-2.5">No</th>
        <th class="px-3 py-2.5">SKU</th>
        <th class="px-3 py-2.5">Nama Barang</th>
        <th class="px-3 py-2.5">Kategori</th>
        <th class="px-3 py-2.5 text-center">Stok</th>
        <th class="px-3 py-2.5 text-center">Min</th>
        <th class="px-3 py-2.5">Status</th>
        <th class="px-3 py-2.5">Rekomendasi</th>
      </tr>`;

    const res = await window.ESApi.request(`/stocks?${params.toString()}`);
    updateTraceBadges(res);
    const list = res.data?.data || [];
    lastStocksRows = list;
    const s = res.data?.summary || {};

    renderKpis([
      { label: 'Total SKU', value: s.total_sku ?? 0, accent: 'es-accent-primary' },
      { label: 'Stok Aman', value: s.safe_count ?? 0, accent: 'es-accent-sage', color: 'text-[#1B6B56]' },
      { label: 'Stok Menipis', value: s.low_count ?? 0, accent: 'es-accent-ochre', color: 'text-[#C59B43]' },
      { label: 'Stok Habis', value: s.out_of_stock_count ?? 0, accent: 'es-accent-brick', color: 'text-[#A32A29]' },
    ]);

    const tbody = document.getElementById('reportTableBody');
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="px-4 py-8 text-center text-xs text-[#5E716A]">Tidak ada data stok sesuai filter.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map((item, i) => `
      <tr class="border-t border-[#DCE3DE]">
        <td class="px-3 py-2 text-xs es-tabular">${i + 1}</td>
        <td class="px-3 py-2 text-xs font-mono font-semibold text-[#145344]">${esc(item.sku)}</td>
        <td class="px-3 py-2 text-xs font-semibold">${esc(item.name)}</td>
        <td class="px-3 py-2 text-xs">${esc(item.category_name)}</td>
        <td class="px-3 py-2 text-xs text-center font-bold es-tabular ${item.is_low_stock ? 'text-[#A32A29]' : 'text-[#1B6B56]'}">${item.stock} ${esc(item.unit)}</td>
        <td class="px-3 py-2 text-xs text-center es-tabular">${item.min_stock}</td>
        <td class="px-3 py-2 text-xs"><span class="px-2 py-0.5 rounded font-semibold ${statusBadgeClass(item.status)}">${esc(item.status)}</span></td>
        <td class="px-3 py-2 text-xs text-[#2F403A]">${esc(item.recommendation)}</td>
      </tr>`).join('');
  }

  async function loadActiveTab() {
    showError('');
    updateTabUi();
    document.getElementById('reportTableBody').innerHTML =
      '<tr><td colspan="8" class="px-4 py-8 text-center text-xs text-[#5E716A]">Memuat data laporan...</td></tr>';

    try {
      if (activeTab === 'transactions') await loadTransactionsReport();
      else if (activeTab === 'weekly') await loadWeeklyReport();
      else if (activeTab === 'alerts') await loadAlertsReport();
      else await loadStocksReport();
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      showError(`Gagal memuat laporan: ${err.message}`);
      document.getElementById('reportTableBody').innerHTML =
        '<tr><td colspan="8" class="px-4 py-8 text-center text-xs text-[#A32A29]">Tidak dapat memuat data laporan dari layanan backend.</td></tr>';
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function csvCell(val) {
    let s = String(val ?? '');
    if (s && ['=', '@', '\t', '\r'].includes(s[0])) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  }

  async function exportCsv() {
    showError('');

    if (activeTab === 'stocks') {
      if (!lastStocksRows.length) {
        window.ESLayout.showToast('Tidak ada data stok untuk diexport.');
        return;
      }
      const headers = ['SKU', 'Nama Barang', 'Kategori', 'Stok', 'Satuan', 'Stok Minimum', 'Status', 'Rekomendasi'];
      const lines = [headers.map(csvCell).join(',')];
      lastStocksRows.forEach((item) => {
        lines.push([
          item.sku, item.name, item.category_name, item.stock, item.unit,
          item.min_stock, item.status, item.recommendation,
        ].map(csvCell).join(','));
      });
      const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      downloadBlob(blob, `laporan_posisi_stok_${Date.now()}.csv`);
      window.ESLayout.showToast('File CSV posisi stok berhasil diunduh.');
      return;
    }

    const base = window.ES_CONFIG.API_BASE_URL.replace(/\/$/, '');
    const params = new URLSearchParams({ report_type: activeTab });
    if (activeTab === 'transactions') {
      const type = document.getElementById('txType').value;
      const from = document.getElementById('txFrom').value;
      const to = document.getElementById('txTo').value;
      const search = document.getElementById('txSearch').value.trim();
      params.set('type', type);
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      if (search) params.set('search', search);
    }

    try {
      const res = await fetch(`${base}/reports/export/csv?${params.toString()}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${session.token}`,
          'Accept': 'text/csv, application/json',
        },
      });
      if (res.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || `HTTP ${res.status}`);
      }
      const cd = res.headers.get('Content-Disposition') || '';
      const match = cd.match(/filename="?([^";]+)"?/i);
      const filename = match ? match[1] : `laporan_${activeTab}.csv`;
      const blob = await res.blob();
      downloadBlob(blob, filename);
      window.ESLayout.showToast(`File ${filename} berhasil diunduh.`);
    } catch (err) {
      showError(`Gagal mengexport CSV: ${err.message}`);
    }
  }

  // Bindings
  document.getElementById('tabTransactions').addEventListener('click', () => { activeTab = 'transactions'; loadActiveTab(); });
  document.getElementById('tabWeekly').addEventListener('click', () => { activeTab = 'weekly'; loadActiveTab(); });
  document.getElementById('tabAlerts').addEventListener('click', () => { activeTab = 'alerts'; loadActiveTab(); });
  document.getElementById('tabStocks').addEventListener('click', () => { activeTab = 'stocks'; loadActiveTab(); });

  document.getElementById('btnApplyTxFilter').addEventListener('click', loadActiveTab);
  document.getElementById('btnResetTxFilter').addEventListener('click', () => {
    document.getElementById('txSearch').value = '';
    document.getElementById('txType').value = 'ALL';
    document.getElementById('txFrom').value = '';
    document.getElementById('txTo').value = '';
    loadActiveTab();
  });
  document.getElementById('btnApplyStockFilter').addEventListener('click', loadActiveTab);

  document.getElementById('btnExportCsv').addEventListener('click', exportCsv);
  document.getElementById('btnPrint').addEventListener('click', () => {
    window.print();
  });

  document.getElementById('menuToggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('hidden');
    document.getElementById('sidebarBackdrop').classList.toggle('hidden');
  });
  document.getElementById('sidebarBackdrop').addEventListener('click', () => {
    document.getElementById('sidebar').classList.add('hidden');
    document.getElementById('sidebarBackdrop').classList.add('hidden');
  });

  window.ESLayout.renderSidebar({
    role: 'ADMIN',
    user: session.user,
    activeId: 'reports',
    alertCount: 0,
  });

  loadActiveTab();
  loadAlertsCount();
})();

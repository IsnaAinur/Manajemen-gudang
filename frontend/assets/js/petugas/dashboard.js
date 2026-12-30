(function () {
  const session = window.ESAuth.requireRole('PETUGAS', '../auth/login.html');
  if (!session) return;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  let currentAlerts = [];

  window.ESLayout.renderSidebar({
    role: 'PETUGAS',
    user: session.user,
    activeId: 'dashboard',
    alertCount: 0,
  });

  function setStatusIndicator(id, ok, label) {
    const el = document.getElementById(id);
    if (!el) return;
    const dotCls = ok ? 'bg-[#176A54]' : 'bg-[#B42D2D]';
    const textCls = ok ? 'text-[#13201C] font-medium' : 'text-[#911B1B] font-medium';
    el.className = `inline-flex items-center gap-1.5 ${textCls}`;
    el.innerHTML = `<span class="w-2 h-2 rounded-full ${dotCls}"></span> ${esc(label)}`;
  }

  function renderChart(series) {
    const el = document.getElementById('chartContainer');
    if (!series || series.length === 0) {
      el.innerHTML = '<div class="py-8 text-center text-xs text-[#5E716A]">Belum ada data grafik arus barang.</div>';
      return;
    }

    const maxVal = Math.max(40, ...series.flatMap((d) => [Number(d.inbound || 0), Number(d.outbound || 0)]));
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
      const inVal = Number(d.inbound || 0);
      const outVal = Number(d.outbound || 0);
      const gx = left + idx * groupW + 24;
      const hIn = (inVal / top) * chartH;
      const hOut = (outVal / top) * chartH;
      bars += `<rect x="${gx}" y="${bottom - hIn}" width="24" height="${hIn}" rx="3" class="es-bar-in" />
               <text x="${gx + 12}" y="${bottom - hIn - 5}" text-anchor="middle" fill="#13201C" font-size="11" font-weight="600">${inVal}</text>
               <rect x="${gx + 30}" y="${bottom - hOut}" width="24" height="${hOut}" rx="3" class="es-bar-out" />
               <text x="${gx + 42}" y="${bottom - hOut - 5}" text-anchor="middle" fill="#13201C" font-size="11" font-weight="600">${outVal}</text>
               <text x="${gx + 27}" y="${bottom + 18}" text-anchor="middle" fill="#2F403A" font-size="12" font-weight="500">${esc(d.label)}</text>`;
    });

    el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" class="w-full max-w-2xl h-auto">
      ${grid}
      <line x1="${left}" y1="${bottom}" x2="${w - 10}" y2="${bottom}" stroke="#8A9C94" />
      ${bars}
    </svg>`;
  }

  function renderActivities(list) {
    const el = document.getElementById('activityFeed');
    if (!list || list.length === 0) {
      el.innerHTML = '<div class="py-4 text-center text-xs text-[#5E716A]">Belum ada aktivitas gudang terbaru.</div>';
      return;
    }

    el.innerHTML = list.slice(0, 5).map((a) => {
      const isIn = String(a.event_type || '').toUpperCase().includes('IN');
      const cls = isIn ? 'es-badge-green' : 'es-badge-amber';
      return `<div class="py-2.5 border-b border-[#DCE3DE] last:border-b-0">
        <div class="flex items-center gap-2">
          <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold ${cls}">${esc(a.event_type)}</span>
          <span class="text-xs font-semibold es-tabular text-[#13201C]">${esc(a.qty_delta)}</span>
        </div>
        <div class="text-xs font-medium text-[#13201C] mt-1 truncate">${esc(a.item_name)}</div>
        <div class="text-[11px] text-[#5E716A] truncate">${esc(a.counterparty)} · ${esc(a.occurred_at)}</div>
      </div>`;
    }).join('');
  }

  function renderAlerts(alerts, stockAlertCount) {
    currentAlerts = alerts || [];
    const totalCount = typeof stockAlertCount === 'number' ? stockAlertCount : currentAlerts.length;
    document.getElementById('alertBtnLabel').textContent = `Alert Stok: ${totalCount} Item`;

    const summaryBox = document.getElementById('alertSummaryBox');
    if (totalCount > 0) {
      summaryBox.innerHTML = `<strong>Perhatian:</strong> ${totalCount} item berada di bawah atau sama dengan batas stok minimum.`;
      summaryBox.classList.remove('hidden');
    } else {
      summaryBox.classList.add('hidden');
    }

    window.ESLayout.renderSidebar({
      role: 'PETUGAS',
      user: session.user,
      activeId: 'dashboard',
      alertCount: totalCount,
    });

    const tbody = document.getElementById('alertTableBody');
    if (!currentAlerts.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="py-4 text-center text-xs text-[#5E716A]">Tidak ada item dengan peringatan stok aktif.</td></tr>';
      return;
    }

    tbody.innerHTML = currentAlerts.map((a) => `
      <tr class="border-t border-[#DCE3DE]">
        <td class="py-2 pr-3 font-mono text-xs font-semibold">${esc(a.sku)}</td>
        <td class="py-2 pr-3 text-xs font-medium">${esc(a.name)}</td>
        <td class="py-2 pr-3 text-xs font-bold text-[#911B1B] es-tabular">${a.current_stock}</td>
        <td class="py-2 pr-3 text-xs text-[#5E716A] es-tabular">${a.min_stock}</td>
        <td class="py-2 text-xs">
          <span class="px-2 py-0.5 rounded font-semibold ${a.severity === 'HABIS' ? 'es-badge-red' : (a.severity === 'ORDER ULANG' ? 'es-badge-amber' : 'es-badge-red')}">${esc(a.severity)}</span>
        </td>
      </tr>
    `).join('');
  }

  async function loadDashboard() {
    const errBox = document.getElementById('dashError');
    errBox.classList.add('hidden');

    let workerOk = false;
    let txOk = false;
    let dashData = null;
    let stockAlerts = null;
    let totalSkuLive = null;
    let lowStockLive = null;

    try {
      const [dashRes, stockRes] = await Promise.allSettled([
        window.ESApi.request('/dashboard/summary'),
        window.ESApi.request('/stocks?filter=all'),
      ]);

      if (dashRes.status === 'fulfilled') {
        workerOk = true;
        dashData = dashRes.value.data;
        document.getElementById('servedByBadge').textContent = `Node: ${dashRes.value.servedBy}`;
        document.getElementById('cidBadge').textContent = `CID: ${dashRes.value.correlationId}`;
      } else if (dashRes.reason?.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }

      if (stockRes.status === 'fulfilled') {
        txOk = true;
        const sum = stockRes.value.data?.summary;
        const rows = stockRes.value.data?.data || [];
        if (sum) {
          totalSkuLive = Number(sum.total_sku ?? 0);
          lowStockLive = Number(sum.low_count ?? 0);
        }
        // Gunakan alert stok asli dari tabel items db_transaction bila tersedia
        stockAlerts = rows
          .filter((r) => r.is_low_stock)
          .map((r) => ({
            item_id: r.id,
            sku: r.sku,
            name: r.name,
            current_stock: r.stock,
            min_stock: r.min_stock,
            severity: r.status || 'MENIPIS!',
          }));
      } else if (stockRes.reason?.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }

      setStatusIndicator('statusGateway', workerOk || txOk, 'Gateway (:8080)');
      setStatusIndicator('statusWorker', workerOk, workerOk ? 'Worker & DB Online' : 'Worker Offline');
      setStatusIndicator('statusTx', txOk, txOk ? 'Transaksi & Stok Online' : 'Transaksi Offline');

      if (!workerOk && !txOk) {
        errBox.textContent = 'Gagal memuat data dashboard. Pastikan Gateway (:8080), Auth (:8000), Worker (:8004), dan Transaction Service aktif.';
        errBox.classList.remove('hidden');
        document.getElementById('lastUpdatedLabel').textContent = 'Gagal terhubung';
        return;
      }

      document.getElementById('kpiSku').textContent =
        totalSkuLive !== null ? totalSkuLive : (dashData?.kpis?.total_sku ?? '-');
      document.getElementById('kpiLowStock').textContent =
        lowStockLive !== null ? lowStockLive : (dashData?.kpis?.low_stock_count ?? 0);
      document.getElementById('kpiInbound').textContent = dashData?.kpis?.inbound_month_qty ?? 0;
      document.getElementById('kpiOutbound').textContent = dashData?.kpis?.outbound_month_qty ?? 0;

      renderChart(dashData?.chart || []);
      renderActivities(dashData?.activities || []);

      const alertsToShow = (stockAlerts && stockAlerts.length > 0)
        ? stockAlerts
        : (txOk ? [] : (dashData?.alerts || []));
      const alertCountFinal = lowStockLive !== null ? lowStockLive : alertsToShow.length;
      renderAlerts(alertsToShow, alertCountFinal);

      if (!workerOk) {
        errBox.textContent = 'Sebagian data grafik/aktivitas belum dapat dimuat karena Worker Service (:8004) sedang tidak aktif.';
        errBox.classList.remove('hidden');
      }

      const nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      document.getElementById('lastUpdatedLabel').textContent = `Diperbarui pukul ${nowStr}`;
    } catch (err) {
      errBox.textContent = `Terjadi kesalahan saat memuat dashboard: ${err.message}`;
      errBox.classList.remove('hidden');
    }
  }

  document.getElementById('btnOpenAlert').addEventListener('click', () => {
    document.getElementById('alertModal').classList.remove('hidden');
  });
  document.getElementById('alertModalClose').addEventListener('click', () => {
    document.getElementById('alertModal').classList.add('hidden');
  });
  document.getElementById('alertModal').addEventListener('click', (e) => {
    if (e.target.id === 'alertModal') document.getElementById('alertModal').classList.add('hidden');
  });
  document.getElementById('btnRefresh').addEventListener('click', () => {
    loadDashboard();
    window.ESLayout.showToast('Dashboard Petugas diperbarui.');
  });

  const menuToggle = document.getElementById('menuToggle');
  if (menuToggle) {
    menuToggle.addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('hidden');
      document.getElementById('sidebarBackdrop').classList.toggle('hidden');
    });
  }
  const sidebarBackdrop = document.getElementById('sidebarBackdrop');
  if (sidebarBackdrop) {
    sidebarBackdrop.addEventListener('click', () => {
      document.getElementById('sidebar').classList.add('hidden');
      document.getElementById('sidebarBackdrop').classList.add('hidden');
    });
  }

  loadDashboard();
})();

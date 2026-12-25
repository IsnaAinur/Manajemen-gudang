(function () {
  const session = window.ESAuth.requireRole('ADMIN', '../auth/login.html');
  if (!session) return;

  let currentAlerts = [];

  window.ESLayout.renderSidebar({
    role: 'ADMIN',
    user: session.user,
    activeId: 'dashboard',
    alertCount: 0,
  });

  function renderChart(series) {
    const el = document.getElementById('chartContainer');
    if (!series || series.length === 0) {
      el.innerHTML = '<div class="py-8 text-center text-xs text-[#616D70]">Belum ada data grafik mingguan.</div>';
      return;
    }

    const maxVal = Math.max(40, ...series.flatMap(d => [d.inbound, d.outbound]));
    const top = Math.ceil(maxVal / 20) * 20;
    const w = 540, h = 195, left = 40, bottom = 160, chartH = 130;
    const groupW = (w - left - 16) / series.length;

    let grid = '';
    for (let i = 0; i <= 3; i++) {
      const val = Math.round((top / 3) * i);
      const y = bottom - (val / top) * chartH;
      grid += `<line x1="${left}" y1="${y}" x2="${w - 10}" y2="${y}" stroke="#DDDCD5" stroke-dasharray="3,3" />
               <text x="${left - 6}" y="${y + 4}" text-anchor="end" fill="#616D70" font-size="11">${val}</text>`;
    }

    let bars = '';
    series.forEach((d, idx) => {
      const gx = left + idx * groupW + 24;
      const hIn = (d.inbound / top) * chartH;
      const hOut = (d.outbound / top) * chartH;
      bars += `<rect x="${gx}" y="${bottom - hIn}" width="24" height="${hIn}" rx="2" class="es-bar-in" />
               <text x="${gx + 12}" y="${bottom - hIn - 5}" text-anchor="middle" fill="#1B2426" font-size="11" font-weight="600">${d.inbound}</text>
               <rect x="${gx + 30}" y="${bottom - hOut}" width="24" height="${hOut}" rx="2" class="es-bar-out" />
               <text x="${gx + 42}" y="${bottom - hOut - 5}" text-anchor="middle" fill="#1B2426" font-size="11" font-weight="600">${d.outbound}</text>
               <text x="${gx + 27}" y="${bottom + 18}" text-anchor="middle" fill="#364245" font-size="12" font-weight="500">${d.label}</text>`;
    });

    el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" class="w-full max-w-2xl h-auto">
      ${grid}
      <line x1="${left}" y1="${bottom}" x2="${w - 10}" y2="${bottom}" stroke="#B8B6AD" />
      ${bars}
    </svg>`;
  }

  function renderActivities(list) {
    const el = document.getElementById('activityFeed');
    if (!list || list.length === 0) {
      el.innerHTML = '<div class="py-4 text-center text-xs text-[#616D70]">Belum ada aktivitas gudang.</div>';
      return;
    }

    el.innerHTML = list.slice(0, 4).map(a => {
      const isIn = String(a.event_type).toUpperCase().includes('IN');
      const cls = isIn ? 'es-badge-green' : 'es-badge-amber';
      return `<div class="py-2.5 border-b border-[#DDDCD5] last:border-b-0">
        <div class="flex items-center gap-2">
          <span class="px-1.5 py-0.5 rounded text-[11px] font-semibold ${cls}">${a.event_type}</span>
          <span class="text-xs font-semibold es-tabular text-[#1B2426]">${a.qty_delta}</span>
        </div>
        <div class="text-xs font-medium text-[#1B2426] mt-1 truncate">${a.item_name}</div>
        <div class="text-[11px] text-[#616D70]">${a.counterparty} · ${a.occurred_at}</div>
      </div>`;
    }).join('');
  }

  function renderAlerts(alerts) {
    currentAlerts = alerts || [];
    document.getElementById('alertBtnLabel').textContent = `Alert Stok: ${currentAlerts.length} Item`;
    const box = document.getElementById('alertSummaryBox');
    if (currentAlerts.length > 0) {
      box.innerHTML = `<strong>[ALERT]</strong> ${currentAlerts.length} SKU berada di bawah batas stok minimum.`;
      box.classList.remove('hidden');
    } else {
      box.classList.add('hidden');
    }

    window.ESLayout.renderSidebar({
      role: 'ADMIN',
      user: session.user,
      activeId: 'dashboard',
      alertCount: currentAlerts.length,
    });

    const tbody = document.getElementById('alertTableBody');
    tbody.innerHTML = currentAlerts.map(a => `
      <tr class="border-t border-[#DDDCD5]">
        <td class="py-2 pr-3 font-mono text-xs font-semibold">${a.sku}</td>
        <td class="py-2 pr-3 text-xs font-medium">${a.name}</td>
        <td class="py-2 pr-3 text-xs font-bold text-[#9E2A2B] es-tabular">${a.current_stock}</td>
        <td class="py-2 pr-3 text-xs text-[#616D70] es-tabular">${a.min_stock}</td>
        <td class="py-2 text-xs">
          <span class="px-2 py-0.5 rounded font-semibold ${a.severity === 'ORDER ULANG' ? 'es-badge-amber' : 'es-badge-red'}">${a.severity}</span>
        </td>
      </tr>
    `).join('');
  }

  async function loadDashboard() {
    const errBox = document.getElementById('dashError');
    errBox.classList.add('hidden');

    try {
      const res = await window.ESApi.request('/admin/dashboard/summary');
      const data = res.data;

      document.getElementById('servedByBadge').textContent = `Node: ${res.servedBy}`;
      document.getElementById('cidBadge').textContent = `CID: ${res.correlationId}`;

      document.getElementById('kpiSku').textContent = data.kpis?.total_sku ?? 0;
      document.getElementById('kpiCategories').textContent = data.kpis?.total_categories ?? 0;
      document.getElementById('kpiInbound').textContent = data.kpis?.inbound_month_qty ?? 0;
      document.getElementById('kpiOutbound').textContent = data.kpis?.outbound_month_qty ?? 0;

      renderChart(data.chart);
      renderActivities(data.activities);
      renderAlerts(data.alerts);
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      errBox.textContent = `Gagal memuat data dashboard: ${err.message} (Pastikan Gateway :8080, Auth :8000, Worker :8004, dan MySQL aktif.)`;
      errBox.classList.remove('hidden');
    }
  }

  // Modal & Responsive Sidebar bindings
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
    window.ESLayout.showToast('Dashboard diperbarui dari worker-service.');
  });
  document.getElementById('menuToggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('hidden');
    document.getElementById('sidebarBackdrop').classList.toggle('hidden');
  });
  document.getElementById('sidebarBackdrop').addEventListener('click', () => {
    document.getElementById('sidebar').classList.add('hidden');
    document.getElementById('sidebarBackdrop').classList.add('hidden');
  });

  loadDashboard();
})();

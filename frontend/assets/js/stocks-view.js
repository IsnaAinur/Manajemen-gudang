window.ESStocksView = (function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  function init(config) {
    const { role } = config;
    const session = window.ESAuth.requireRole(role, '../auth/login.html');
    if (!session) return;

    let currentFilter = 'all'; // all | low | safe
    let searchTimer = null;
    let cachedLowItems = [];

    window.ESLayout.renderSidebar({
      role,
      user: session.user,
      activeId: 'stocks',
      alertCount: 0,
    });

    function updateTraceBadges(res) {
      if (!res) return;
      const nodeEl = document.getElementById('servedByBadge');
      if (nodeEl) nodeEl.textContent = `Node: ${res.servedBy}`;
      const cidEl = document.getElementById('cidBadge');
      if (cidEl) cidEl.textContent = `CID: ${res.correlationId}`;
    }

    function showError(msg) {
      const el = document.getElementById('stocksError');
      if (!el) return;
      if (!msg) {
        el.classList.add('hidden');
        el.textContent = '';
        return;
      }
      el.textContent = msg;
      el.classList.remove('hidden');
    }

    function statusBadgeClass(status) {
      if (status === 'AMAN') return 'es-badge-green';
      if (status === 'ORDER ULANG') return 'es-badge-amber';
      return 'es-badge-red';
    }

    function barColorClass(item) {
      if (item.stock === 0) return 'bg-[#A32A29]';
      if (item.is_low_stock) return 'bg-[#C59B43]';
      return 'bg-[#1B6B56]';
    }

    function updateFilterButtons() {
      const map = {
        all: 'btnFilterAll',
        low: 'btnFilterLow',
        safe: 'btnFilterSafe',
      };
      Object.entries(map).forEach(([key, id]) => {
        const btn = document.getElementById(id);
        if (!btn) return;
        const active = currentFilter === key;
        if (key === 'low') {
          btn.className = active
            ? 'px-3 py-1.5 rounded text-xs font-semibold es-btn-ochre'
            : 'px-3 py-1.5 rounded text-xs font-semibold es-badge-amber';
        } else {
          btn.className = active
            ? 'px-3 py-1.5 rounded text-xs font-semibold es-btn-primary'
            : 'px-3 py-1.5 rounded text-xs font-medium es-btn-outline';
        }
      });
    }

    function renderSummary(summary) {
      if (!summary) return;
      document.getElementById('kpiTotalSku').textContent = summary.total_sku ?? 0;
      document.getElementById('kpiSafeCount').textContent = summary.safe_count ?? 0;
      document.getElementById('kpiLowCount').textContent = summary.low_count ?? 0;
      document.getElementById('kpiOutCount').textContent = summary.out_of_stock_count ?? 0;

      const lowCount = summary.low_count ?? 0;
      const alertBtn = document.getElementById('alertBtnLabel');
      if (alertBtn) alertBtn.textContent = `Alert Stok: ${lowCount} Item`;
      const lowFilterCount = document.getElementById('lowFilterCount');
      if (lowFilterCount) lowFilterCount.textContent = lowCount;

      window.ESLayout.renderSidebar({
        role,
        user: session.user,
        activeId: 'stocks',
        alertCount: lowCount,
      });
    }

    function renderTable(list) {
      const tbody = document.getElementById('stocksTableBody');
      const showRecommendation = role === 'ADMIN';
      const colSpan = showRecommendation ? 7 : 6;
      if (!list.length) {
        tbody.innerHTML = `<tr><td colspan="${colSpan}" class="px-4 py-8 text-center text-xs text-[#5E716A]">Tidak ada data stok barang yang sesuai filter.</td></tr>`;
        return;
      }

      tbody.innerHTML = list.map((item) => {
        const ratio = item.min_stock > 0
          ? Math.min(100, Math.round((item.stock / (item.min_stock * 2)) * 100))
          : (item.stock > 0 ? 100 : 0);
        const qtyColor = item.is_low_stock ? 'text-[#A32A29]' : 'text-[#1B6B56]';
        const recCell = showRecommendation
          ? `<td class="px-3 py-2.5 text-xs ${item.is_low_stock ? 'font-semibold text-[#13201C]' : 'text-[#5E716A]'}">${esc(item.recommendation)}</td>`
          : '';

        return `<tr class="border-t border-[#DCE3DE] hover:bg-black/[0.015]">
          <td class="px-3 py-2.5 text-xs font-mono font-semibold text-[#145344]">${esc(item.sku)}</td>
          <td class="px-3 py-2.5 text-xs">
            <div class="font-semibold text-[#13201C]">${esc(item.name)}</div>
            <div class="text-[11px] text-[#5E716A]">${esc(item.spec_note || '-')}</div>
          </td>
          <td class="px-3 py-2.5 text-xs">${esc(item.category_name)}</td>
          <td class="px-3 py-2.5 text-xs">
            <div class="font-bold es-tabular ${qtyColor}">${item.stock} ${esc(item.unit)}</div>
            <div class="w-24 h-1.5 rounded bg-[#E1E8E3] mt-1 overflow-hidden">
              <div class="h-full ${barColorClass(item)}" style="width:${ratio}%"></div>
            </div>
          </td>
          <td class="px-3 py-2.5 text-xs es-tabular">${item.min_stock} ${esc(item.unit)}</td>
          <td class="px-3 py-2.5 text-xs">
            <span class="px-2 py-0.5 rounded font-semibold ${statusBadgeClass(item.status)}">${esc(item.status)}</span>
          </td>
          ${recCell}
        </tr>`;
      }).join('');
    }

    function renderAlertModal() {
      const tbody = document.getElementById('alertTableBody');
      if (!tbody) return;
      if (!cachedLowItems.length) {
        tbody.innerHTML = '<tr><td colspan="5" class="py-6 text-center text-xs text-[#5E716A]">Seluruh stok barang berada dalam batas aman.</td></tr>';
        return;
      }

      tbody.innerHTML = cachedLowItems.map((item) => `
        <tr class="border-t border-[#DCE3DE]">
          <td class="py-2 pr-3 font-mono text-xs font-semibold">${esc(item.sku)}</td>
          <td class="py-2 pr-3 text-xs font-medium">${esc(item.name)}</td>
          <td class="py-2 pr-3 text-xs font-bold text-[#A32A29] es-tabular">${item.stock} ${esc(item.unit)}</td>
          <td class="py-2 pr-3 text-xs text-[#5E716A] es-tabular">${item.min_stock} ${esc(item.unit)}</td>
          <td class="py-2 text-xs">
            <span class="px-2 py-0.5 rounded font-semibold ${statusBadgeClass(item.status)}">${esc(item.status)}</span>
          </td>
        </tr>
      `).join('');
    }

    async function loadCategories() {
      try {
        const res = await window.ESApi.request('/categories');
        const list = res.data?.data || [];
        const select = document.getElementById('categoryFilter');
        if (select) {
          select.innerHTML = '<option value="ALL">Semua Kategori</option>' +
            list.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
        }
      } catch {
        // Kategori filter tetap opsional jika request gagal.
      }
    }

    async function loadStocks() {
      showError('');
      updateFilterButtons();

      const search = (document.getElementById('searchInput')?.value || '').trim();
      const categoryId = document.getElementById('categoryFilter')?.value || 'ALL';
      const params = new URLSearchParams({ filter: currentFilter });
      if (search) params.set('search', search);
      if (categoryId && categoryId !== 'ALL') params.set('category_id', categoryId);

      try {
        const res = await window.ESApi.request(`/stocks?${params.toString()}`);
        const list = res.data?.data || [];
        updateTraceBadges(res);
        renderSummary(res.data?.summary);
        renderTable(list);

        if (currentFilter === 'low') {
          cachedLowItems = list;
          renderAlertModal();
        }
      } catch (err) {
        if (err.status === 401) {
          window.ESAuth.clearSession();
          window.location.replace('../auth/login.html');
          return;
        }
        const colSpan = role === 'ADMIN' ? 7 : 6;
        showError(`Gagal memuat stok barang: ${err.message} (Pastikan Gateway :8080, Auth :8000, & TX Node :8001–8003 aktif.)`);
        document.getElementById('stocksTableBody').innerHTML =
          `<tr><td colspan="${colSpan}" class="px-4 py-8 text-center text-xs text-[#A32A29]">Tidak dapat terhubung ke layanan transaksi.</td></tr>`;
      }
    }

    async function openAlertModal() {
      try {
        const res = await window.ESApi.request('/stocks?filter=low');
        cachedLowItems = res.data?.data || [];
        updateTraceBadges(res);
      } catch {
        cachedLowItems = [];
      }
      renderAlertModal();
      document.getElementById('alertModal')?.classList.remove('hidden');
    }

    function closeAlertModal() {
      document.getElementById('alertModal')?.classList.add('hidden');
    }

    // Bindings
    document.getElementById('btnFilterAll')?.addEventListener('click', () => {
      currentFilter = 'all';
      loadStocks();
    });
    document.getElementById('btnFilterLow')?.addEventListener('click', () => {
      currentFilter = 'low';
      loadStocks();
    });
    document.getElementById('btnFilterSafe')?.addEventListener('click', () => {
      currentFilter = 'safe';
      loadStocks();
    });
    document.getElementById('searchInput')?.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(loadStocks, 280);
    });
    document.getElementById('categoryFilter')?.addEventListener('change', loadStocks);
    document.getElementById('btnRefresh')?.addEventListener('click', () => {
      loadStocks();
      window.ESLayout.showToast('Posisi stok barang dimuat ulang.');
    });

    document.getElementById('btnOpenAlert')?.addEventListener('click', openAlertModal);
    document.getElementById('alertModalClose')?.addEventListener('click', closeAlertModal);
    document.getElementById('alertModalDismiss')?.addEventListener('click', closeAlertModal);
    document.getElementById('alertApplyLow')?.addEventListener('click', () => {
      closeAlertModal();
      currentFilter = 'low';
      loadStocks();
    });
    document.getElementById('alertModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'alertModal') closeAlertModal();
    });

    document.getElementById('menuToggle')?.addEventListener('click', () => {
      document.getElementById('sidebar')?.classList.toggle('hidden');
      document.getElementById('sidebarBackdrop')?.classList.toggle('hidden');
    });
    document.getElementById('sidebarBackdrop')?.addEventListener('click', () => {
      document.getElementById('sidebar')?.classList.add('hidden');
      document.getElementById('sidebarBackdrop')?.classList.add('hidden');
    });

    loadCategories().then(loadStocks);
  }

  return { init };
})();

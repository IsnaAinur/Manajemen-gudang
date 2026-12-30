(function () {
  const session = window.ESAuth.requireRole('PETUGAS', '../auth/login.html');
  if (!session) return;

  let currentPage = 1;
  let searchTimer = null;

  const rp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  window.ESLayout.renderSidebar({
    role: 'PETUGAS',
    user: session.user,
    activeId: 'items',
    alertCount: 0,
  });

  function updateTraceBadges(res) {
    if (!res) return;
    document.getElementById('servedByBadge').textContent = `Node: ${res.servedBy}`;
    document.getElementById('cidBadge').textContent = `CID: ${res.correlationId}`;
  }

  function showError(msg) {
    const el = document.getElementById('itemsError');
    if (!msg) {
      el.classList.add('hidden');
      el.textContent = '';
      return;
    }
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  async function loadAlertsCount() {
    try {
      const res = await window.ESApi.request('/stocks?filter=low');
      const count = res.data?.summary?.low_count ?? 0;
      window.ESLayout.renderSidebar({
        role: 'PETUGAS',
        user: session.user,
        activeId: 'items',
        alertCount: count,
      });
    } catch {
      // Abaikan jika gagal memuat badge alert.
    }
  }

  async function loadCategories() {
    try {
      const res = await window.ESApi.request('/categories');
      const categories = res.data?.data || [];
      updateTraceBadges(res);
      const filterEl = document.getElementById('categoryFilter');
      filterEl.innerHTML = '<option value="ALL">Semua Kategori</option>' +
        categories.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    } catch (err) {
      showError(`Gagal memuat daftar kategori: ${err.message}`);
    }
  }

  async function loadItems(page = 1) {
    currentPage = page;
    showError('');

    const search = document.getElementById('searchInput').value.trim();
    const categoryId = document.getElementById('categoryFilter').value;
    const params = new URLSearchParams({
      page: String(page),
      per_page: '10',
    });
    if (search) params.set('search', search);
    if (categoryId && categoryId !== 'ALL') params.set('category_id', categoryId);

    const tbody = document.getElementById('itemsTableBody');
    tbody.innerHTML = '<tr><td colspan="9" class="px-4 py-8 text-center text-xs text-[#5E716A]">Memuat katalog barang...</td></tr>';

    try {
      const res = await window.ESApi.request(`/items?${params.toString()}`);
      const list = res.data?.data || [];
      updateTraceBadges(res);
      renderTable(list, res.data?.pagination);
      renderPagination(res.data?.pagination);
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      showError(`Gagal memuat data barang: ${err.message}`);
      tbody.innerHTML = '<tr><td colspan="9" class="px-4 py-8 text-center text-xs text-[#911B1B]">Tidak dapat terhubung ke layanan transaksi.</td></tr>';
    }
  }

  function renderTable(list, pagination) {
    const tbody = document.getElementById('itemsTableBody');
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="px-4 py-8 text-center text-xs text-[#5E716A]">Belum ada data barang yang sesuai pencarian atau filter.</td></tr>';
      return;
    }

    const offset = ((pagination?.current_page || 1) - 1) * (pagination?.per_page || 10);
    tbody.innerHTML = list.map((item, idx) => {
      const stockCls = Number(item.stock) === 0
        ? 'es-badge-red'
        : (item.is_low_stock ? 'es-badge-amber' : 'es-badge-green');

      return `<tr class="border-t border-[#DCE3DE] hover:bg-black/[0.015]">
        <td class="px-3 py-2.5 text-xs es-tabular">${offset + idx + 1}</td>
        <td class="px-3 py-2.5 text-xs font-mono font-semibold text-[#145344] whitespace-nowrap">${esc(item.sku)}</td>
        <td class="px-3 py-2.5 text-xs">
          <div class="font-semibold text-[#13201C]">${esc(item.name)}</div>
          <div class="text-[11px] text-[#5E716A]">${esc(item.spec_note || '-')}</div>
        </td>
        <td class="px-3 py-2.5 text-xs">${esc(item.category_name)}</td>
        <td class="px-3 py-2.5 text-xs">${esc(item.unit)}</td>
        <td class="px-3 py-2.5 text-xs text-right es-tabular">${rp(item.purchase_price)}</td>
        <td class="px-3 py-2.5 text-xs text-right font-semibold es-tabular">${rp(item.selling_price)}</td>
        <td class="px-3 py-2.5 text-xs text-center">
          <span class="px-2 py-0.5 rounded font-semibold es-tabular ${stockCls}">${item.stock}</span>
        </td>
        <td class="px-3 py-2.5 text-xs text-right whitespace-nowrap">
          <button type="button" data-detail="${item.id}" class="px-2.5 py-1 rounded es-btn-outline">Detail</button>
        </td>
      </tr>`;
    }).join('');

    tbody.querySelectorAll('[data-detail]').forEach((btn) => {
      btn.addEventListener('click', () => openDetailModal(Number(btn.dataset.detail)));
    });
  }

  function renderPagination(p) {
    const info = document.getElementById('paginationInfo');
    const ctrls = document.getElementById('paginationControls');
    if (!p || p.total === 0) {
      info.textContent = 'Menampilkan 0 data barang';
      ctrls.innerHTML = '';
      return;
    }

    info.textContent = `Menampilkan ${p.from}–${p.to} dari ${p.total} data barang`;
    const buttons = [];
    buttons.push(`<button type="button" ${p.current_page <= 1 ? 'disabled' : ''} data-page="${p.current_page - 1}" class="px-2.5 py-1 rounded es-btn-outline disabled:opacity-40">Prev</button>`);
    for (let i = 1; i <= p.last_page; i++) {
      const cls = i === p.current_page ? 'es-btn-primary font-semibold' : 'es-btn-outline';
      buttons.push(`<button type="button" data-page="${i}" class="px-2.5 py-1 rounded ${cls}">${i}</button>`);
    }
    buttons.push(`<button type="button" ${p.current_page >= p.last_page ? 'disabled' : ''} data-page="${p.current_page + 1}" class="px-2.5 py-1 rounded es-btn-outline disabled:opacity-40">Next</button>`);
    ctrls.innerHTML = buttons.join('');

    ctrls.querySelectorAll('[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!btn.disabled) loadItems(Number(btn.dataset.page));
      });
    });
  }

  async function openDetailModal(id) {
    const content = document.getElementById('detailContent');
    content.innerHTML = '<div class="py-6 text-center text-[#5E716A]">Memuat detail barang...</div>';
    document.getElementById('detailModal').classList.remove('hidden');

    try {
      const res = await window.ESApi.request(`/items/${id}`);
      const item = res.data?.data;
      updateTraceBadges(res);
      const isEmpty = Number(item.stock) === 0;
      const statusLabel = isEmpty ? 'HABIS' : (item.is_low_stock ? 'MENIPIS' : 'AMAN');
      const statusCls = isEmpty ? 'es-badge-red' : (item.is_low_stock ? 'es-badge-amber' : 'es-badge-green');

      content.innerHTML = `
        <div class="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[#DCE3DE]">
          <div>
            <div class="text-[11px] font-mono font-semibold text-[#145344]">${esc(item.sku)}</div>
            <div class="text-sm font-bold text-[#13201C] mt-0.5">${esc(item.name)}</div>
          </div>
          <span class="px-2.5 py-0.5 rounded text-[11px] font-semibold ${statusCls}">${statusLabel}</span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div class="text-[11px] text-[#5E716A]">Kategori</div>
            <div class="font-semibold text-[#13201C]">${esc(item.category_name)}</div>
          </div>
          <div>
            <div class="text-[11px] text-[#5E716A]">Satuan</div>
            <div class="font-semibold text-[#13201C]">${esc(item.unit)}</div>
          </div>
          <div>
            <div class="text-[11px] text-[#5E716A]">Stok Fisik Saat Ini</div>
            <div class="font-bold text-[#13201C] es-tabular">${item.stock} ${esc(item.unit)}</div>
          </div>
          <div>
            <div class="text-[11px] text-[#5E716A]">Batas Stok Minimum</div>
            <div class="font-semibold text-[#13201C] es-tabular">${item.min_stock} ${esc(item.unit)}</div>
          </div>
        </div>

        <div class="rounded border border-[#DCE3DE] bg-[#F6F8F6] p-3 grid grid-cols-2 gap-3">
          <div>
            <div class="text-[11px] text-[#5E716A]">Harga Beli</div>
            <div class="font-bold es-tabular text-[#13201C]">${rp(item.purchase_price)}</div>
          </div>
          <div>
            <div class="text-[11px] text-[#5E716A]">Harga Jual</div>
            <div class="font-bold es-tabular text-[#145344]">${rp(item.selling_price)}</div>
          </div>
        </div>

        <div>
          <div class="text-[11px] text-[#5E716A]">Spesifikasi / Catatan</div>
          <div class="font-medium text-[#13201C] mt-0.5">${esc(item.spec_note || 'Belum ada catatan spesifikasi.')}</div>
        </div>
      `;
    } catch (err) {
      content.innerHTML = `<div class="px-3 py-2 rounded es-badge-red">${esc(err.message)}</div>`;
    }
  }

  document.getElementById('detailModalClose').addEventListener('click', () => {
    document.getElementById('detailModal').classList.add('hidden');
  });
  document.getElementById('detailModal').addEventListener('click', (e) => {
    if (e.target.id === 'detailModal') document.getElementById('detailModal').classList.add('hidden');
  });

  document.getElementById('searchInput').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadItems(1), 280);
  });
  document.getElementById('categoryFilter').addEventListener('change', () => loadItems(1));
  document.getElementById('btnRefresh').addEventListener('click', () => {
    loadItems(currentPage);
    window.ESLayout.showToast('Katalog barang dimuat ulang.');
  });

  document.getElementById('menuToggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('hidden');
    document.getElementById('sidebarBackdrop').classList.toggle('hidden');
  });
  document.getElementById('sidebarBackdrop').addEventListener('click', () => {
    document.getElementById('sidebar').classList.add('hidden');
    document.getElementById('sidebarBackdrop').classList.add('hidden');
  });

  loadCategories().then(() => loadItems(1));
  loadAlertsCount();
})();

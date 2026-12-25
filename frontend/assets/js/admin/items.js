(function () {
  const session = window.ESAuth.requireRole('ADMIN', '../auth/login.html');
  if (!session) return;

  let categories = [];
  let items = [];
  let currentPage = 1;
  let searchTimer = null;
  let deleteTarget = null;

  const rp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  window.ESLayout.renderSidebar({
    role: 'ADMIN',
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
      return;
    }
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  async function loadAlertsCount() {
    try {
      const res = await window.ESApi.request('/alerts/active');
      const count = res.data?.count ?? 0;
      document.getElementById('alertBtnLabel').textContent = `Alert Stok: ${count} Item`;
      window.ESLayout.renderSidebar({
        role: 'ADMIN',
        user: session.user,
        activeId: 'items',
        alertCount: count,
      });
    } catch {
      // Abaikan jika worker-service sedang tidak aktif.
    }
  }

  async function loadCategories() {
    try {
      const res = await window.ESApi.request('/categories');
      categories = res.data?.data || [];
      updateTraceBadges(res);

      const filterEl = document.getElementById('categoryFilter');
      filterEl.innerHTML = '<option value="ALL">Semua Kategori</option>' +
        categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');

      const formCatEl = document.getElementById('fCategory');
      formCatEl.innerHTML = categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    } catch (err) {
      showError(`Gagal memuat kategori: ${err.message}`);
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

    try {
      const res = await window.ESApi.request(`/items?${params.toString()}`);
      items = res.data?.data || [];
      updateTraceBadges(res);
      renderTable(items, res.data?.pagination);
      renderPagination(res.data?.pagination);
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      showError(`Gagal memuat data barang: ${err.message} (Pastikan Gateway :8080, Auth :8000, & TX Node :8001–8003 aktif.)`);
      document.getElementById('itemsTableBody').innerHTML =
        '<tr><td colspan="10" class="px-4 py-8 text-center text-xs text-[#9E2A2B]">Tidak dapat terhubung ke layanan transaksi.</td></tr>';
    }
  }

  function renderTable(list, pagination) {
    const tbody = document.getElementById('itemsTableBody');
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="10" class="px-4 py-8 text-center text-xs text-[#616D70]">Belum ada data barang yang sesuai filter.</td></tr>';
      return;
    }

    const offset = ((pagination?.current_page || 1) - 1) * (pagination?.per_page || 10);
    tbody.innerHTML = list.map((item, idx) => {
      const lowCls = item.is_low_stock ? 'es-badge-red' : 'es-badge-green';
      return `<tr class="border-t border-[#DDDCD5] hover:bg-black/[0.015]">
        <td class="px-3 py-2.5 text-xs es-tabular">${offset + idx + 1}</td>
        <td class="px-3 py-2.5 text-xs font-mono font-semibold text-[#1E3A3F]">${esc(item.sku)}</td>
        <td class="px-3 py-2.5 text-xs">
          <div class="font-semibold text-[#1B2426]">${esc(item.name)}</div>
          <div class="text-[11px] text-[#616D70]">${esc(item.spec_note || '-')}</div>
        </td>
        <td class="px-3 py-2.5 text-xs">${esc(item.category_name)}</td>
        <td class="px-3 py-2.5 text-xs">${esc(item.unit)}</td>
        <td class="px-3 py-2.5 text-xs text-center">
          <span class="px-2 py-0.5 rounded font-semibold es-tabular ${lowCls}">${item.stock}</span>
        </td>
        <td class="px-3 py-2.5 text-xs text-right es-tabular">${rp(item.purchase_price)}</td>
        <td class="px-3 py-2.5 text-xs text-right font-semibold es-tabular">${rp(item.selling_price)}</td>
        <td class="px-3 py-2.5 text-xs text-center es-tabular">${item.min_stock}</td>
        <td class="px-3 py-2.5 text-xs text-right whitespace-nowrap space-x-1">
          <button type="button" data-edit="${item.id}" class="px-2 py-1 rounded es-btn-outline">Edit</button>
          <button type="button" data-del="${item.id}" class="px-2 py-1 rounded es-badge-red">Hapus</button>
        </td>
      </tr>`;
    }).join('');

    tbody.querySelectorAll('[data-edit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const found = items.find(x => x.id === Number(btn.dataset.edit));
        if (found) openFormModal(found);
      });
    });

    tbody.querySelectorAll('[data-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const found = items.find(x => x.id === Number(btn.dataset.del));
        if (found) openDeleteModal(found);
      });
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

    ctrls.querySelectorAll('[data-page]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        loadItems(Number(btn.dataset.page));
      });
    });
  }

  function openFormModal(item = null) {
    document.getElementById('formError').classList.add('hidden');
    document.getElementById('itemModalTitle').textContent = item
      ? `Edit Barang — ${item.sku}`
      : 'Tambah Master Barang Baru';

    document.getElementById('fId').value = item ? String(item.id) : '';
    document.getElementById('fSku').value = item ? item.sku : '';
    document.getElementById('fName').value = item ? item.name : '';
    document.getElementById('fCategory').value = item ? String(item.category_id) : (categories[0]?.id || '');
    document.getElementById('fUnit').value = item ? item.unit : 'Unit';
    document.getElementById('fPurchasePrice').value = item ? item.purchase_price : 0;
    document.getElementById('fSellingPrice').value = item ? item.selling_price : 0;
    document.getElementById('fStock').value = item ? item.stock : 0;
    document.getElementById('fMinStock').value = item ? item.min_stock : 5;
    document.getElementById('fSpec').value = item ? (item.spec_note || '') : '';

    document.getElementById('itemModal').classList.remove('hidden');
  }

  function closeFormModal() {
    document.getElementById('itemModal').classList.add('hidden');
  }

  function openDeleteModal(item) {
    deleteTarget = item;
    document.getElementById('deleteItemLabel').textContent = `${item.sku} — ${item.name}`;
    document.getElementById('deleteModal').classList.remove('hidden');
  }

  function closeDeleteModal() {
    deleteTarget = null;
    document.getElementById('deleteModal').classList.add('hidden');
  }

  document.getElementById('itemForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const formErr = document.getElementById('formError');
    const saveBtn = document.getElementById('btnSaveItem');
    formErr.classList.add('hidden');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Menyimpan...';

    const id = document.getElementById('fId').value;
    const payload = {
      sku: document.getElementById('fSku').value.trim(),
      name: document.getElementById('fName').value.trim(),
      category_id: Number(document.getElementById('fCategory').value),
      unit: document.getElementById('fUnit').value,
      purchase_price: Number(document.getElementById('fPurchasePrice').value) || 0,
      selling_price: Number(document.getElementById('fSellingPrice').value) || 0,
      stock: Number(document.getElementById('fStock').value) || 0,
      min_stock: Number(document.getElementById('fMinStock').value) || 0,
      spec_note: document.getElementById('fSpec').value.trim() || null,
    };

    try {
      const res = id
        ? await window.ESApi.request(`/items/${id}`, { method: 'PUT', body: payload })
        : await window.ESApi.request('/items', { method: 'POST', body: payload });

      updateTraceBadges(res);
      closeFormModal();
      window.ESLayout.showToast(res.data?.message || 'Data barang berhasil disimpan.');
      await loadItems(id ? currentPage : 1);
    } catch (err) {
      const firstFieldErr = err.data?.errors
        ? Object.values(err.data.errors).flat()[0]
        : null;
      formErr.textContent = firstFieldErr || err.message || 'Gagal menyimpan data barang.';
      formErr.classList.remove('hidden');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Simpan Master Barang';
    }
  });

  document.getElementById('deleteConfirm').addEventListener('click', async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    closeDeleteModal();
    try {
      const res = await window.ESApi.request(`/items/${target.id}`, { method: 'DELETE' });
      updateTraceBadges(res);
      window.ESLayout.showToast(res.data?.message || `Barang ${target.sku} dihapus.`);
      await loadItems(currentPage);
    } catch (err) {
      showError(err.message || 'Gagal menghapus data barang.');
    }
  });

  // Event bindings
  document.getElementById('btnAddItem').addEventListener('click', () => openFormModal(null));
  document.getElementById('itemModalClose').addEventListener('click', closeFormModal);
  document.getElementById('itemModalCancel').addEventListener('click', closeFormModal);
  document.getElementById('deleteModalClose').addEventListener('click', closeDeleteModal);
  document.getElementById('deleteCancel').addEventListener('click', closeDeleteModal);
  document.getElementById('itemModal').addEventListener('click', (e) => {
    if (e.target.id === 'itemModal') closeFormModal();
  });
  document.getElementById('deleteModal').addEventListener('click', (e) => {
    if (e.target.id === 'deleteModal') closeDeleteModal();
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

  // Init
  loadCategories().then(() => loadItems(1));
  loadAlertsCount();
})();

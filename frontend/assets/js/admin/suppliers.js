(function () {
  const session = window.ESAuth.requireRole('ADMIN', '../auth/login.html');
  if (!session) return;

  let suppliers = [];
  let searchTimer = null;
  let deleteTarget = null;
  let currentAlertCount = 0;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  const ICON_PHONE = '<svg class="w-3.5 h-3.5 shrink-0 text-[#616D70]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
  const ICON_EMAIL = '<svg class="w-3.5 h-3.5 shrink-0 text-[#616D70]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>';
  const ICON_MAP = '<svg class="w-3.5 h-3.5 shrink-0 text-[#616D70] mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>';

  window.ESLayout.renderSidebar({
    role: 'ADMIN',
    user: session.user,
    activeId: 'suppliers',
    alertCount: currentAlertCount,
  });

  function updateTraceBadges(res) {
    if (!res) return;
    document.getElementById('servedByBadge').textContent = `Node: ${res.servedBy}`;
    document.getElementById('cidBadge').textContent = `CID: ${res.correlationId}`;
  }

  function showError(msg) {
    const el = document.getElementById('suppliersError');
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
      const res = await window.ESApi.request('/alerts/active');
      currentAlertCount = res.data?.count ?? 0;
      document.getElementById('alertBtnLabel').textContent = `Alert Stok: ${currentAlertCount} Item`;
      window.ESLayout.renderSidebar({
        role: 'ADMIN',
        user: session.user,
        activeId: 'suppliers',
        alertCount: currentAlertCount,
      });
    } catch {
      // Abaikan jika worker-service sedang tidak aktif.
    }
  }

  async function loadSuppliers() {
    showError('');
    const grid = document.getElementById('suppliersGrid');
    const countLabel = document.getElementById('supplierCountLabel');
    const search = document.getElementById('searchInput').value.trim();
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';

    grid.innerHTML = '<div class="es-card p-6 col-span-full text-center text-xs text-[#616D70]">Memuat data supplier dari cluster transaction-service...</div>';

    try {
      const res = await window.ESApi.request(`/suppliers${qs}`);
      suppliers = res.data?.data || [];
      updateTraceBadges(res);
      countLabel.textContent = search
        ? `Ditemukan ${suppliers.length} supplier untuk "${search}"`
        : `Total ${suppliers.length} supplier terdaftar`;
      renderSuppliers(suppliers, search);
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      countLabel.textContent = 'Gagal memuat supplier';
      showError(`Gagal memuat data supplier: ${err.message} (Pastikan Gateway :8080, Auth :8000, & TX Node :8001–8003 aktif.)`);
      grid.innerHTML = '<div class="es-card p-6 col-span-full text-center text-xs text-[#9E2A2B]">Tidak dapat terhubung ke layanan transaksi.</div>';
    }
  }

  function renderSuppliers(list, search) {
    const grid = document.getElementById('suppliersGrid');

    if (!list.length) {
      grid.innerHTML = search
        ? `
          <div class="es-card p-10 col-span-full text-center">
            <div class="text-sm font-semibold text-[#1B2426]">Supplier tidak ditemukan</div>
            <p class="text-xs text-[#616D70] mt-1">Tidak ada supplier yang cocok dengan kata kunci <strong>"${esc(search)}"</strong>.</p>
          </div>
        `
        : `
          <div class="es-card p-10 col-span-full text-center">
            <div class="text-sm font-semibold text-[#1B2426]">Belum ada data supplier</div>
            <p class="text-xs text-[#616D70] mt-1">Klik tombol <strong>+ Tambah Supplier Baru</strong> untuk menambahkan vendor penyedia barang elektronik.</p>
          </div>
        `;
      return;
    }

    grid.innerHTML = list.map((sup) => {
      const inboundCount = Number(sup.inbound_count ?? 0);
      const badgeCls = inboundCount > 0 ? 'es-badge-teal' : 'es-badge-slate';
      const badgeText = inboundCount > 0 ? `${inboundCount} Transaksi Masuk` : 'Vendor Aktif';

      return `
        <article class="es-card es-accent-primary p-4 flex flex-col justify-between gap-4 transition hover:border-[#B8B6AD]">
          <div class="space-y-3">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <h2 class="font-bold text-sm text-[#1B2426] leading-snug break-words">${esc(sup.name)}</h2>
                <span class="mt-1 inline-flex items-center px-2 py-0.5 rounded text-[10.5px] font-semibold es-tabular ${badgeCls}">${badgeText}</span>
              </div>
            </div>

            <div class="space-y-2 text-xs text-[#364245]">
              <div class="flex items-center gap-2 min-w-0">
                ${ICON_PHONE}
                <span class="es-tabular truncate">${esc(sup.phone || '-')}</span>
              </div>
              <div class="flex items-center gap-2 min-w-0">
                ${ICON_EMAIL}
                <span class="truncate">${esc(sup.email || '-')}</span>
              </div>
              <div class="flex items-start gap-2 min-w-0">
                ${ICON_MAP}
                <span class="text-[#616D70] leading-relaxed break-words">${esc(sup.address || '-')}</span>
              </div>
            </div>
          </div>

          <div class="pt-3 border-t border-[#DDDCD5] flex items-center justify-between gap-2">
            <span class="text-[11px] text-[#616D70]">${inboundCount > 0 ? 'Terhubung barang masuk' : 'Belum ada transaksi'}</span>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" data-edit="${sup.id}" class="px-2.5 py-1 rounded text-xs font-medium es-btn-outline">Edit</button>
              <button type="button" data-del="${sup.id}" class="px-2.5 py-1 rounded text-xs font-medium es-badge-red">Hapus</button>
            </div>
          </div>
        </article>
      `;
    }).join('');

    grid.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = suppliers.find((x) => x.id === Number(btn.dataset.edit));
        if (found) openFormModal(found);
      });
    });

    grid.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = suppliers.find((x) => x.id === Number(btn.dataset.del));
        if (found) openDeleteModal(found);
      });
    });
  }

  function openFormModal(sup = null) {
    const formErr = document.getElementById('formError');
    formErr.classList.add('hidden');
    formErr.textContent = '';

    document.getElementById('supplierModalTitle').textContent = sup
      ? `Edit Supplier — ${sup.name}`
      : 'Tambah Supplier Baru';

    document.getElementById('fId').value = sup ? String(sup.id) : '';
    document.getElementById('fName').value = sup ? (sup.name || '') : '';
    document.getElementById('fPhone').value = sup ? (sup.phone || '') : '';
    document.getElementById('fEmail').value = sup ? (sup.email || '') : '';
    document.getElementById('fAddress').value = sup ? (sup.address || '') : '';

    document.getElementById('supplierModal').classList.remove('hidden');
    setTimeout(() => document.getElementById('fName').focus(), 20);
  }

  function closeFormModal() {
    document.getElementById('supplierModal').classList.add('hidden');
  }

  function openDeleteModal(sup) {
    deleteTarget = sup;
    const inboundCount = Number(sup.inbound_count ?? 0);
    document.getElementById('deleteSupplierLabel').textContent = sup.name;

    const warnEl = document.getElementById('deleteUsageWarning');
    if (inboundCount > 0) {
      warnEl.textContent = `Perhatian: supplier ini masih memiliki relasi dengan ${inboundCount} transaksi barang masuk sehingga sistem akan menolak penghapusan.`;
      warnEl.classList.remove('hidden');
    } else {
      warnEl.textContent = '';
      warnEl.classList.add('hidden');
    }

    document.getElementById('deleteModal').classList.remove('hidden');
  }

  function closeDeleteModal() {
    deleteTarget = null;
    document.getElementById('deleteModal').classList.add('hidden');
  }

  function validateForm(payload) {
    if (!payload.name) return 'Nama supplier wajib diisi.';
    if (!payload.phone) return 'Nomor telepon wajib diisi.';
    if (!/^[0-9+\-\s()]{7,30}$/.test(payload.phone)) {
      return 'Format nomor telepon tidak valid (gunakan angka, spasi, +, -, atau tanda kurung, minimal 7 karakter).';
    }
    if (!payload.email) return 'Email kontak wajib diisi.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
      return 'Format email kontak tidak valid.';
    }
    if (!payload.address) return 'Alamat lengkap wajib diisi.';
    return '';
  }

  document.getElementById('supplierForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const formErr = document.getElementById('formError');
    const saveBtn = document.getElementById('btnSaveSupplier');
    formErr.classList.add('hidden');
    formErr.textContent = '';

    const id = document.getElementById('fId').value;
    const payload = {
      name: document.getElementById('fName').value.trim(),
      phone: document.getElementById('fPhone').value.trim(),
      email: document.getElementById('fEmail').value.trim(),
      address: document.getElementById('fAddress').value.trim(),
    };

    const validationError = validateForm(payload);
    if (validationError) {
      formErr.textContent = validationError;
      formErr.classList.remove('hidden');
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = 'Menyimpan...';

    try {
      const res = id
        ? await window.ESApi.request(`/suppliers/${id}`, { method: 'PUT', body: payload })
        : await window.ESApi.request('/suppliers', { method: 'POST', body: payload });

      updateTraceBadges(res);
      closeFormModal();
      window.ESLayout.showToast(res.data?.message || 'Data supplier berhasil disimpan.');
      await loadSuppliers();
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      const firstFieldErr = err.data?.errors
        ? Object.values(err.data.errors).flat()[0]
        : null;
      formErr.textContent = firstFieldErr || err.message || 'Gagal menyimpan data supplier.';
      formErr.classList.remove('hidden');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Simpan Supplier';
    }
  });

  document.getElementById('deleteConfirm').addEventListener('click', async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    const confirmBtn = document.getElementById('deleteConfirm');
    confirmBtn.disabled = true;

    try {
      const res = await window.ESApi.request(`/suppliers/${target.id}`, { method: 'DELETE' });
      updateTraceBadges(res);
      closeDeleteModal();
      window.ESLayout.showToast(res.data?.message || `Supplier "${target.name}" berhasil dihapus.`);
      await loadSuppliers();
    } catch (err) {
      closeDeleteModal();
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      showError(err.message || 'Gagal menghapus data supplier.');
    } finally {
      confirmBtn.disabled = false;
    }
  });

  // Event bindings
  document.getElementById('btnAddSupplier').addEventListener('click', () => openFormModal(null));
  document.getElementById('supplierModalClose').addEventListener('click', closeFormModal);
  document.getElementById('supplierModalCancel').addEventListener('click', closeFormModal);
  document.getElementById('deleteModalClose').addEventListener('click', closeDeleteModal);
  document.getElementById('deleteCancel').addEventListener('click', closeDeleteModal);

  document.getElementById('supplierModal').addEventListener('click', (e) => {
    if (e.target.id === 'supplierModal') closeFormModal();
  });
  document.getElementById('deleteModal').addEventListener('click', (e) => {
    if (e.target.id === 'deleteModal') closeDeleteModal();
  });

  document.getElementById('searchInput').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadSuppliers, 280);
  });

  document.getElementById('btnRefresh').addEventListener('click', () => {
    loadSuppliers();
    window.ESLayout.showToast('Daftar supplier dimuat ulang.');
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
  loadSuppliers();
  loadAlertsCount();
})();

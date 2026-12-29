(function () {
  const session = window.ESAuth.requireRole('ADMIN', '../auth/login.html');
  if (!session) return;

  let categories = [];
  let deleteTarget = null;
  let currentAlertCount = 0;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  window.ESLayout.renderSidebar({
    role: 'ADMIN',
    user: session.user,
    activeId: 'categories',
    alertCount: currentAlertCount,
  });

  function updateTraceBadges(res) {
    if (!res) return;
    document.getElementById('servedByBadge').textContent = `Node: ${res.servedBy}`;
    document.getElementById('cidBadge').textContent = `CID: ${res.correlationId}`;
  }

  function showError(msg) {
    const el = document.getElementById('categoriesError');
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
        activeId: 'categories',
        alertCount: currentAlertCount,
      });
    } catch {
      // Abaikan jika worker-service sedang tidak aktif.
    }
  }

  async function loadCategories() {
    showError('');
    const grid = document.getElementById('categoriesGrid');
    const countLabel = document.getElementById('categoryCountLabel');
    grid.innerHTML = '<div class="es-card p-6 col-span-full text-center text-xs text-[#5E716A]">Memuat kategori barang dari cluster transaction-service...</div>';

    try {
      const res = await window.ESApi.request('/categories');
      categories = res.data?.data || [];
      updateTraceBadges(res);
      countLabel.textContent = `Total ${categories.length} kategori terdaftar`;
      renderCategories(categories);
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      countLabel.textContent = 'Gagal memuat kategori';
      showError(`Gagal memuat kategori barang: ${err.message} (Pastikan Gateway :8080, Auth :8000, & TX Node :8001–8003 aktif.)`);
      grid.innerHTML = '<div class="es-card p-6 col-span-full text-center text-xs text-[#A32A29]">Tidak dapat terhubung ke layanan transaksi.</div>';
    }
  }

  function renderCategories(list) {
    const grid = document.getElementById('categoriesGrid');

    if (!list.length) {
      grid.innerHTML = `
        <div class="es-card p-10 col-span-full text-center">
          <div class="text-sm font-semibold text-[#13201C]">Belum ada kategori barang</div>
          <p class="text-xs text-[#5E716A] mt-1">Klik tombol <strong>+ Tambah Kategori</strong> untuk mulai mengelompokkan barang elektronik.</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = list.map((cat) => {
      const itemCount = Number(cat.items_count ?? 0);
      const countBadgeCls = itemCount > 0 ? 'es-badge-teal' : 'es-badge-slate';
      const desc = cat.description
        ? esc(cat.description)
        : '<span class="italic text-[#8A9C94]">Belum ada keterangan cakupan.</span>';

      return `
        <article class="es-card es-accent-primary p-4 flex flex-col justify-between gap-4 transition hover:border-[#8A9C94]">
          <div class="space-y-2.5">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <h2 class="font-bold text-sm text-[#13201C] leading-snug break-words">${esc(cat.name)}</h2>
                <div class="mt-1 flex flex-wrap items-center gap-1.5">
                  <span class="px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold bg-[#EFF3F0] text-[#3F4749]">${esc(cat.code)}</span>
                  <span class="px-2 py-0.5 rounded text-[11px] font-semibold es-tabular ${countBadgeCls}">${itemCount} SKU</span>
                </div>
              </div>
            </div>
            <p class="text-xs text-[#5E716A] leading-relaxed">${desc}</p>
          </div>

          <div class="pt-3 border-t border-[#DCE3DE] flex items-center justify-between gap-2">
            <span class="text-[11px] text-[#5E716A]">${itemCount > 0 ? 'Sedang digunakan barang' : 'Belum digunakan barang'}</span>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" data-edit="${cat.id}" class="px-2.5 py-1 rounded text-xs font-medium es-btn-outline">Edit</button>
              <button type="button" data-del="${cat.id}" class="px-2.5 py-1 rounded text-xs font-medium es-badge-red">Hapus</button>
            </div>
          </div>
        </article>
      `;
    }).join('');

    grid.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = categories.find((x) => x.id === Number(btn.dataset.edit));
        if (found) openFormModal(found);
      });
    });

    grid.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = categories.find((x) => x.id === Number(btn.dataset.del));
        if (found) openDeleteModal(found);
      });
    });
  }

  function openFormModal(cat = null) {
    const formErr = document.getElementById('formError');
    formErr.classList.add('hidden');
    formErr.textContent = '';

    document.getElementById('categoryModalTitle').textContent = cat
      ? `Edit Kategori — ${cat.name}`
      : 'Tambah Kategori Barang';

    document.getElementById('fId').value = cat ? String(cat.id) : '';
    document.getElementById('fName').value = cat ? cat.name : '';
    document.getElementById('fDescription').value = cat ? (cat.description || '') : '';
    document.getElementById('fCode').value = cat ? (cat.code || '') : '';

    document.getElementById('categoryModal').classList.remove('hidden');
    setTimeout(() => document.getElementById('fName').focus(), 20);
  }

  function closeFormModal() {
    document.getElementById('categoryModal').classList.add('hidden');
  }

  function openDeleteModal(cat) {
    deleteTarget = cat;
    const itemCount = Number(cat.items_count ?? 0);
    document.getElementById('deleteCategoryLabel').textContent = `${cat.name} (${cat.code})`;

    const warnEl = document.getElementById('deleteUsageWarning');
    if (itemCount > 0) {
      warnEl.textContent = `Perhatian: kategori ini masih digunakan oleh ${itemCount} SKU barang sehingga sistem tidak akan mengizinkan penghapusan sebelum barang terkait dipindahkan ke kategori lain.`;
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

  document.getElementById('categoryForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const formErr = document.getElementById('formError');
    const saveBtn = document.getElementById('btnSaveCategory');
    formErr.classList.add('hidden');
    formErr.textContent = '';

    const id = document.getElementById('fId').value;
    const name = document.getElementById('fName').value.trim();
    const description = document.getElementById('fDescription').value.trim();
    const code = document.getElementById('fCode').value.trim().toUpperCase();

    if (!name) {
      formErr.textContent = 'Nama kategori wajib diisi.';
      formErr.classList.remove('hidden');
      return;
    }

    const payload = {
      name,
      description: description || null,
    };
    if (code) {
      payload.code = code;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = 'Menyimpan...';

    try {
      const res = id
        ? await window.ESApi.request(`/categories/${id}`, { method: 'PUT', body: payload })
        : await window.ESApi.request('/categories', { method: 'POST', body: payload });

      updateTraceBadges(res);
      closeFormModal();
      window.ESLayout.showToast(res.data?.message || 'Kategori barang berhasil disimpan.');
      await loadCategories();
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      const firstFieldErr = err.data?.errors
        ? Object.values(err.data.errors).flat()[0]
        : null;
      formErr.textContent = firstFieldErr || err.message || 'Gagal menyimpan kategori barang.';
      formErr.classList.remove('hidden');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Simpan Kategori';
    }
  });

  document.getElementById('deleteConfirm').addEventListener('click', async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    const confirmBtn = document.getElementById('deleteConfirm');
    confirmBtn.disabled = true;

    try {
      const res = await window.ESApi.request(`/categories/${target.id}`, { method: 'DELETE' });
      updateTraceBadges(res);
      closeDeleteModal();
      window.ESLayout.showToast(res.data?.message || `Kategori "${target.name}" berhasil dihapus.`);
      await loadCategories();
    } catch (err) {
      closeDeleteModal();
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      showError(err.message || 'Gagal menghapus kategori barang.');
    } finally {
      confirmBtn.disabled = false;
    }
  });

  // Event bindings
  document.getElementById('btnAddCategory').addEventListener('click', () => openFormModal(null));
  document.getElementById('categoryModalClose').addEventListener('click', closeFormModal);
  document.getElementById('categoryModalCancel').addEventListener('click', closeFormModal);
  document.getElementById('deleteModalClose').addEventListener('click', closeDeleteModal);
  document.getElementById('deleteCancel').addEventListener('click', closeDeleteModal);

  document.getElementById('categoryModal').addEventListener('click', (e) => {
    if (e.target.id === 'categoryModal') closeFormModal();
  });
  document.getElementById('deleteModal').addEventListener('click', (e) => {
    if (e.target.id === 'deleteModal') closeDeleteModal();
  });

  document.getElementById('btnRefresh').addEventListener('click', () => {
    loadCategories();
    window.ESLayout.showToast('Daftar kategori dimuat ulang.');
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
  loadCategories();
  loadAlertsCount();
})();

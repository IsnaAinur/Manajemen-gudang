(function () {
  const session = window.ESAuth.requireRole('PETUGAS', '../auth/login.html');
  if (!session) return;

  let searchTimer = null;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  const ICON_PHONE = '<svg class="w-3.5 h-3.5 shrink-0 text-[#616D70]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
  const ICON_EMAIL = '<svg class="w-3.5 h-3.5 shrink-0 text-[#616D70]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>';
  const ICON_MAP = '<svg class="w-3.5 h-3.5 shrink-0 text-[#616D70] mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>';

  window.ESLayout.renderSidebar({
    role: 'PETUGAS',
    user: session.user,
    activeId: 'suppliers',
    alertCount: 0,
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

  async function loadSuppliers() {
    showError('');
    const grid = document.getElementById('suppliersGrid');
    const countLabel = document.getElementById('supplierCountLabel');
    const search = document.getElementById('searchInput').value.trim();
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';

    grid.innerHTML = '<div class="es-card p-6 col-span-full text-center text-xs text-[#616D70]">Memuat data supplier dari cluster transaction-service...</div>';

    try {
      const res = await window.ESApi.request(`/suppliers${qs}`);
      const list = res.data?.data || [];
      updateTraceBadges(res);
      countLabel.textContent = search
        ? `Ditemukan ${list.length} supplier untuk "${search}"`
        : `Total ${list.length} supplier terdaftar`;
      renderSuppliers(list, search);
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      countLabel.textContent = 'Gagal memuat supplier';
      showError(`Gagal memuat data supplier: ${err.message}`);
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
            <p class="text-xs text-[#616D70] mt-1">Belum ada vendor terdaftar oleh Admin.</p>
          </div>
        `;
      return;
    }

    grid.innerHTML = list.map((sup) => `
      <article class="es-card es-accent-ochre p-4 flex flex-col justify-between gap-3">
        <div class="space-y-3">
          <div>
            <h2 class="font-bold text-sm text-[#1B2426] leading-snug break-words">${esc(sup.name)}</h2>
            <span class="mt-1 inline-flex items-center px-2 py-0.5 rounded text-[10.5px] font-semibold es-badge-slate">Kontak Vendor</span>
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
      </article>
    `).join('');
  }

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

  loadSuppliers();
})();

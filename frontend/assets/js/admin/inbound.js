(function () {
  const session = window.ESAuth.requireRole('ADMIN', '../auth/login.html');
  if (!session) return;

  let currentPage = 1;
  let currentAlertCount = 0;

  const rp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  function formatDate(d) {
    if (!d) return '-';
    const dt = new Date(d + (d.length === 10 ? 'T00:00:00' : ''));
    if (Number.isNaN(dt.getTime())) return d;
    return dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  window.ESLayout.renderSidebar({
    role: 'ADMIN',
    user: session.user,
    activeId: 'inbound',
    alertCount: currentAlertCount,
  });

  function updateTraceBadges(res) {
    if (!res) return;
    document.getElementById('servedByBadge').textContent = `Node: ${res.servedBy}`;
    document.getElementById('cidBadge').textContent = `CID: ${res.correlationId}`;
  }

  function showError(msg) {
    const el = document.getElementById('inboundError');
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
        activeId: 'inbound',
        alertCount: currentAlertCount,
      });
    } catch {
      // Abaikan jika worker-service sedang tidak aktif.
    }
  }

  async function loadSuppliersFilter() {
    try {
      const res = await window.ESApi.request('/suppliers');
      const list = res.data?.data || [];
      const select = document.getElementById('filterSupplier');
      select.innerHTML = '<option value="ALL">Semua Supplier</option>' +
        list.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
    } catch {
      // Biarkan opsi default jika gagal.
    }
  }

  async function loadInbound(page = 1) {
    currentPage = page;
    showError('');

    const params = new URLSearchParams({ page: String(page), per_page: '10' });
    const dateFrom = document.getElementById('filterDateFrom').value;
    const dateTo = document.getElementById('filterDateTo').value;
    const supplierId = document.getElementById('filterSupplier').value;
    const status = document.getElementById('filterStatus').value;

    if (dateFrom) params.set('date_from', dateFrom);
    if (dateTo) params.set('date_to', dateTo);
    if (supplierId && supplierId !== 'ALL') params.set('supplier_id', supplierId);
    if (status && status !== 'ALL') params.set('status', status);

    const tbody = document.getElementById('inboundTableBody');
    tbody.innerHTML = '<tr><td colspan="9" class="px-4 py-8 text-center text-xs text-[#5E716A]">Memuat riwayat barang masuk...</td></tr>';

    try {
      const res = await window.ESApi.request(`/inbound?${params.toString()}`);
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
      showError(`Gagal memuat transaksi barang masuk: ${err.message}`);
      tbody.innerHTML = '<tr><td colspan="9" class="px-4 py-8 text-center text-xs text-[#A32A29]">Tidak dapat terhubung ke layanan transaksi.</td></tr>';
    }
  }

  function renderTable(list, pagination) {
    const tbody = document.getElementById('inboundTableBody');
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="px-4 py-8 text-center text-xs text-[#5E716A]">Belum ada transaksi barang masuk yang sesuai filter.</td></tr>';
      return;
    }

    const offset = ((pagination?.current_page || 1) - 1) * (pagination?.per_page || 10);
    tbody.innerHTML = list.map((tx, idx) => {
      const isCancelled = tx.status === 'CANCELLED';
      const rowCls = isCancelled ? 'bg-[#F6F8F6] opacity-75' : 'hover:bg-black/[0.015]';
      const statusBadge = isCancelled
        ? '<span class="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold es-badge-red">BATAL</span>'
        : '<span class="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold es-badge-green">AKTIF</span>';

      return `
        <tr class="border-t border-[#DCE3DE] ${rowCls}">
          <td class="px-3 py-2.5 text-xs es-tabular">${offset + idx + 1}</td>
          <td class="px-3 py-2.5 text-xs whitespace-nowrap">
            <span class="font-mono font-semibold text-[#145344]">${esc(tx.reference_code)}</span>
            ${statusBadge}
          </td>
          <td class="px-3 py-2.5 text-xs whitespace-nowrap es-tabular">${esc(formatDate(tx.transaction_date))}</td>
          <td class="px-3 py-2.5 text-xs">${esc(tx.supplier_name)}</td>
          <td class="px-3 py-2.5 text-xs">
            <div class="font-semibold text-[#13201C]">${esc(tx.item_name)}</div>
            <div class="text-[11px] font-mono text-[#5E716A]">${esc(tx.item_sku)}</div>
          </td>
          <td class="px-3 py-2.5 text-xs text-center font-semibold es-tabular">${tx.qty} ${esc(tx.item_unit)}</td>
          <td class="px-3 py-2.5 text-xs text-right es-tabular">${rp(tx.unit_price)}</td>
          <td class="px-3 py-2.5 text-xs">${esc(tx.actor_name)}</td>
          <td class="px-3 py-2.5 text-xs text-right whitespace-nowrap">
            <button type="button" data-detail="${tx.id}" class="px-2.5 py-1 rounded es-btn-outline">Detail</button>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('[data-detail]').forEach((btn) => {
      btn.addEventListener('click', () => openDetailModal(Number(btn.dataset.detail)));
    });
  }

  function renderPagination(p) {
    const info = document.getElementById('paginationInfo');
    const ctrls = document.getElementById('paginationControls');
    if (!p || p.total === 0) {
      info.textContent = 'Menampilkan 0 transaksi barang masuk';
      ctrls.innerHTML = '';
      return;
    }

    info.textContent = `Menampilkan ${p.from}–${p.to} dari ${p.total} transaksi`;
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
        if (!btn.disabled) loadInbound(Number(btn.dataset.page));
      });
    });
  }

  async function openDetailModal(id) {
    const content = document.getElementById('detailContent');
    content.innerHTML = '<div class="py-6 text-center text-[#5E716A]">Memuat detail transaksi...</div>';
    document.getElementById('detailModal').classList.remove('hidden');

    try {
      const res = await window.ESApi.request(`/inbound/${id}`);
      const tx = res.data?.data;
      updateTraceBadges(res);
      const isCancelled = tx.status === 'CANCELLED';

      content.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#DCE3DE]">
          <div>
            <div class="text-[11px] text-[#5E716A] uppercase font-semibold">Nomor Transaksi</div>
            <div class="font-mono text-sm font-bold text-[#145344]">${esc(tx.reference_code)}</div>
          </div>
          <span class="px-2.5 py-1 rounded text-[11px] font-semibold ${isCancelled ? 'es-badge-red' : 'es-badge-green'}">
            ${isCancelled ? 'DIBATALKAN' : 'AKTIF'}
          </span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div class="text-[11px] text-[#5E716A]">Tanggal Masuk</div>
            <div class="font-semibold">${esc(formatDate(tx.transaction_date))}</div>
          </div>
          <div>
            <div class="text-[11px] text-[#5E716A]">Petugas Pencatat</div>
            <div class="font-semibold">${esc(tx.actor_name)}</div>
          </div>
          <div>
            <div class="text-[11px] text-[#5E716A]">Supplier Pengirim</div>
            <div class="font-semibold">${esc(tx.supplier_name)}</div>
            <div class="text-[11px] text-[#5E716A]">${esc(tx.supplier_phone || '-')}</div>
            <div class="text-[11px] text-[#5E716A]">${esc(tx.supplier_address || '-')}</div>
          </div>
          <div>
            <div class="text-[11px] text-[#5E716A]">Barang Elektronik</div>
            <div class="font-semibold">${esc(tx.item_name)}</div>
            <div class="text-[11px] font-mono text-[#5E716A]">${esc(tx.item_sku)}</div>
          </div>
        </div>

        <div class="rounded border border-[#DCE3DE] bg-[#F6F8F6] p-3 grid grid-cols-3 gap-2">
          <div>
            <div class="text-[11px] text-[#5E716A]">Jumlah Masuk</div>
            <div class="font-bold es-tabular">${tx.qty} ${esc(tx.item_unit)}</div>
          </div>
          <div>
            <div class="text-[11px] text-[#5E716A]">Harga Beli Satuan</div>
            <div class="font-bold es-tabular">${rp(tx.unit_price)}</div>
          </div>
          <div>
            <div class="text-[11px] text-[#5E716A]">Total Nilai</div>
            <div class="font-bold text-[#145344] es-tabular">${rp(tx.total_price)}</div>
          </div>
        </div>

        <div>
          <div class="text-[11px] text-[#5E716A]">No. Surat Jalan / Keterangan</div>
          <div class="font-medium mt-0.5">${esc(tx.note || '-')}</div>
        </div>

        ${isCancelled ? `
          <div class="rounded px-3 py-2 es-badge-red text-[11px]">
            <strong>Info Pembatalan:</strong> Dibatalkan oleh ${esc(tx.cancelled_by_name || '-')} pada ${esc(tx.cancelled_at || '-')}.
          </div>
        ` : ''}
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

  document.getElementById('btnApplyFilter').addEventListener('click', () => loadInbound(1));
  document.getElementById('btnResetFilter').addEventListener('click', () => {
    document.getElementById('filterDateFrom').value = '';
    document.getElementById('filterDateTo').value = '';
    document.getElementById('filterSupplier').value = 'ALL';
    document.getElementById('filterStatus').value = 'ALL';
    loadInbound(1);
  });

  document.getElementById('menuToggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('hidden');
    document.getElementById('sidebarBackdrop').classList.toggle('hidden');
  });
  document.getElementById('sidebarBackdrop').addEventListener('click', () => {
    document.getElementById('sidebar').classList.add('hidden');
    document.getElementById('sidebarBackdrop').classList.add('hidden');
  });

  loadSuppliersFilter();
  loadInbound(1);
  loadAlertsCount();
})();

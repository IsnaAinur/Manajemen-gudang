(function () {
  const session = window.ESAuth.requireRole('ADMIN', '../auth/login.html');
  if (!session) return;

  let currentPage = 1;
  let currentAlertCount = 0;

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
    activeId: 'outbound',
    alertCount: currentAlertCount,
  });

  function updateTraceBadges(res) {
    if (!res) return;
    document.getElementById('servedByBadge').textContent = `Node: ${res.servedBy}`;
    document.getElementById('cidBadge').textContent = `CID: ${res.correlationId}`;
  }

  function showError(msg) {
    const el = document.getElementById('outboundError');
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
        activeId: 'outbound',
        alertCount: currentAlertCount,
      });
    } catch {
      // Abaikan jika worker-service sedang tidak aktif.
    }
  }

  async function loadOutbound(page = 1) {
    currentPage = page;
    showError('');

    const params = new URLSearchParams({ page: String(page), per_page: '10' });
    const dateFrom = document.getElementById('filterDateFrom').value;
    const dateTo = document.getElementById('filterDateTo').value;
    const status = document.getElementById('filterStatus').value;

    if (dateFrom) params.set('date_from', dateFrom);
    if (dateTo) params.set('date_to', dateTo);
    if (status && status !== 'ALL') params.set('status', status);

    const tbody = document.getElementById('outboundTableBody');
    tbody.innerHTML = '<tr><td colspan="9" class="px-4 py-8 text-center text-xs text-[#616D70]">Memuat riwayat barang keluar...</td></tr>';

    try {
      const res = await window.ESApi.request(`/outbound?${params.toString()}`);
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
      showError(`Gagal memuat transaksi barang keluar: ${err.message}`);
      tbody.innerHTML = '<tr><td colspan="9" class="px-4 py-8 text-center text-xs text-[#9E2A2B]">Tidak dapat terhubung ke layanan transaksi.</td></tr>';
    }
  }

  function renderTable(list, pagination) {
    const tbody = document.getElementById('outboundTableBody');
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="px-4 py-8 text-center text-xs text-[#616D70]">Belum ada transaksi barang keluar yang sesuai filter.</td></tr>';
      return;
    }

    const offset = ((pagination?.current_page || 1) - 1) * (pagination?.per_page || 10);
    tbody.innerHTML = list.map((tx, idx) => {
      const isCancelled = tx.status === 'CANCELLED';
      const rowCls = isCancelled ? 'bg-[#FAF9F7] opacity-75' : 'hover:bg-black/[0.015]';
      const statusBadge = isCancelled
        ? '<span class="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold es-badge-red">BATAL</span>'
        : '<span class="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold es-badge-green">AKTIF</span>';

      return `
        <tr class="border-t border-[#DDDCD5] ${rowCls}">
          <td class="px-3 py-2.5 text-xs es-tabular">${offset + idx + 1}</td>
          <td class="px-3 py-2.5 text-xs whitespace-nowrap">
            <span class="font-mono font-semibold text-[#1E3A3F]">${esc(tx.reference_code)}</span>
            ${statusBadge}
          </td>
          <td class="px-3 py-2.5 text-xs whitespace-nowrap es-tabular">${esc(formatDate(tx.transaction_date))}</td>
          <td class="px-3 py-2.5 text-xs">${esc(tx.destination)}</td>
          <td class="px-3 py-2.5 text-xs">
            <div class="font-semibold text-[#1B2426]">${esc(tx.item_name)}</div>
            <div class="text-[11px] font-mono text-[#616D70]">${esc(tx.item_sku)}</div>
          </td>
          <td class="px-3 py-2.5 text-xs text-center font-semibold es-tabular">${tx.qty} ${esc(tx.item_unit)}</td>
          <td class="px-3 py-2.5 text-xs text-[#616D70]">${esc(tx.document_number || '-')}</td>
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
      info.textContent = 'Menampilkan 0 transaksi barang keluar';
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
        if (!btn.disabled) loadOutbound(Number(btn.dataset.page));
      });
    });
  }

  async function openDetailModal(id) {
    const content = document.getElementById('detailContent');
    content.innerHTML = '<div class="py-6 text-center text-[#616D70]">Memuat detail transaksi...</div>';
    document.getElementById('detailModal').classList.remove('hidden');

    try {
      const res = await window.ESApi.request(`/outbound/${id}`);
      const tx = res.data?.data;
      updateTraceBadges(res);
      const isCancelled = tx.status === 'CANCELLED';

      content.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#DDDCD5]">
          <div>
            <div class="text-[11px] text-[#616D70] uppercase font-semibold">Nomor Transaksi</div>
            <div class="font-mono text-sm font-bold text-[#1E3A3F]">${esc(tx.reference_code)}</div>
          </div>
          <span class="px-2.5 py-1 rounded text-[11px] font-semibold ${isCancelled ? 'es-badge-red' : 'es-badge-green'}">
            ${isCancelled ? 'DIBATALKAN' : 'AKTIF'}
          </span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div class="text-[11px] text-[#616D70]">Tanggal Keluar</div>
            <div class="font-semibold">${esc(formatDate(tx.transaction_date))}</div>
          </div>
          <div>
            <div class="text-[11px] text-[#616D70]">Petugas Pencatat</div>
            <div class="font-semibold">${esc(tx.actor_name)}</div>
          </div>
          <div>
            <div class="text-[11px] text-[#616D70]">Tujuan Pengiriman / Penerima</div>
            <div class="font-semibold">${esc(tx.destination)}</div>
          </div>
          <div>
            <div class="text-[11px] text-[#616D70]">Barang Elektronik</div>
            <div class="font-semibold">${esc(tx.item_name)}</div>
            <div class="text-[11px] font-mono text-[#616D70]">${esc(tx.item_sku)}</div>
          </div>
        </div>

        <div class="rounded border border-[#DDDCD5] bg-[#FAF9F7] p-3 grid grid-cols-2 gap-2">
          <div>
            <div class="text-[11px] text-[#616D70]">Jumlah Keluar</div>
            <div class="font-bold text-[#1E3A3F] es-tabular">${tx.qty} ${esc(tx.item_unit)}</div>
          </div>
          <div>
            <div class="text-[11px] text-[#616D70]">Nomor Dokumen / Keterangan</div>
            <div class="font-semibold">${esc(tx.document_number || '-')}</div>
          </div>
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

  document.getElementById('btnApplyFilter').addEventListener('click', () => loadOutbound(1));
  document.getElementById('btnResetFilter').addEventListener('click', () => {
    document.getElementById('filterDateFrom').value = '';
    document.getElementById('filterDateTo').value = '';
    document.getElementById('filterStatus').value = 'ALL';
    loadOutbound(1);
  });

  document.getElementById('menuToggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('hidden');
    document.getElementById('sidebarBackdrop').classList.toggle('hidden');
  });
  document.getElementById('sidebarBackdrop').addEventListener('click', () => {
    document.getElementById('sidebar').classList.add('hidden');
    document.getElementById('sidebarBackdrop').classList.add('hidden');
  });

  loadOutbound(1);
  loadAlertsCount();
})();

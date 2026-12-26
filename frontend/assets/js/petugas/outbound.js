(function () {
  const session = window.ESAuth.requireRole('PETUGAS', '../auth/login.html');
  if (!session) return;

  let transactions = [];
  let items = [];
  let editingTx = null;
  let currentPage = 1;
  let cancelTarget = null;
  let formIdempotencyKey = '';

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  function todayIso() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function formatDate(d) {
    if (!d) return '-';
    const dt = new Date(d + (d.length === 10 ? 'T00:00:00' : ''));
    if (Number.isNaN(dt.getTime())) return d;
    return dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function makeIdempotencyKey() {
    if (window.crypto && crypto.randomUUID) return 'out-' + crypto.randomUUID();
    return 'out-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  }

  window.ESLayout.renderSidebar({
    role: 'PETUGAS',
    user: session.user,
    activeId: 'outbound',
    alertCount: 0,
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

  function getAvailableForItem(itemId) {
    const item = items.find((i) => i.id === Number(itemId));
    if (!item) return null;
    let available = Number(item.stock);
    if (editingTx && Number(editingTx.item_id) === Number(item.id)) {
      available += Number(editingTx.qty);
    }
    return { item, available };
  }

  function updateStockHint() {
    const hint = document.getElementById('fStockHint');
    const selectedId = document.getElementById('fItem').value;
    const info = getAvailableForItem(selectedId);
    if (!info) {
      hint.textContent = 'Stok tersedia: -';
      return;
    }
    hint.textContent = `Stok tersedia: ${info.available} ${info.item.unit}`;
  }

  async function loadItems() {
    try {
      const res = await window.ESApi.request('/items?per_page=100');
      items = res.data?.data || [];
      const formItem = document.getElementById('fItem');
      formItem.innerHTML = items.length
        ? items.map((i) => `<option value="${i.id}">${esc(i.sku)} — ${esc(i.name)} (Stok: ${i.stock} ${esc(i.unit)})</option>`).join('')
        : '<option value="">Belum ada barang terdaftar</option>';
    } catch (err) {
      showError(`Gagal memuat daftar barang: ${err.message}`);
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
      transactions = res.data?.data || [];
      updateTraceBadges(res);
      renderTable(transactions, res.data?.pagination);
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

      const actions = isCancelled
        ? `<button type="button" data-detail="${tx.id}" class="px-2.5 py-1 rounded es-btn-outline">Detail</button>`
        : `
          <div class="inline-flex items-center gap-1">
            <button type="button" data-detail="${tx.id}" class="px-2 py-1 rounded es-btn-outline">Detail</button>
            <button type="button" data-edit="${tx.id}" class="px-2 py-1 rounded es-btn-outline">Edit</button>
            <button type="button" data-cancel="${tx.id}" class="px-2 py-1 rounded es-badge-red">Batal</button>
          </div>
        `;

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
          <td class="px-3 py-2.5 text-xs text-right whitespace-nowrap">${actions}</td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = transactions.find((x) => x.id === Number(btn.dataset.edit));
        if (found) openFormModal(found);
      });
    });

    tbody.querySelectorAll('[data-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = transactions.find((x) => x.id === Number(btn.dataset.cancel));
        if (found) openCancelModal(found);
      });
    });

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

  async function openFormModal(tx = null) {
    editingTx = tx;
    await loadItems();
    const formErr = document.getElementById('formError');
    formErr.classList.add('hidden');
    formErr.textContent = '';

    document.getElementById('outboundModalTitle').textContent = tx
      ? `EDIT TRANSAKSI BARANG KELUAR — ${tx.reference_code}`
      : 'FORM TRANSAKSI BARANG KELUAR';

    document.getElementById('fId').value = tx ? String(tx.id) : '';
    document.getElementById('fRefCode').value = tx ? tx.reference_code : 'Otomatis oleh sistem';
    document.getElementById('fDate').value = tx ? tx.transaction_date : todayIso();
    document.getElementById('fDestination').value = tx ? (tx.destination || '') : '';
    document.getElementById('fItem').value = tx ? String(tx.item_id) : (items[0]?.id ? String(items[0].id) : '');
    document.getElementById('fQty').value = tx ? String(tx.qty) : '';
    document.getElementById('fDocument').value = tx ? (tx.document_number || '') : '';
    document.getElementById('fActor').value = tx ? tx.actor_name : (session.user?.name || 'Petugas');

    formIdempotencyKey = tx ? '' : makeIdempotencyKey();
    updateStockHint();
    document.getElementById('outboundModal').classList.remove('hidden');
  }

  function closeFormModal() {
    editingTx = null;
    document.getElementById('outboundModal').classList.add('hidden');
  }

  function openCancelModal(tx) {
    cancelTarget = tx;
    document.getElementById('cancelRefLabel').textContent = tx.reference_code;
    document.getElementById('cancelImpactLabel').textContent =
      `Stok "${tx.item_name}" (${tx.item_sku}) akan dikembalikan sebanyak ${tx.qty} ${tx.item_unit}. Riwayat transaksi tetap tersimpan dengan status BATAL.`;
    document.getElementById('cancelModal').classList.remove('hidden');
  }

  function closeCancelModal() {
    cancelTarget = null;
    document.getElementById('cancelModal').classList.add('hidden');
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

  document.getElementById('fItem').addEventListener('change', updateStockHint);

  document.getElementById('outboundForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const formErr = document.getElementById('formError');
    const saveBtn = document.getElementById('btnSaveOutbound');
    formErr.classList.add('hidden');
    formErr.textContent = '';

    const id = document.getElementById('fId').value;
    const payload = {
      transaction_date: document.getElementById('fDate').value,
      destination: document.getElementById('fDestination').value.trim(),
      item_id: Number(document.getElementById('fItem').value),
      qty: Number(document.getElementById('fQty').value),
      document_number: document.getElementById('fDocument').value.trim() || null,
    };

    if (!payload.transaction_date) {
      formErr.textContent = 'Tanggal keluar wajib diisi.';
      formErr.classList.remove('hidden');
      return;
    }
    if (!payload.destination) {
      formErr.textContent = 'Tujuan pengiriman / penerima wajib diisi.';
      formErr.classList.remove('hidden');
      return;
    }
    if (!payload.item_id) {
      formErr.textContent = 'Barang elektronik wajib dipilih.';
      formErr.classList.remove('hidden');
      return;
    }
    if (!Number.isInteger(payload.qty) || payload.qty < 1) {
      formErr.textContent = 'Jumlah keluar harus berupa bilangan bulat lebih dari 0.';
      formErr.classList.remove('hidden');
      return;
    }

    const availInfo = getAvailableForItem(payload.item_id);
    if (availInfo && payload.qty > availInfo.available) {
      formErr.textContent = `Stok "${availInfo.item.name}" tidak mencukupi (tersedia: ${availInfo.available} ${availInfo.item.unit}).`;
      formErr.classList.remove('hidden');
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = 'Menyimpan...';

    try {
      const headers = {};
      if (!id && formIdempotencyKey) {
        headers['Idempotency-Key'] = formIdempotencyKey;
      }

      const res = id
        ? await window.ESApi.request(`/outbound/${id}`, { method: 'PUT', body: payload })
        : await window.ESApi.request('/outbound', { method: 'POST', body: payload, headers });

      updateTraceBadges(res);
      closeFormModal();
      window.ESLayout.showToast(res.data?.message || 'Transaksi barang keluar berhasil disimpan.');
      await loadItems();
      await loadOutbound(id ? currentPage : 1);
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      const firstFieldErr = err.data?.errors
        ? Object.values(err.data.errors).flat()[0]
        : null;
      formErr.textContent = firstFieldErr || err.message || 'Gagal menyimpan transaksi barang keluar.';
      formErr.classList.remove('hidden');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Simpan Transaksi Keluar';
    }
  });

  document.getElementById('cancelConfirm').addEventListener('click', async () => {
    if (!cancelTarget) return;
    const target = cancelTarget;
    const btn = document.getElementById('cancelConfirm');
    btn.disabled = true;

    try {
      const res = await window.ESApi.request(`/outbound/${target.id}/cancel`, { method: 'PATCH' });
      updateTraceBadges(res);
      closeCancelModal();
      window.ESLayout.showToast(res.data?.message || `Transaksi ${target.reference_code} berhasil dibatalkan.`);
      await loadItems();
      await loadOutbound(currentPage);
    } catch (err) {
      closeCancelModal();
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      showError(err.message || 'Gagal membatalkan transaksi.');
    } finally {
      btn.disabled = false;
    }
  });

  // Bindings
  document.getElementById('btnAddOutbound').addEventListener('click', () => openFormModal(null));
  document.getElementById('outboundModalClose').addEventListener('click', closeFormModal);
  document.getElementById('outboundModalCancel').addEventListener('click', closeFormModal);
  document.getElementById('cancelModalClose').addEventListener('click', closeCancelModal);
  document.getElementById('cancelDismiss').addEventListener('click', closeCancelModal);
  document.getElementById('detailModalClose').addEventListener('click', () => {
    document.getElementById('detailModal').classList.add('hidden');
  });

  ['outboundModal', 'detailModal', 'cancelModal'].forEach((id) => {
    document.getElementById(id).addEventListener('click', (e) => {
      if (e.target.id === id) document.getElementById(id).classList.add('hidden');
    });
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

  loadItems().then(() => loadOutbound(1));
})();

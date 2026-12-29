window.ESAuditView = (function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  function init(config) {
    const { role } = config;
    const session = window.ESAuth.requireRole(role, '../auth/login.html');
    if (!session) return;

    let currentType = 'ALL'; // ALL | INBOUND | OUTBOUND | CANCEL
    let currentPage = 1;
    let searchTimer = null;

    window.ESLayout.renderSidebar({
      role,
      user: session.user,
      activeId: 'audit',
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
      const el = document.getElementById('auditError');
      if (!el) return;
      if (!msg) {
        el.classList.add('hidden');
        el.textContent = '';
        return;
      }
      el.textContent = msg;
      el.classList.remove('hidden');
    }

    function badgeClass(category) {
      if (category === 'INBOUND') return 'es-badge-green';
      if (category === 'OUTBOUND') return 'es-badge-amber';
      if (category === 'CANCEL') return 'es-badge-red';
      return 'es-badge-slate';
    }

    function deltaColor(category) {
      if (category === 'INBOUND') return 'text-[#1B6B56]';
      if (category === 'OUTBOUND') return 'text-[#C59B43]';
      if (category === 'CANCEL') return 'text-[#A32A29]';
      return 'text-[#13201C]';
    }

    function updateTypeButtons() {
      const map = {
        ALL: 'btnTypeAll',
        INBOUND: 'btnTypeInbound',
        OUTBOUND: 'btnTypeOutbound',
        CANCEL: 'btnTypeCancel',
      };
      Object.entries(map).forEach(([key, id]) => {
        const btn = document.getElementById(id);
        if (!btn) return;
        const active = currentType === key;
        if (key === 'INBOUND' && active) {
          btn.className = 'px-3 py-1.5 rounded text-xs font-semibold bg-[#1B6B56] text-white border border-[#1B6B56]';
        } else if (key === 'OUTBOUND' && active) {
          btn.className = 'px-3 py-1.5 rounded text-xs font-semibold es-btn-ochre';
        } else if (key === 'CANCEL' && active) {
          btn.className = 'px-3 py-1.5 rounded text-xs font-semibold bg-[#A32A29] text-white border border-[#A32A29]';
        } else {
          btn.className = active
            ? 'px-3 py-1.5 rounded text-xs font-semibold es-btn-primary'
            : 'px-3 py-1.5 rounded text-xs font-medium es-btn-outline';
        }
      });
    }

    function renderSummary(summary) {
      if (!summary) return;
      const elTotal = document.getElementById('kpiTotalLog');
      const elIn = document.getElementById('kpiInboundLog');
      const elOut = document.getElementById('kpiOutboundLog');
      const elCancel = document.getElementById('kpiCancelLog');
      if (elTotal) elTotal.textContent = summary.total ?? 0;
      if (elIn) elIn.textContent = summary.inbound_count ?? 0;
      if (elOut) elOut.textContent = summary.outbound_count ?? 0;
      if (elCancel) elCancel.textContent = summary.cancel_count ?? 0;
    }

    function renderTable(list) {
      const tbody = document.getElementById('auditTableBody');
      if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="px-4 py-8 text-center text-xs text-[#5E716A]">Tidak ada riwayat transaksi yang sesuai filter.</td></tr>';
        return;
      }

      tbody.innerHTML = list.map((row) => `
        <tr class="border-t border-[#DCE3DE] hover:bg-black/[0.015]">
          <td class="px-3 py-2.5 text-xs es-tabular whitespace-nowrap">${esc(row.occurred_at)}</td>
          <td class="px-3 py-2.5 text-xs whitespace-nowrap">
            <span class="px-2 py-0.5 rounded font-semibold ${badgeClass(row.event_category)}">${esc(row.event_label)}</span>
          </td>
          <td class="px-3 py-2.5 text-xs font-mono font-semibold text-[#145344] whitespace-nowrap">${esc(row.tx_number)}</td>
          <td class="px-3 py-2.5 text-xs">
            <div class="font-semibold text-[#13201C]">${esc(row.item_name)}</div>
            <div class="text-[11px] text-[#5E716A] font-mono">${esc(row.item_sku)} · CID: ${esc(row.correlation_id)}</div>
          </td>
          <td class="px-3 py-2.5 text-xs font-bold es-tabular whitespace-nowrap ${deltaColor(row.event_category)}">${esc(row.qty_delta)}</td>
          <td class="px-3 py-2.5 text-xs">${esc(row.counterparty)}</td>
          <td class="px-3 py-2.5 text-xs whitespace-nowrap">${esc(row.actor_name)}</td>
        </tr>
      `).join('');
    }

    function renderPagination(p) {
      const info = document.getElementById('paginationInfo');
      const ctrls = document.getElementById('paginationControls');
      if (!info || !ctrls) return;

      if (!p || p.total === 0) {
        info.textContent = 'Menampilkan 0 riwayat';
        ctrls.innerHTML = '';
        return;
      }

      info.textContent = `Menampilkan ${p.from}–${p.to} dari ${p.total} riwayat audit`;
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
          if (btn.disabled) return;
          loadAuditLogs(Number(btn.dataset.page));
        });
      });
    }

    async function loadAlertsCount() {
      try {
        const res = await window.ESApi.request('/alerts/active');
        const count = res.data?.count ?? 0;
        const badge = document.getElementById('alertBtnLabel');
        if (badge) badge.textContent = `Alert Stok: ${count} Item`;
        window.ESLayout.renderSidebar({
          role,
          user: session.user,
          activeId: 'audit',
          alertCount: count,
        });
      } catch {
        // Opsional jika request gagal.
      }
    }

    async function loadAuditLogs(page = 1) {
      currentPage = page;
      showError('');
      updateTypeButtons();

      const search = (document.getElementById('searchInput')?.value || '').trim();
      const from = (document.getElementById('dateFrom')?.value || '').trim();
      const to = (document.getElementById('dateTo')?.value || '').trim();

      const params = new URLSearchParams({
        type: currentType,
        page: String(page),
        per_page: '15',
      });
      if (search) params.set('search', search);
      if (from) params.set('from', from);
      if (to) params.set('to', to);

      try {
        const res = await window.ESApi.request(`/audit-logs?${params.toString()}`);
        const list = res.data?.data || [];
        updateTraceBadges(res);
        renderSummary(res.data?.summary);
        renderTable(list);
        renderPagination(res.data?.pagination);
      } catch (err) {
        if (err.status === 401) {
          window.ESAuth.clearSession();
          window.location.replace('../auth/login.html');
          return;
        }
        showError(`Gagal memuat riwayat transaksi: ${err.message} (Pastikan Gateway :8080, Auth :8000, & Worker :8004 aktif.)`);
        document.getElementById('auditTableBody').innerHTML =
          '<tr><td colspan="7" class="px-4 py-8 text-center text-xs text-[#A32A29]">Tidak dapat terhubung ke layanan audit.</td></tr>';
      }
    }

    // Event bindings
    document.getElementById('btnTypeAll')?.addEventListener('click', () => { currentType = 'ALL'; loadAuditLogs(1); });
    document.getElementById('btnTypeInbound')?.addEventListener('click', () => { currentType = 'INBOUND'; loadAuditLogs(1); });
    document.getElementById('btnTypeOutbound')?.addEventListener('click', () => { currentType = 'OUTBOUND'; loadAuditLogs(1); });
    document.getElementById('btnTypeCancel')?.addEventListener('click', () => { currentType = 'CANCEL'; loadAuditLogs(1); });

    document.getElementById('searchInput')?.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => loadAuditLogs(1), 280);
    });
    document.getElementById('dateFrom')?.addEventListener('change', () => loadAuditLogs(1));
    document.getElementById('dateTo')?.addEventListener('change', () => loadAuditLogs(1));
    document.getElementById('btnResetFilter')?.addEventListener('click', () => {
      document.getElementById('searchInput').value = '';
      document.getElementById('dateFrom').value = '';
      document.getElementById('dateTo').value = '';
      currentType = 'ALL';
      loadAuditLogs(1);
    });
    document.getElementById('btnRefresh')?.addEventListener('click', () => {
      loadAuditLogs(currentPage);
      window.ESLayout.showToast('Riwayat transaksi dimuat ulang.');
    });

    document.getElementById('menuToggle')?.addEventListener('click', () => {
      document.getElementById('sidebar')?.classList.toggle('hidden');
      document.getElementById('sidebarBackdrop')?.classList.toggle('hidden');
    });
    document.getElementById('sidebarBackdrop')?.addEventListener('click', () => {
      document.getElementById('sidebar')?.classList.add('hidden');
      document.getElementById('sidebarBackdrop')?.classList.add('hidden');
    });

    loadAuditLogs(1);
    loadAlertsCount();
  }

  return { init };
})();

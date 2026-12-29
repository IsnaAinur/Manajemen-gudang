window.ESLayout = (function () {
  const ICONS = {
    dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    items: '<path d="M21 8l-9-5-9 5v8l9 5 9-5V8z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
    categories: '<path d="M4 7h16M4 12h16M4 17h10"/>',
    suppliers: '<path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h1M14 9h1M9 13h1M14 13h1"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-1a5 5 0 0110 0v1"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a4 4 0 015 3.8V20"/>',
    inbound: '<path d="M12 3v12m0 0l-4-4m4 4l4-4M4 19h16"/>',
    outbound: '<path d="M12 17V5m0 0l-4 4m4-4l4 4M4 19h16"/>',
    stocks: '<path d="M4 19h16M6 16V9m6 7V5m6 11v-4"/>',
    audit: '<path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2M9 12h6M9 16h4"/>',
    reports: '<path d="M6 9V3h12v6M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v7H6z"/>',
    profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0116 0v1"/>',
    logout: '<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  };

  const ADMIN_GROUPS = [
    {
      name: 'Ringkasan',
      items: [{ id: 'dashboard', label: 'Dashboard', href: 'dashboard.html', ready: true }],
    },
    {
      name: 'Master Data',
      items: [
        { id: 'items', label: 'Data Barang', href: 'items.html', ready: true },
        { id: 'categories', label: 'Kategori Barang', href: 'categories.html', ready: true },
        { id: 'suppliers', label: 'Data Supplier', href: 'suppliers.html', ready: true },
        { id: 'users', label: 'Data Pengguna', href: 'users.html', ready: true },
      ],
    },
    {
      name: 'Operasional',
      items: [
        { id: 'inbound', label: 'Barang Masuk', href: 'inbound.html', ready: true },
        { id: 'outbound', label: 'Barang Keluar', href: 'outbound.html', ready: true },
        { id: 'stocks', label: 'Stok Barang', href: 'stocks.html', ready: true, showAlertBadge: true },
        { id: 'audit', label: 'Riwayat Transaksi', href: 'audit.html', ready: true },
      ],
    },
    {
      name: 'Laporan & Akun',
      items: [
        { id: 'reports', label: 'Laporan & Cetak', href: '#reports', ready: false },
        { id: 'profile', label: 'Profil Admin', href: '#profile', ready: false },
      ],
    },
  ];

  const PETUGAS_GROUPS = [
    {
      name: 'Ringkasan',
      items: [{ id: 'dashboard', label: 'Dashboard', href: 'dashboard.html', ready: true }],
    },
    {
      name: 'Katalog',
      items: [
        { id: 'items', label: 'Data Barang', href: '#items', ready: false },
        { id: 'suppliers', label: 'Data Supplier', href: 'suppliers.html', ready: true },
      ],
    },
    {
      name: 'Operasional',
      items: [
        { id: 'inbound', label: 'Barang Masuk', href: 'inbound.html', ready: true },
        { id: 'outbound', label: 'Barang Keluar', href: 'outbound.html', ready: true },
        { id: 'stocks', label: 'Stok Barang', href: 'stocks.html', ready: true, showAlertBadge: true },
        { id: 'audit', label: 'Riwayat Transaksi', href: 'audit.html', ready: true },
      ],
    },
    {
      name: 'Akun',
      items: [{ id: 'profile', label: 'Profil Petugas', href: '#profile', ready: false }],
    },
  ];

  function initials(name) {
    return String(name || 'ES')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(s => s[0]?.toUpperCase() || '')
      .join('');
  }

  function showToast(msg) {
    const el = document.getElementById('esToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  function renderSidebar(opts) {
    const { role, user, activeId, alertCount = 0 } = opts;
    const isAdmin = role === 'ADMIN';
    const groups = isAdmin ? ADMIN_GROUPS : PETUGAS_GROUPS;

    const navEl = document.getElementById('sidebarNav');
    if (navEl) {
      navEl.innerHTML = groups.map(g => `
        <div>
          <div class="px-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#616D70]">${g.name}</div>
          <div class="space-y-0.5">
            ${g.items.map(item => {
              const active = item.id === activeId;
              const badge = (item.showAlertBadge && alertCount > 0)
                ? `<span class="es-count-pill text-[11px] font-semibold px-1.5 py-0.5 rounded-full leading-none es-tabular">${alertCount}</span>`
                : '';
              const clickAttr = item.ready
                ? `href="${item.href}"`
                : `href="#" onclick="event.preventDefault(); ESLayout.showToast('Modul ${item.label} dikerjakan pada branch fitur berikutnya.');"`;
              return `<a ${clickAttr} class="w-full px-4 py-2 text-xs flex items-center justify-between gap-2 transition ${active ? 'es-nav-active' : 'es-nav-item'}">
                <span class="flex items-center gap-2.5 min-w-0">
                  <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[item.id] || ''}</svg>
                  <span class="truncate">${item.label}</span>
                </span>
                ${badge}
              </a>`;
            }).join('')}
          </div>
        </div>
      `).join('');
    }

    const avatar = document.getElementById('sidebarAvatar');
    if (avatar) {
      avatar.textContent = initials(user.name);
      avatar.style.background = isAdmin ? '#1E3A3F' : '#B45F2A';
    }
    const nameEl = document.getElementById('sidebarUserName');
    if (nameEl) nameEl.textContent = user.name;
    const roleEl = document.getElementById('sidebarUserRole');
    if (roleEl) roleEl.textContent = isAdmin ? 'Admin Gudang' : 'Petugas Gudang';

    const logoutBtn = document.getElementById('btnLogout');
    if (logoutBtn) {
      logoutBtn.innerHTML = `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS.logout}</svg><span>Keluar</span>`;
      logoutBtn.onclick = () => window.ESAuth.logout('../auth/login.html');
    }
  }

  return { renderSidebar, showToast, initials };
})();

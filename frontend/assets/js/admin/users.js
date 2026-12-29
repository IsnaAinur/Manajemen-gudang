(function () {
  const session = window.ESAuth.requireRole('ADMIN', '../auth/login.html');
  if (!session) return;

  let users = [];
  let searchTimer = null;
  let statusTarget = null;
  let currentAlertCount = 0;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  function formatLastLogin(iso) {
    if (!iso) return 'Belum Pernah Login';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Belum Pernah Login';
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  window.ESLayout.renderSidebar({
    role: 'ADMIN',
    user: session.user,
    activeId: 'users',
    alertCount: currentAlertCount,
  });

  function updateTraceBadges(res) {
    if (!res) return;
    document.getElementById('servedByBadge').textContent = `Node: ${res.servedBy}`;
    document.getElementById('cidBadge').textContent = `CID: ${res.correlationId}`;
  }

  function showError(msg) {
    const el = document.getElementById('usersError');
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
        activeId: 'users',
        alertCount: currentAlertCount,
      });
    } catch {
      // Abaikan jika worker-service sedang tidak aktif.
    }
  }

  async function loadUsers() {
    showError('');
    const tbody = document.getElementById('usersTableBody');
    const countLabel = document.getElementById('userCountLabel');
    const search = document.getElementById('searchInput').value.trim();
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';

    tbody.innerHTML = '<tr><td colspan="7" class="px-4 py-8 text-center text-xs text-[#5E716A]">Memuat daftar akun pengguna dari auth-service...</td></tr>';

    try {
      const res = await window.ESApi.request(`/users${qs}`);
      users = res.data?.data || [];
      updateTraceBadges(res);
      countLabel.textContent = search
        ? `Ditemukan ${users.length} akun untuk "${search}"`
        : `Total ${users.length} akun terdaftar`;
      renderTable(users, search);
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      countLabel.textContent = 'Gagal memuat pengguna';
      showError(`Gagal memuat daftar pengguna: ${err.message} (Pastikan Gateway :8080 & Auth Service :8000 aktif.)`);
      tbody.innerHTML = '<tr><td colspan="7" class="px-4 py-8 text-center text-xs text-[#A32A29]">Tidak dapat terhubung ke layanan autentikasi.</td></tr>';
    }
  }

  function renderTable(list, search) {
    const tbody = document.getElementById('usersTableBody');

    if (!list.length) {
      const msg = search
        ? `Tidak ada akun pengguna yang cocok dengan kata kunci "${esc(search)}".`
        : 'Belum ada akun pengguna terdaftar.';
      tbody.innerHTML = `<tr><td colspan="7" class="px-4 py-8 text-center text-xs text-[#5E716A]">${msg}</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map((u, idx) => {
      const isAdmin = u.role === 'ADMIN';
      const isActive = u.status === 'ACTIVE';
      const roleCls = isAdmin ? 'es-badge-teal' : 'es-badge-slate';
      const statusCls = isActive ? 'es-badge-green' : 'es-badge-red';
      const statusLabel = isActive ? 'AKTIF' : 'NONAKTIF';
      const lastLoginText = formatLastLogin(u.last_login_at);
      const lastLoginCls = u.last_login_at ? 'text-[#2F403A] es-tabular' : 'text-[#8A9C94] italic';

      let actionsHtml = '';
      if (u.is_primary_admin) {
        actionsHtml = `
          <span class="inline-flex items-center px-2.5 py-1 rounded text-[11px] font-semibold es-badge-amber">
            Akun Utama
          </span>
        `;
      } else {
        const toggleLabel = isActive ? 'Nonaktifkan' : 'Aktifkan';
        const toggleCls = isActive ? 'es-badge-red' : 'es-badge-green';
        const disableSelf = u.is_self && isActive;
        actionsHtml = `
          <div class="inline-flex items-center gap-1.5">
            <button type="button" data-edit="${u.id}" class="px-2.5 py-1 rounded es-btn-outline">Edit</button>
            <button type="button" data-pass="${u.id}" class="px-2.5 py-1 rounded es-btn-outline">Ganti Sandi</button>
            ${disableSelf
              ? '<span class="px-2 py-1 rounded text-[11px] es-badge-slate">Sesi Aktif</span>'
              : `<button type="button" data-status="${u.id}" class="px-2.5 py-1 rounded font-semibold ${toggleCls}">${toggleLabel}</button>`}
          </div>
        `;
      }

      return `
        <tr class="border-t border-[#DCE3DE] hover:bg-black/[0.015]">
          <td class="px-3 py-2.5 text-xs es-tabular">${idx + 1}</td>
          <td class="px-3 py-2.5 text-xs">
            <div class="font-semibold text-[#13201C]">${esc(u.name)}</div>
            <div class="text-[11px] font-mono text-[#5E716A]">${esc(u.nip || '-')}</div>
          </td>
          <td class="px-3 py-2.5 text-xs text-[#2F403A]">${esc(u.email)}</td>
          <td class="px-3 py-2.5 text-xs">
            <span class="px-2 py-0.5 rounded font-semibold ${roleCls}">${esc(u.role)}</span>
          </td>
          <td class="px-3 py-2.5 text-xs">
            <span class="px-2 py-0.5 rounded font-semibold ${statusCls}">${statusLabel}</span>
          </td>
          <td class="px-3 py-2.5 text-xs ${lastLoginCls}">${esc(lastLoginText)}</td>
          <td class="px-3 py-2.5 text-xs text-right whitespace-nowrap">${actionsHtml}</td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = users.find((x) => x.id === Number(btn.dataset.edit));
        if (found) openEditModal(found);
      });
    });

    tbody.querySelectorAll('[data-pass]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = users.find((x) => x.id === Number(btn.dataset.pass));
        if (found) openPasswordModal(found);
      });
    });

    tbody.querySelectorAll('[data-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = users.find((x) => x.id === Number(btn.dataset.status));
        if (found) openStatusModal(found);
      });
    });
  }

  function showInlineError(elId, msg) {
    const el = document.getElementById(elId);
    if (!msg) {
      el.classList.add('hidden');
      el.textContent = '';
      return;
    }
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function extractError(err, fallback) {
    const firstField = err.data?.errors ? Object.values(err.data.errors).flat()[0] : null;
    return firstField || err.message || fallback;
  }

  // Modal Tambah
  function openAddModal() {
    document.getElementById('addUserForm').reset();
    showInlineError('addFormError', '');
    document.getElementById('addUserModal').classList.remove('hidden');
    setTimeout(() => document.getElementById('aName').focus(), 20);
  }
  function closeAddModal() {
    document.getElementById('addUserModal').classList.add('hidden');
  }

  document.getElementById('addUserForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    showInlineError('addFormError', '');

    const payload = {
      name: document.getElementById('aName').value.trim(),
      email: document.getElementById('aEmail').value.trim(),
      nip: document.getElementById('aNip').value.trim() || null,
      password: document.getElementById('aPassword').value,
      password_confirmation: document.getElementById('aPasswordConfirm').value,
      role: 'PETUGAS',
    };

    if (!payload.name) return showInlineError('addFormError', 'Nama lengkap wajib diisi.');
    if (!payload.email) return showInlineError('addFormError', 'Email login wajib diisi.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
      return showInlineError('addFormError', 'Format email login tidak valid.');
    }
    if (!payload.password || payload.password.length < 8) {
      return showInlineError('addFormError', 'Password awal minimal 8 karakter.');
    }
    if (payload.password !== payload.password_confirmation) {
      return showInlineError('addFormError', 'Konfirmasi password tidak sama.');
    }

    const btn = document.getElementById('btnSaveAdd');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';

    try {
      const res = await window.ESApi.request('/users', { method: 'POST', body: payload });
      updateTraceBadges(res);
      closeAddModal();
      window.ESLayout.showToast(res.data?.message || 'Akun petugas berhasil ditambahkan.');
      await loadUsers();
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      showInlineError('addFormError', extractError(err, 'Gagal menambahkan akun petugas.'));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Simpan Akun Petugas';
    }
  });

  // Modal Edit
  function openEditModal(u) {
    showInlineError('editFormError', '');
    document.getElementById('editModalTitle').textContent = `Edit Pengguna — ${u.name}`;
    document.getElementById('eId').value = String(u.id);
    document.getElementById('eName').value = u.name || '';
    document.getElementById('eEmail').value = u.email || '';
    document.getElementById('eNip').value = u.nip || '';
    const roleSelect = document.getElementById('eRole');
    roleSelect.value = u.role || 'PETUGAS';
    roleSelect.disabled = Boolean(u.is_primary_admin || u.is_self);

    document.getElementById('editUserModal').classList.remove('hidden');
    setTimeout(() => document.getElementById('eName').focus(), 20);
  }
  function closeEditModal() {
    document.getElementById('editUserModal').classList.add('hidden');
  }

  document.getElementById('editUserForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    showInlineError('editFormError', '');

    const id = document.getElementById('eId').value;
    const payload = {
      name: document.getElementById('eName').value.trim(),
      email: document.getElementById('eEmail').value.trim(),
      nip: document.getElementById('eNip').value.trim() || null,
      role: document.getElementById('eRole').value,
    };

    if (!payload.name) return showInlineError('editFormError', 'Nama lengkap wajib diisi.');
    if (!payload.email) return showInlineError('editFormError', 'Email login wajib diisi.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
      return showInlineError('editFormError', 'Format email login tidak valid.');
    }

    const btn = document.getElementById('btnSaveEdit');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';

    try {
      const res = await window.ESApi.request(`/users/${id}`, { method: 'PUT', body: payload });
      updateTraceBadges(res);
      closeEditModal();
      window.ESLayout.showToast(res.data?.message || 'Data pengguna berhasil diperbarui.');
      await loadUsers();
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      showInlineError('editFormError', extractError(err, 'Gagal memperbarui data pengguna.'));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Simpan Perubahan';
    }
  });

  // Modal Reset Password
  function openPasswordModal(u) {
    document.getElementById('passwordForm').reset();
    showInlineError('passwordFormError', '');
    document.getElementById('pId').value = String(u.id);
    document.getElementById('passwordUserLabel').textContent = `${u.name} (${u.email})`;
    document.getElementById('passwordModal').classList.remove('hidden');
    setTimeout(() => document.getElementById('pPassword').focus(), 20);
  }
  function closePasswordModal() {
    document.getElementById('passwordModal').classList.add('hidden');
  }

  document.getElementById('passwordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    showInlineError('passwordFormError', '');

    const id = document.getElementById('pId').value;
    const payload = {
      password: document.getElementById('pPassword').value,
      password_confirmation: document.getElementById('pPasswordConfirm').value,
    };

    if (!payload.password || payload.password.length < 8) {
      return showInlineError('passwordFormError', 'Password baru minimal 8 karakter.');
    }
    if (payload.password !== payload.password_confirmation) {
      return showInlineError('passwordFormError', 'Konfirmasi password baru tidak sama.');
    }

    const btn = document.getElementById('btnSavePassword');
    btn.disabled = true;
    btn.textContent = 'Memperbarui...';

    try {
      const res = await window.ESApi.request(`/users/${id}/password`, { method: 'PATCH', body: payload });
      updateTraceBadges(res);
      closePasswordModal();
      window.ESLayout.showToast(res.data?.message || 'Password berhasil diperbarui.');
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      showInlineError('passwordFormError', extractError(err, 'Gagal memperbarui password.'));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Perbarui Password';
    }
  });

  // Modal Ubah Status
  function openStatusModal(u) {
    const nextStatus = u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const isDeactivating = nextStatus === 'INACTIVE';
    statusTarget = { user: u, nextStatus };

    document.getElementById('statusModalTitle').textContent = isDeactivating
      ? 'Konfirmasi Nonaktifkan Akun'
      : 'Konfirmasi Aktifkan Akun';

    document.getElementById('statusModalText').innerHTML = isDeactivating
      ? `Apakah Anda yakin ingin menonaktifkan akun <strong>${esc(u.name)}</strong> (${esc(u.email)})?`
      : `Apakah Anda yakin ingin mengaktifkan kembali akun <strong>${esc(u.name)}</strong> (${esc(u.email)})?`;

    const noteEl = document.getElementById('statusModalNote');
    const confirmBtn = document.getElementById('statusConfirm');

    if (isDeactivating) {
      noteEl.className = 'px-3 py-2 rounded text-[11px] leading-relaxed es-badge-amber';
      noteEl.textContent = 'Akun yang dinonaktifkan tidak dapat login kembali dan seluruh sesi/token aktif akun tersebut akan langsung dicabut.';
      confirmBtn.className = 'px-3.5 py-1.5 rounded text-xs font-semibold bg-[#A32A29] text-white disabled:opacity-50';
      confirmBtn.textContent = 'Ya, Nonaktifkan';
    } else {
      noteEl.className = 'px-3 py-2 rounded text-[11px] leading-relaxed es-badge-green';
      noteEl.textContent = 'Setelah diaktifkan, pengguna dapat login dan mengakses fitur sesuai role-nya.';
      confirmBtn.className = 'px-3.5 py-1.5 rounded text-xs font-semibold bg-[#1B6B56] text-white disabled:opacity-50';
      confirmBtn.textContent = 'Ya, Aktifkan';
    }

    document.getElementById('statusModal').classList.remove('hidden');
  }
  function closeStatusModal() {
    statusTarget = null;
    document.getElementById('statusModal').classList.add('hidden');
  }

  document.getElementById('statusConfirm').addEventListener('click', async () => {
    if (!statusTarget) return;
    const { user, nextStatus } = statusTarget;
    const btn = document.getElementById('statusConfirm');
    btn.disabled = true;

    try {
      const res = await window.ESApi.request(`/users/${user.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      updateTraceBadges(res);
      closeStatusModal();
      window.ESLayout.showToast(res.data?.message || 'Status akun diperbarui.');
      await loadUsers();
    } catch (err) {
      closeStatusModal();
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      showError(extractError(err, 'Gagal mengubah status akun.'));
    } finally {
      btn.disabled = false;
    }
  });

  // Event bindings
  document.getElementById('btnAddUser').addEventListener('click', openAddModal);
  document.getElementById('addModalClose').addEventListener('click', closeAddModal);
  document.getElementById('addModalCancel').addEventListener('click', closeAddModal);
  document.getElementById('editModalClose').addEventListener('click', closeEditModal);
  document.getElementById('editModalCancel').addEventListener('click', closeEditModal);
  document.getElementById('passwordModalClose').addEventListener('click', closePasswordModal);
  document.getElementById('passwordModalCancel').addEventListener('click', closePasswordModal);
  document.getElementById('statusModalClose').addEventListener('click', closeStatusModal);
  document.getElementById('statusCancel').addEventListener('click', closeStatusModal);

  ['addUserModal', 'editUserModal', 'passwordModal', 'statusModal'].forEach((modalId) => {
    document.getElementById(modalId).addEventListener('click', (e) => {
      if (e.target.id === modalId) {
        document.getElementById(modalId).classList.add('hidden');
      }
    });
  });

  document.getElementById('searchInput').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadUsers, 280);
  });

  document.getElementById('btnRefresh').addEventListener('click', () => {
    loadUsers();
    window.ESLayout.showToast('Daftar akun pengguna dimuat ulang.');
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
  loadUsers();
  loadAlertsCount();
})();

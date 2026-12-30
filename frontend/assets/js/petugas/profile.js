(function () {
  const session = window.ESAuth.requireRole('PETUGAS', '../auth/login.html');
  if (!session) return;

  let currentAlertCount = 0;

  function formatDateTime(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '-';
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function updateTraceBadges(res) {
    if (!res) return;
    document.getElementById('servedByBadge').textContent = `Node: ${res.servedBy}`;
    document.getElementById('cidBadge').textContent = `CID: ${res.correlationId}`;
  }

  function showBox(id, msg) {
    const el = document.getElementById(id);
    if (!el) return;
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

  function renderProfile(user) {
    const isActive = user.status === 'ACTIVE';
    document.getElementById('profileAvatar').textContent = window.ESLayout.initials(user.name);
    document.getElementById('profileNameDisplay').textContent = user.name || '-';
    document.getElementById('profileEmailDisplay').textContent = user.email || '-';
    document.getElementById('profileNipDisplay').textContent = user.nip || '-';
    document.getElementById('profileLastLogin').textContent = formatDateTime(user.last_login_at);
    document.getElementById('profileSessions').textContent = `${user.active_sessions_count ?? 1} Sesi`;
    document.getElementById('profileCreatedAt').textContent = formatDateTime(user.created_at);

    document.getElementById('profileRoleBadge').textContent = user.role || 'PETUGAS';
    const statusEl = document.getElementById('profileStatusBadge');
    statusEl.textContent = isActive ? 'AKTIF' : 'NONAKTIF';
    statusEl.className = `px-2 py-0.5 rounded text-[11px] font-semibold ${isActive ? 'es-badge-green' : 'es-badge-red'}`;

    document.getElementById('pName').value = user.name || '';
    document.getElementById('pEmail').value = user.email || '';
    document.getElementById('pNip').value = user.nip || '';
    document.getElementById('pRole').value = user.role || 'PETUGAS';

    window.ESLayout.renderSidebar({
      role: 'PETUGAS',
      user,
      activeId: 'profile',
      alertCount: currentAlertCount,
    });
  }

  async function loadAlertsCount() {
    try {
      const res = await window.ESApi.request('/stocks?filter=low');
      currentAlertCount = res.data?.summary?.low_count ?? 0;
      const current = window.ESAuth.getSession();
      if (current) {
        window.ESLayout.renderSidebar({
          role: 'PETUGAS',
          user: current.user,
          activeId: 'profile',
          alertCount: currentAlertCount,
        });
      }
    } catch {
      // Abaikan jika gagal memuat badge alert.
    }
  }

  async function loadProfile() {
    showBox('profileError', '');
    try {
      const res = await window.ESApi.request('/profile');
      const user = res.data?.data;
      updateTraceBadges(res);
      if (user) {
        renderProfile(user);
        window.ESAuth.saveSession(session.token, {
          id: user.id,
          nip: user.nip,
          name: user.name,
          email: user.email,
          role: user.role,
          status: user.status,
          last_login_at: user.last_login_at,
        });
      }
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      showBox('profileError', `Gagal memuat profil petugas: ${err.message} (Pastikan Gateway :8080 & Auth Service :8000 aktif.)`);
    }
  }

  document.getElementById('profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    showBox('profileFormError', '');
    showBox('profileFormSuccess', '');

    const payload = {
      name: document.getElementById('pName').value.trim(),
      email: document.getElementById('pEmail').value.trim(),
      nip: document.getElementById('pNip').value.trim() || null,
    };

    if (!payload.name) {
      return showBox('profileFormError', 'Nama lengkap wajib diisi.');
    }
    if (!payload.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
      return showBox('profileFormError', 'Format alamat email tidak valid.');
    }

    const btn = document.getElementById('btnSaveProfile');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';

    try {
      const res = await window.ESApi.request('/profile', { method: 'PUT', body: payload });
      const user = res.data?.data;
      updateTraceBadges(res);
      if (user) {
        renderProfile(user);
        window.ESAuth.saveSession(session.token, {
          id: user.id,
          nip: user.nip,
          name: user.name,
          email: user.email,
          role: user.role,
          status: user.status,
          last_login_at: user.last_login_at,
        });
      }
      const msg = res.data?.message || 'Profil berhasil diperbarui.';
      showBox('profileFormSuccess', msg);
      window.ESLayout.showToast(msg);
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      showBox('profileFormError', extractError(err, 'Gagal memperbarui profil.'));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Simpan Profil';
    }
  });

  document.getElementById('passwordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    showBox('passwordFormError', '');
    showBox('passwordFormSuccess', '');

    const payload = {
      current_password: document.getElementById('currentPassword').value,
      password: document.getElementById('newPassword').value,
      password_confirmation: document.getElementById('newPasswordConfirm').value,
    };

    if (!payload.current_password) {
      return showBox('passwordFormError', 'Kata sandi saat ini wajib diisi.');
    }
    if (!payload.password || payload.password.length < 8) {
      return showBox('passwordFormError', 'Kata sandi baru minimal 8 karakter.');
    }
    if (payload.password !== payload.password_confirmation) {
      return showBox('passwordFormError', 'Konfirmasi kata sandi baru tidak sama.');
    }

    const btn = document.getElementById('btnSavePassword');
    btn.disabled = true;
    btn.textContent = 'Memperbarui...';

    try {
      const res = await window.ESApi.request('/profile/password', { method: 'PATCH', body: payload });
      updateTraceBadges(res);
      document.getElementById('passwordForm').reset();
      const msg = res.data?.message || 'Password berhasil diperbarui.';
      showBox('passwordFormSuccess', msg);
      window.ESLayout.showToast(msg);
      await loadProfile();
    } catch (err) {
      if (err.status === 401) {
        window.ESAuth.clearSession();
        window.location.replace('../auth/login.html');
        return;
      }
      showBox('passwordFormError', extractError(err, 'Gagal memperbarui kata sandi.'));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Perbarui Password';
    }
  });

  document.getElementById('btnRefresh').addEventListener('click', () => {
    loadProfile();
    window.ESLayout.showToast('Data profil dimuat ulang.');
  });
  document.getElementById('menuToggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('hidden');
    document.getElementById('sidebarBackdrop').classList.toggle('hidden');
  });
  document.getElementById('sidebarBackdrop').addEventListener('click', () => {
    document.getElementById('sidebar').classList.add('hidden');
    document.getElementById('sidebarBackdrop').classList.add('hidden');
  });

  window.ESLayout.renderSidebar({
    role: 'PETUGAS',
    user: session.user,
    activeId: 'profile',
    alertCount: 0,
  });

  loadProfile();
  loadAlertsCount();
})();

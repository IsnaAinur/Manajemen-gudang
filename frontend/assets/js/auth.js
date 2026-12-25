window.ESAuth = (function () {
  const TOKEN_KEY = () => (window.ES_CONFIG?.TOKEN_STORAGE_KEY) || 'es_access_token';
  const USER_KEY = () => (window.ES_CONFIG?.USER_STORAGE_KEY) || 'es_current_user';

  function getSession() {
    const token = localStorage.getItem(TOKEN_KEY());
    const rawUser = localStorage.getItem(USER_KEY());
    if (!token || !rawUser) return null;
    try {
      const user = JSON.parse(rawUser);
      return { token, user };
    } catch {
      clearSession();
      return null;
    }
  }

  function saveSession(token, user) {
    localStorage.setItem(TOKEN_KEY(), token);
    localStorage.setItem(USER_KEY(), JSON.stringify(user));
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY());
    localStorage.removeItem(USER_KEY());
  }

  function requireRole(expectedRole, loginPath = '../auth/login.html') {
    const session = getSession();
    if (!session) {
      window.location.replace(loginPath);
      return null;
    }
    if (expectedRole && String(session.user.role).toUpperCase() !== expectedRole.toUpperCase()) {
      const target = session.user.role === 'ADMIN'
        ? '../admin/dashboard.html'
        : '../petugas/dashboard.html';
      window.location.replace(target);
      return null;
    }
    return session;
  }

  async function logout(loginPath = '../auth/login.html') {
    try {
      await window.ESApi.request('/auth/logout', { method: 'POST' });
    } catch {
      // Tetap hapus sesi lokal meski service auth tidak terjangkau.
    }
    clearSession();
    window.location.replace(loginPath);
  }

  return { getSession, saveSession, clearSession, requireRole, logout };
})();

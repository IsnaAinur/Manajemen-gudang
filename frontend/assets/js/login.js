(function () {
  const existing = window.ESAuth.getSession();
  if (existing) {
    window.location.replace(
      existing.user.role === 'ADMIN' ? '../admin/dashboard.html' : '../petugas/dashboard.html'
    );
    return;
  }

  const form = document.getElementById('loginForm');
  const emailInput = document.getElementById('email');
  const passInput = document.getElementById('password');
  const errorBox = document.getElementById('loginError');
  const submitBtn = document.getElementById('btnSubmit');

  document.querySelectorAll('.demo-fill').forEach(btn => {
    btn.addEventListener('click', () => {
      emailInput.value = btn.dataset.email;
      passInput.value = btn.dataset.pass;
      errorBox.classList.add('hidden');
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.classList.add('hidden');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Memverifikasi...';

    try {
      const res = await window.ESApi.request('/auth/login', {
        method: 'POST',
        body: {
          email: emailInput.value.trim(),
          password: passInput.value,
        },
      });

      const { token, user } = res.data;
      window.ESAuth.saveSession(token, user);

      if (user.role === 'ADMIN') {
        window.location.replace('../admin/dashboard.html');
      } else {
        window.location.replace('../petugas/dashboard.html');
      }
    } catch (err) {
      errorBox.textContent = err.message || 'Gagal terhubung ke API Gateway (:8080).';
      errorBox.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Masuk ke Dashboard';
    }
  });
})();

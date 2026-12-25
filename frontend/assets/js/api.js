window.ESApi = (function () {
  function generateCorrelationId() {
    if (window.crypto && crypto.randomUUID) {
      return 'cid-' + crypto.randomUUID().slice(0, 12);
    }
    return 'cid-' + Math.random().toString(36).slice(2, 14);
  }

  async function request(path, options = {}) {
    const base = window.ES_CONFIG.API_BASE_URL.replace(/\/$/, '');
    const url = path.startsWith('http') ? path : `${base}${path}`;
    const token = localStorage.getItem(window.ES_CONFIG.TOKEN_STORAGE_KEY);
    const correlationId = options.correlationId || generateCorrelationId();

    const headers = Object.assign({
      'Accept': 'application/json',
      'X-Correlation-ID': correlationId,
    }, options.headers || {});

    if (options.body && !(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: options.body
        ? (typeof options.body === 'string' ? options.body : JSON.stringify(options.body))
        : undefined,
    });

    const servedBy = res.headers.get('X-Served-By') || '-';
    const respCid = res.headers.get('X-Correlation-ID') || correlationId;
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const err = new Error(data.message || `HTTP ${res.status}`);
      err.status = res.status;
      err.data = data;
      err.servedBy = servedBy;
      err.correlationId = respCid;
      throw err;
    }

    return { data, status: res.status, servedBy, correlationId: respCid };
  }

  return { request, generateCorrelationId };
})();

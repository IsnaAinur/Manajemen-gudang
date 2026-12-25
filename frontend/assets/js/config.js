window.ES_CONFIG = {
  // Seluruh request WAJIB melewati API Gateway (:8080), bukan port service langsung.
  API_BASE_URL: 'http://127.0.0.1:8080/api/v1',
  TOKEN_STORAGE_KEY: 'es_access_token',
  USER_STORAGE_KEY: 'es_current_user',
};

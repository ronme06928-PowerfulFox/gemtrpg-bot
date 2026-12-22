(function () {
  async function request(path, method = 'GET', body) {
    const options = { method };
    if (body !== undefined) {
      options.headers = { 'Content-Type': 'application/json' };
      options.body = window.CatalogJson.stringify(body,0);
    }
    const response = await fetchWithSession(path, options);
    const data = await response.text().then(window.CatalogJson.parse).catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || `読み込み・保存に失敗しました（${response.status}）`);
      error.status = response.status;
      error.errors = data.errors || {};
      throw error;
    }
    return data;
  }
  const catalog = kind => `/api/catalog/${encodeURIComponent(kind)}`;
  const draft = id => `/api/catalog/drafts/${encodeURIComponent(id)}`;
  const effectRequests = '/api/catalog/effect_requests';
  window.CatalogApi = {
    request,
    effectRequests: () => request(effectRequests),
    createEffectRequest: fields => request(effectRequests, 'POST', fields),
    updateEffectRequest: (id, fields) => request(effectRequests + '/' + id, 'PATCH', fields),
    withdrawEffectRequest: id => request(effectRequests + '/' + id, 'DELETE'),
    reviewEffectRequest: (id, fields) => request(effectRequests + '/' + id + '/review', 'POST', fields),
    changeSets: () => request('/api/catalog/changes'),
    previewChanges: changes => request('/api/catalog/changes/preview', 'POST', {package:changes}),
    confirmChanges: changes => request('/api/catalog/changes/confirm', 'POST', {package:changes}),
    undoChanges: id => request(`/api/catalog/changes/${id}/undo`, 'POST'),
    overview: () => request('/api/catalog/overview'),
    user: () => request('/api/get_session_user'),
    bulk: (kind, fields) => request(`${catalog(kind)}/bulk`, 'POST', fields),
    list: kind => request(catalog(kind)),
    inspect: (kind, payload, entry_id, id_prefix) => request(`${catalog(kind)}/inspect`, 'POST', {payload, entry_id, id_prefix}),
    history: (kind, id) => request(`${catalog(kind)}/${encodeURIComponent(id)}/history`),
    references: (kind, id) => request(`${catalog(kind)}/${encodeURIComponent(id)}/references`),
    nextId: (kind, prefix) => request(`${catalog(kind)}/next_id${prefix ? `?prefix=${encodeURIComponent(prefix)}` : ''}`),
    create: (kind, target, prefix) => request(`${catalog(kind)}/drafts`, 'POST', target ? { target_id: target } : prefix ? { id_prefix: prefix } : {}),
    powerPreview: (payload, params) => request('/api/catalog/skill/power_preview', 'POST', {payload, params}),
    textReferences: () => request('/api/catalog/skill/text_references'),
    effectSchemas: () => request('/api/effect_schemas'),
    save: (id, payload) => request(draft(id), 'PUT', { payload }),
    submit: id => request(`${draft(id)}/submit`, 'POST'),
    withdraw: id => request(draft(id), 'DELETE'),
    approve: (id, entryId) => request(`${draft(id)}/approve`, 'POST', entryId ? { entry_id: entryId } : {}),
    reject: (id, reason) => request(`${draft(id)}/reject`, 'POST', { reason }),
    deprecate: (kind, id, deprecated) => request(`${catalog(kind)}/${encodeURIComponent(id)}/deprecate`, 'POST', { deprecated }),
    restore: (kind, id, revision) => request(`${catalog(kind)}/${encodeURIComponent(id)}/restore`, 'POST', { revision }),
  };
})();

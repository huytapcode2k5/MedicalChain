export async function api(path, method = 'GET', body) {
  const token = localStorage.getItem('token');
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({ message: 'Không kết nối được máy chủ' }));
  if (!res.ok) throw Object.assign(new Error(json.message), { status: res.status });
  return json;
}

export async function apiForm(path, form) {
  const token = localStorage.getItem('token');
  const res = await fetch('/api' + path, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  const json = await res.json().catch(() => ({ message: 'Không kết nối được máy chủ' }));
  if (!res.ok) throw Object.assign(new Error(json.message), { status: res.status });
  return json;
}

async function request(path, options) {
  let response;
  try {
    response = await fetch(`/api${path}`, options);
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  if (response.status === 204) return null;
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error || 'Something went wrong. Please try again.'), { status: response.status });
  return body;
}

export const listChats = () => request('/chats');
export const openChat = (id) => request(`/chats/${id}`);
export const deleteChat = (id) => request(`/chats/${id}`, { method: 'DELETE' });

const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const sendMessage = (id, text) => request(`/chats/${id ?? 'new'}/messages`, json('POST', { text }));
export const sendProfile = (id, profile) => request(`/chats/${id ?? 'new'}/profile`, json('POST', profile));
export function sendResume(id, file) {
  const body = new FormData();
  body.append('resume', file);
  return request(`/chats/${id ?? 'new'}/resume`, { method: 'POST', body });
}
export const rate = (id, messageId, rating) => request(`/chats/${id}/messages/${messageId}/rating`, json('PUT', { rating }));
export const deleteProfile = () => request('/profile', { method: 'DELETE' });

export const logIn = (password) => request('/dashboard/login', json('POST', { password }));
export const getDashboard = (days) => request(`/dashboard?days=${days}`);
export const getConversation = (id) => request(`/dashboard/chats/${id}`);

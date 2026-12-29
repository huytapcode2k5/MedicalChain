export const formatTime = (v) => (v ? new Date(v).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
export const shortHash = (h) => (h ? `${h.slice(0, 8)}…${h.slice(-6)}` : '');

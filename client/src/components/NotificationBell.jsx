import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from '../api/client';
import { IconBell } from './Icons';

function formatTime(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  });
}

export default function NotificationBell() {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    const socket = io({ auth: { token: localStorage.getItem('token') } });
    socket.on('connect', () =>
      api('/notifications')
        .then((r) => setItems(r.data))
        .catch(console.error)
    );
    socket.on('notification:new', (n) => {
      setItems((list) => [n, ...list]);
      window.dispatchEvent(new Event('app:notification'));
    });
    return () => socket.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const unread = items.filter((n) => !n.isRead).length;

  const read = async (id, isRead) => {
    if (isRead) return;
    try {
      await api(`/notifications/${id}/read`, 'PATCH');
      setItems((list) => list.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="notif-wrap" ref={wrapRef}>
      <button
        type="button"
        className="btn btn-ghost btn-icon notif-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-label="Thông báo"
        aria-expanded={open}
      >
        <IconBell />
        {unread > 0 && <span className="notif-count">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="notif-panel">
          <div className="notif-panel-head">
            <span className="notif-panel-title">Thông báo</span>
            <span className="notif-panel-meta">{unread} chưa đọc</span>
          </div>
          <div className="notif-list">
            {items.length === 0 ? (
              <div className="empty-state">
                <IconBell />
                <span>Chưa có thông báo mới</span>
              </div>
            ) : (
              items.map((n) => (
                <button
                  type="button"
                  key={n.id}
                  onClick={() => read(n.id, n.isRead)}
                  className={`notif-item${n.isRead ? '' : ' unread'}`}
                >
                  <span className={`notif-dot${n.isRead ? ' read' : ''}`} />
                  <span className="notif-body">
                    <span className="notif-msg">{n.message}</span>
                    {n.createdAt && (
                      <span className="notif-time">{formatTime(n.createdAt)}</span>
                    )}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

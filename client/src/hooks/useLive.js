import { useEffect } from 'react';
// Gọi lại fn khi có thông báo realtime mới (NotificationBell phát sự kiện này)
export function useLive(fn) {
  useEffect(() => {
    window.addEventListener('app:notification', fn);
    return () => window.removeEventListener('app:notification', fn);
  });
}

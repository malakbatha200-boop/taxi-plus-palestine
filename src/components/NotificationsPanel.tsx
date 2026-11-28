import React from 'react';
import { Bell, Check } from 'lucide-react';
import { AppNotification, formatTimestampAr } from '../types/domain';
import { notificationRepository } from '../repositories/notificationRepository';

interface NotificationsPanelProps {
  notifications: AppNotification[];
}

export const NotificationsPanel: React.FC<NotificationsPanelProps> = ({ notifications }) => {
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-[#9A6F10]" />
          <h3 className="text-base font-bold text-[#0B1D3A]">الإشعارات</h3>
        </div>
        <span className="text-xs text-slate-500 font-mono-num">
          {unreadCount > 0 ? `${unreadCount} غير مقروء` : 'لا توجد إشعارات جديدة'}
        </span>
      </div>

      {notifications.length === 0 ? (
        <p className="text-sm text-slate-500 py-4 text-center">
          لا توجد إشعارات بعد.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
          {notifications.map((n) => (
            <li
              key={n.id}
              className={`py-3 flex items-start justify-between gap-3 transition-colors ${
                n.isRead ? 'opacity-75' : 'bg-[#FBF6E8]/80 -mx-2 px-2.5 rounded-lg'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="text-sm font-semibold text-[#0B1D3A]">{n.title}</div>
                <p className="text-xs text-slate-600 leading-relaxed">{n.body}</p>
                <div className="text-[11px] text-slate-400 font-mono-num">
                  {formatTimestampAr(n.createdAt)}
                </div>
              </div>
              {!n.isRead && (
                <button
                  type="button"
                  onClick={() => notificationRepository.markAsRead(n.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs font-semibold text-[#0B1D3A] bg-white border border-[#E5CF93] hover:bg-[#F5EBD0] rounded-lg shrink-0 transition-colors"
                  title="تحديد كمقروء"
                >
                  <Check className="w-3.5 h-3.5 text-[#9A6F10]" />
                  مقروء
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

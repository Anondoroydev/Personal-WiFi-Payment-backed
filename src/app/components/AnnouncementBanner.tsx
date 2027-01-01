import { useState, useEffect, useCallback, useRef, type CSSProperties } from 'react';
import { api } from '../services/api';
import { subscribeToRealtimeEvents } from '../utils/events';
import { toast } from 'sonner';

interface Announcement {
  id: string;
  title: string;
  message?: string;
  content?: string;
  type: 'info' | 'warning' | 'success' | 'error';
  isActive: boolean | string;
  createdAt: string;
}

export function AnnouncementBanner() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const loadFailed = useRef(false);
  const requestInProgress = useRef(false);

  const loadAnnouncements = useCallback(async () => {
    if (requestInProgress.current) return;
    requestInProgress.current = true;
    try {
      const data = await api.getAnnouncements();
      const active = data.announcements.filter(
        (announcement: Announcement) =>
          announcement.isActive === true ||
          announcement.isActive === 'true',
      );
      setAnnouncements(active);
      loadFailed.current = false;
    } catch (error) {
      if (!loadFailed.current) {
        toast.error(error instanceof Error ? error.message : 'ঘোষণা লোড করা যায়নি।');
        loadFailed.current = true;
      }
    } finally {
      requestInProgress.current = false;
    }
  }, []);

  useEffect(() => {
    loadAnnouncements();

    // Instant real-time listener across tabs and windows
    const unsubscribe = subscribeToRealtimeEvents('announcements', loadAnnouncements);

    // Refresh announcements every minute while the page is active.
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') loadAnnouncements();
    }, 60000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') loadAnnouncements();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      unsubscribe();
    };
  }, [loadAnnouncements]);

  if (announcements.length === 0) return null;

  const tickerText = announcements
    .map((announcement) => `${announcement.title}: ${announcement.message || announcement.content || ''}`)
    .join('  •  ');
  const tickerDuration = `${Math.max(30, tickerText.length * 0.18)}s`;

  return (
    <div className="z-50 w-full border-b border-pink-500/20 bg-gradient-to-r from-purple-900 via-purple-800 to-pink-900 text-white shadow-lg">
      <div role="region" aria-label="ঘোষণা" className="flex items-center gap-3 px-3 py-3 sm:px-4">
        <span aria-hidden="true" className="shrink-0 text-lg">📢</span>
        <div className="min-w-0 flex-1 overflow-hidden">
          <p className="sr-only">{tickerText}</p>
          <div
            aria-hidden="true"
            className="notice-ticker-track"
            style={{ '--notice-ticker-duration': tickerDuration } as CSSProperties}
          >
            <span className="notice-ticker-item">{tickerText}</span>
            <span className="notice-ticker-item">{tickerText}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
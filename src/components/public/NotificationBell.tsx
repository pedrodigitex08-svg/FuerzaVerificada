"use client";

import { useState, useEffect, useRef, useCallback, useId } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  ShieldCheck,
  UserPlus,
  Briefcase,
  FileCheck2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { NotificationItem, NotificationType } from "@/types/database";

interface NotificationBellProps {
  userId: string;
}

function formatRelativeTime(dateString: string): string {
  const timestamp = new Date(dateString).getTime();
  if (Number.isNaN(timestamp)) {
    return "Hace unos segundos";
  }

  const diffSeconds = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSeconds < 60) {
    return "Hace unos segundos";
  }

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `Hace ${diffMinutes} min`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `Hace ${diffHours} h`;
  }

  const diffDays = Math.floor(diffHours / 24);
  return `Hace ${diffDays} d`;
}

function getNotificationIconConfig(type: NotificationType) {
  switch (type) {
    case "verification":
      return {
        Icon: ShieldCheck,
        containerClass: "bg-emerald-50 text-emerald-700 border-emerald-200/70",
      };
    case "application_new":
      return {
        Icon: UserPlus,
        containerClass: "bg-[#EAF3FA] text-[#005DA4] border-[#005DA4]/15",
      };
    case "application_status":
      return {
        Icon: Briefcase,
        containerClass: "bg-[#EAF3FA] text-[#0B3B70] border-[#0B3B70]/15",
      };
    case "study_status":
      return {
        Icon: FileCheck2,
        containerClass: "bg-amber-50 text-amber-700 border-amber-200/70",
      };
    case "system":
    default:
      return {
        Icon: Bell,
        containerClass: "bg-slate-100 text-slate-600 border-slate-200/80",
      };
  }
}

export function NotificationBell({ userId }: NotificationBellProps) {
  const router = useRouter();
  const rawInstanceId = useId();
  const channelSuffix = rawInstanceId.replace(/[^a-zA-Z0-9_-]/g, "");

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isMarkingAll, setIsMarkingAll] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!userId) return;

    let isMounted = true;
    const supabase = createClient();

    async function loadNotifications() {
      try {
        const { data, error } = await supabase
          .from("notifications")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(20);

        if (!error && Array.isArray(data) && isMounted) {
          setNotifications(data as NotificationItem[]);
        }
      } catch {
        // Manejo silencioso para evitar rupturas en el Navbar
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadNotifications();

    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      channel = supabase
        .channel(`notifications-${userId}-${channelSuffix}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${userId}`,
          },
          (payload) => {
            if (!isMounted) return;

            if (payload.eventType === "INSERT" && payload.new) {
              const inserted = payload.new as NotificationItem;
              setNotifications((prev) => {
                const withoutDuplicate = prev.filter(
                  (item) => item.id !== inserted.id
                );
                return [inserted, ...withoutDuplicate].slice(0, 20);
              });
            } else if (payload.eventType === "UPDATE" && payload.new) {
              const updated = payload.new as NotificationItem;
              setNotifications((prev) =>
                prev.map((item) => (item.id === updated.id ? updated : item))
              );
            } else if (payload.eventType === "DELETE" && payload.old) {
              const deletedId = (payload.old as { id?: string }).id;
              if (deletedId) {
                setNotifications((prev) =>
                  prev.filter((item) => item.id !== deletedId)
                );
              }
            }
          }
        )
        .subscribe();
    } catch {
      // Manejo silencioso si el canal Realtime no se puede inicializar
    }

    return () => {
      isMounted = false;
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [userId, channelSuffix]);

  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const unreadCount = notifications.reduce(
    (count, item) => (item.is_read ? count : count + 1),
    0
  );

  const handleMarkAllAsRead = useCallback(async () => {
    if (unreadCount === 0 || isMarkingAll) return;

    setIsMarkingAll(true);
    setNotifications((prev) =>
      prev.map((item) => (item.is_read ? item : { ...item, is_read: true }))
    );

    try {
      const supabase = createClient();
      await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("user_id", userId)
        .eq("is_read", false);
    } catch {
      // Manejo silencioso
    } finally {
      setIsMarkingAll(false);
    }
  }, [unreadCount, isMarkingAll, userId]);

  const handleNotificationClick = useCallback(
    async (item: NotificationItem) => {
      setIsOpen(false);

      if (!item.is_read) {
        setNotifications((prev) =>
          prev.map((entry) =>
            entry.id === item.id ? { ...entry, is_read: true } : entry
          )
        );

        try {
          const supabase = createClient();
          await supabase
            .from("notifications")
            .update({ is_read: true })
            .eq("id", item.id);
        } catch {
          // Manejo silencioso
        }
      }

      if (item.link) {
        router.push(item.link);
      }
    },
    [router]
  );

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="Notificaciones"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className="relative min-w-[36px] min-h-[36px] w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-700 hover:text-[#0B3B70] flex items-center justify-center transition-colors focus:outline-none focus:ring-2 focus:ring-[#005DA4]/30"
      >
        <Bell className="w-5 h-5" strokeWidth={1.75} />
        {unreadCount > 0 && (
          <span
            className="absolute -top-1 -right-1 bg-rose-600 text-white text-[10px] font-semibold rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center leading-none shadow-sm"
            aria-label={`${unreadCount} notificaciones sin leer`}
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Centro de notificaciones"
          className="fixed inset-x-3 top-16 z-50 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg max-h-[75vh] flex flex-col overflow-hidden"
        >
          {/* Cabecera */}
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-white shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">
                Notificaciones
              </h2>
              {unreadCount > 0 && (
                <span className="text-xs font-medium text-slate-500">
                  {unreadCount} sin leer
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllAsRead}
                disabled={isMarkingAll}
                className="text-xs font-medium text-[#005DA4] hover:text-[#0B3B70] transition-colors disabled:opacity-50 shrink-0"
              >
                Marcar todas como leídas
              </button>
            )}
          </div>

          {/* Lista o Estado Vacío */}
          {isLoading && notifications.length === 0 ? (
            <div className="px-6 py-8 text-center text-xs text-slate-500">
              Cargando notificaciones...
            </div>
          ) : notifications.length === 0 ? (
            <div className="px-6 py-10 flex flex-col items-center justify-center text-center">
              <div className="w-11 h-11 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-center mb-3">
                <Bell className="w-6 h-6 text-slate-300" strokeWidth={1.75} />
              </div>
              <p className="text-sm font-medium text-slate-700">
                No tienes notificaciones por ahora
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Aquí recibirás avisos de tus procesos, vacantes y verificaciones.
              </p>
            </div>
          ) : (
            <ul className="overflow-y-auto divide-y divide-slate-100">
              {notifications.map((item) => {
                const { Icon, containerClass } = getNotificationIconConfig(
                  item.type
                );

                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleNotificationClick(item)}
                      className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors hover:bg-slate-50 ${
                        !item.is_read ? "bg-slate-50/80" : "bg-white"
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${containerClass}`}
                      >
                        <Icon className="w-4 h-4" strokeWidth={1.75} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium text-slate-900 leading-snug">
                            {item.title}
                          </p>
                          {!item.is_read && (
                            <span
                              className="w-2 h-2 rounded-full bg-[#005DA4] shrink-0 mt-1.5"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <p className="text-xs text-slate-600 line-clamp-2 mt-0.5 leading-relaxed">
                          {item.message}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">
                          {formatRelativeTime(item.created_at)}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

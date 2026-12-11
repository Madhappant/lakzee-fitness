/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";
import { resolveMediaUrl } from "@/lib/api/config";

import { ThemeToggle } from "@/components/ThemeToggle";
import { NotificationDropdown } from "@/components/NotificationDropdown";
import { useState, useEffect, useSyncExternalStore } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useQueryClient } from "@tanstack/react-query";
import { logoutUser } from "@/lib/api/auth";
import { clearPersistedQueryCache } from "@/lib/query-persistence";
import { fetchMyProfile, fetchMyAttendance, fetchMyWorkoutRoutine, fetchMyDietPlan, fetchMySubscriptions } from "@/lib/api/portal";
import { 
  LayoutDashboard, 
  CalendarCheck, 
  LogOut,
  Dumbbell,
  Menu,
  UserCircle,
  Utensils,
  CreditCard,
  X
} from "lucide-react";

const NAV_ITEMS = [
  { name: "Dashboard", href: "/member/dashboard", icon: LayoutDashboard },
  { name: "Subscriptions", href: "/member/subscriptions", icon: CreditCard },
  { name: "Attendance", href: "/member/attendance", icon: CalendarCheck },
  { name: "Diet Plan", href: "/member/diet", icon: Utensils },
  { name: "Workout Routine", href: "/member/workout", icon: Dumbbell },
  { name: "Profile", href: "/member/profile", icon: UserCircle },
];

const MOBILE_TAB_ITEMS = [
  { name: "Home", href: "/member/dashboard", icon: LayoutDashboard },
  { name: "Workouts", href: "/member/workout", icon: Dumbbell },
  { name: "Diet", href: "/member/diet", icon: Utensils },
  { name: "Plans", href: "/member/subscriptions", icon: CreditCard },
];

const sidebarGroups = [
  {
    title: "Menu",
    items: NAV_ITEMS,
  },
];

const emptySubscribe = () => () => {};

interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  memberProfile?: any;
}

export default function MemberLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  
  const isClient = useSyncExternalStore(emptySubscribe, () => true, () => false);

  const [prevPath, setPrevPath] = useState(pathname);
  if (pathname !== prevPath) {
    setIsMobileMenuOpen(false);
    setPrevPath(pathname);
  }
  
  let user: User | null = null;
  if (isClient) {
    try {
      const item = localStorage.getItem("lakzee_user");
      user = item ? (JSON.parse(item) as User) : null;
    } catch {
      user = null;
    }
  }

  useEffect(() => {
    if (!isClient) return;
    const token = localStorage.getItem("lakzee_token");
    const userStr = localStorage.getItem("lakzee_user");
    
    if (!token || !userStr) {
      router.push("/login");
      return;
    }

    try {
      const userData = JSON.parse(userStr);
      if (userData.role !== 'MEMBER') {
        router.push("/admin/dashboard");
      }
    } catch {
      router.push("/login");
    }
  }, [router, isClient]);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isMobileMenuOpen]);

  const queryClient = useQueryClient();

  const handleLogout = async () => {
    clearPersistedQueryCache();
    queryClient.clear();
    await logoutUser();
    router.push("/login");
  };

  const handlePrefetch = (href: string) => {
    try {
      if (href === "/member/dashboard") {
        queryClient.prefetchQuery({ queryKey: ["myProfile"], queryFn: fetchMyProfile });
        queryClient.prefetchQuery({ queryKey: ["myAttendance"], queryFn: fetchMyAttendance });
      } else if (href === "/member/workout") {
        queryClient.prefetchQuery({ queryKey: ["myWorkoutRoutine"], queryFn: fetchMyWorkoutRoutine });
      } else if (href === "/member/diet") {
        queryClient.prefetchQuery({ queryKey: ["myDietPlan"], queryFn: fetchMyDietPlan });
      } else if (href === "/member/subscriptions") {
        queryClient.prefetchQuery({ queryKey: ["mySubscriptions"], queryFn: fetchMySubscriptions });
      }
    } catch {
      // Ignore prefetch errors
    }
  };

  if (!isClient || !user) return null;

  return (
    <div className="min-h-screen bg-transparent text-foreground relative transition-colors duration-200 theme-adaptive">
      {/* Mobile Backdrop */}
      {isMobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-background/60 backdrop-blur-sm z-40 md:hidden transition-opacity duration-200"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        aria-label="Member Navigation"
        className={`fixed inset-y-0 left-0 z-50 w-64 shrink-0 apple-glass-elevated border-r border-border rounded-none flex flex-col transition-transform duration-300 ease-[var(--ease-drawer)] safe-top safe-bottom ${
          isMobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        } md:translate-x-0`}
      >
        <div className="h-20 flex items-center justify-between px-4 sm:px-6 border-b border-border shrink-0">
          <Link href="/member/dashboard" className="flex items-center gap-3 group focus-gold rounded-xl p-1">
            <Image 
              src="/logo.jpg" 
              alt="Lakzee Fitness Member Logo" 
              width={40}
              height={40}
              priority
              className="w-10 h-10 object-cover rounded-full bg-white [@media(hover:hover)]:group-hover:scale-105 transition-transform" 
            />
            <span className="text-xl font-bold tracking-tight">LAKZEE</span>
          </Link>
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(false)}
            className="md:hidden touch-target text-muted-foreground hover:text-foreground rounded-xl focus-gold"
            aria-label="Close mobile navigation menu"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-6 px-4 space-y-2 custom-scrollbar">
          {sidebarGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-2 px-4">
                {group.title}
              </p>
              {group.items.map((link) => {
                const isActive = pathname === link.href || pathname.startsWith(link.href + "/");
                const Icon = link.icon;
                
                return (
                <Link
                  key={link.name}
                  href={link.href}
                  onMouseEnter={() => handlePrefetch(link.href)}
                  onTouchStart={() => handlePrefetch(link.href)}
                  className={`flex items-center gap-3 px-4 min-h-[44px] rounded-xl transition-surface text-sm focus-gold ${
                    isActive 
                      ? "bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold gold-glow-sm" 
                      : "text-muted-foreground hover:text-foreground hover:bg-secondary/80 active:scale-[0.98]"
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span className="font-medium tracking-tight">{link.name}</span>
                </Link>
              );
            })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-border shrink-0">
          <button 
            onClick={handleLogout}
            className="flex items-center gap-3 px-4 min-h-[44px] w-full rounded-xl text-muted-foreground hover:text-foreground hover:bg-secondary/80 border border-transparent hover:border-border active:scale-[0.98] transition-colors text-sm focus-gold"
            aria-label="Log out of member session"
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold">Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-col min-h-screen md:pl-64 w-full">
        {/* Topbar */}
        <header className="min-h-18 sm:min-h-20 py-2 apple-glass border-x-0 border-t-0 rounded-none border-b border-border flex items-center justify-between px-3 sm:px-5 md:px-8 z-40 sticky top-0 shrink-0 safe-top [--safe-min-top:0.5rem]">
          <div className="flex items-center gap-3 sm:gap-4">
            <button 
              className="md:hidden touch-target text-muted-foreground hover:text-foreground rounded-xl focus-gold"
              onClick={() => setIsMobileMenuOpen(true)}
              aria-label="Open mobile navigation menu"
            >
              <Menu className="w-6 h-6" aria-hidden="true" />
            </button>
            <h2 className="text-lg sm:text-xl font-bold hidden md:block text-foreground/90">
              {NAV_ITEMS.find((item) => pathname === item.href || pathname.startsWith(item.href + "/"))?.name || "Member Dashboard"}
            </h2>
          </div>

          <div className="flex items-center gap-2 sm:gap-4 md:gap-6">
            <ThemeToggle />
            <NotificationDropdown role="MEMBER" />
            
            <div className="hidden sm:flex items-center gap-3 border-l border-border pl-3 sm:pl-4 md:pl-6">
              <div className="hidden md:block text-right">
                <p className="text-sm font-medium text-foreground uppercase tracking-wider">{user?.firstName}</p>
                <p className="text-[10px] text-muted-foreground uppercase">{user?.memberProfile?.memberId || 'Member'}</p>
              </div>
              <div className="w-10 h-10 rounded-full border-2 border-border overflow-hidden shrink-0 hidden md:flex items-center justify-center bg-secondary">
                {user?.memberProfile?.photoUrl ? (
                  <Image src={resolveMediaUrl(user.memberProfile.photoUrl)} alt="Profile" width={40} height={40} className="w-full h-full object-cover" unoptimized />
                ) : (
                  <UserCircle className="w-6 h-6 text-muted-foreground" aria-hidden="true" />
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 md:p-8 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-8 overflow-y-auto custom-scrollbar relative">
          {children}
        </main>

        {/* Sleek Mobile Bottom Tab Navigation (md:hidden) */}
        <nav
          aria-label="Member quick navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 apple-glass-elevated border-t border-border border-x-0 border-b-0 rounded-none px-2 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] grid grid-cols-4 gap-1"
        >
          {MOBILE_TAB_ITEMS.map((tab) => {
            const isActive = pathname === tab.href || pathname.startsWith(tab.href + "/");
            const Icon = tab.icon;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                onTouchStart={() => handlePrefetch(tab.href)}
                className={`relative flex flex-col items-center justify-center min-h-[48px] rounded-xl transition-surface active:scale-[0.96] focus-gold ${
                  isActive
                    ? "text-[color:var(--brand-accent-text)] bg-[#DBA12C]/14"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0.5 w-6 h-[2px] rounded-full bg-[#DBA12C]"
                  />
                )}
                <Icon className="w-[18px] h-[18px] mb-0.5 shrink-0" aria-hidden="true" />
                <span className="font-mono-metric text-[10px] font-semibold tracking-wide">
                  {tab.name}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

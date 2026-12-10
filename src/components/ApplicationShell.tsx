import React, { useState, useEffect, useRef } from 'react';
import {
  LayoutDashboard,
  AudioWaveform,
  Mic,
  History,
  BarChart3,
  Settings,
  Menu,
  X,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  LogOut,
  User as UserIcon,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  Globe,
  Sun,
  Moon,
} from 'lucide-react';
import type { DetectorModelStatus } from '../types/forensics';
import { PrimaryButton } from './ui/DesignSystem';

export type AppRoute =
  | '/'
  | '/analyze'
  | '/live'
  | '/history'
  | '/evaluation'
  | '/methodology'
  | '/documentation'
  | '/settings';

export interface AuthenticatedUserSummary {
  uid: string;
  email: string | null;
  displayName: string | null;
}

interface ApplicationShellProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute | '/welcome') => void;
  modelStatus: DetectorModelStatus | null;
  historyCount: number;
  currentUser?: AuthenticatedUserSummary | null;
  onSignOut?: () => void;
  children: React.ReactNode;
}

interface NavItem {
  route: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface NavGroup {
  name: string;
  items: NavItem[];
}

const ROUTE_TITLES: Record<AppRoute, { title: string }> = {
  '/': { title: 'Overview' },
  '/analyze': { title: 'Analyze Audio' },
  '/live': { title: 'Live Monitor' },
  '/history': { title: 'Analysis History' },
  '/evaluation': { title: 'Model Evaluation' },
  '/methodology': { title: 'Research & Methodology' },
  '/documentation': { title: 'Documentation' },
  '/settings': { title: 'Settings' },
};

export const ApplicationShell: React.FC<ApplicationShellProps> = ({
  currentRoute,
  onNavigate,
  modelStatus,
  historyCount,
  currentUser,
  onSignOut,
  children,
}) => {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(() =>
    document.documentElement.classList.contains('dark')
  );
  const drawerCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  const toggleTheme = () => {
    const nextDark = !isDarkTheme;
    setIsDarkTheme(nextDark);
    if (nextDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  const navGroups: NavGroup[] = [
    {
      name: 'Workspace',
      items: [
        { route: '/', label: 'Overview', icon: LayoutDashboard },
        { route: '/analyze', label: 'Analyze Audio', icon: AudioWaveform },
        { route: '/live', label: 'Live Monitor', icon: Mic },
      ],
    },
    {
      name: 'Analysis',
      items: [
        {
          route: '/history',
          label: 'Analysis History',
          icon: History,
          badge: historyCount > 0 ? historyCount : undefined,
        },
        { route: '/evaluation', label: 'Model Evaluation', icon: BarChart3 },
      ],
    },
    {
      name: 'System',
      items: [{ route: '/settings', label: 'Settings', icon: Settings }],
    },
  ];

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (mobileDrawerOpen) setMobileDrawerOpen(false);
        if (userMenuOpen) setUserMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileDrawerOpen, userMenuOpen]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        userMenuRef.current &&
        !userMenuRef.current.contains(e.target as Node)
      ) {
        setUserMenuOpen(false);
      }
    };
    if (userMenuOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [userMenuOpen]);

  useEffect(() => {
    if (mobileDrawerOpen) {
      document.body.style.overflow = 'hidden';
      drawerCloseBtnRef.current?.focus();
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileDrawerOpen]);

  const handleSelectRoute = (route: AppRoute) => {
    onNavigate(route);
    setMobileDrawerOpen(false);
    setUserMenuOpen(false);
  };

  const isReady = Boolean(modelStatus?.ready);
  const isReachable = Boolean(modelStatus?.service_reachable);

  const detectorBadgeText = isReady
    ? 'Detector Ready'
    : isReachable
    ? 'Loading Model'
    : modelStatus === null
    ? 'Checking Status'
    : 'Detector Unavailable';

  const detectorBadgeClasses = isReady
    ? 'bg-[#34D399]/10 border-[#34D399]/35 text-[#34D399]'
    : isReachable || modelStatus === null
    ? 'bg-[#FBBF24]/10 border-[#FBBF24]/35 text-[#FBBF24]'
    : 'bg-[#FB7185]/10 border-[#FB7185]/35 text-[#FB7185]';

  const renderNavLink = (item: NavItem, collapsed = false) => {
    const Icon = item.icon;
    const isActive = currentRoute === item.route;
    return (
      <button
        key={item.route}
        type="button"
        onClick={() => handleSelectRoute(item.route)}
        aria-current={isActive ? 'page' : undefined}
        title={collapsed ? item.label : undefined}
        className={`w-full flex items-center ${
          collapsed ? 'justify-center px-2' : 'justify-between px-3'
        } py-2 rounded-[8px] text-sm font-medium transition-colors cursor-pointer ${
          isActive
            ? 'bg-[#19273A] text-[#F1F5F9] border border-[#35465F]'
            : 'text-[#A8B6CA] hover:text-[#F1F5F9] hover:bg-[#131F31] border border-transparent'
        }`}
      >
        <span className="flex items-center gap-3 min-w-0">
          <Icon
            className={`w-4 h-4 shrink-0 ${
              isActive ? 'text-[#60A5FA]' : 'text-[#74839A]'
            }`}
          />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </span>
        {!collapsed && item.badge !== undefined && (
          <span className="ml-2 px-2 py-0.5 text-xs font-mono tabular-nums rounded-[6px] bg-[#080D17] border border-[#213047] text-[#A8B6CA]">
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  const activeRouteMeta = ROUTE_TITLES[currentRoute] || ROUTE_TITLES['/'];

  return (
    <div className="min-h-screen bg-[#080D17] text-[#F1F5F9] flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside
        aria-label="Primary Sidebar Navigation"
        className={`hidden lg:flex lg:flex-col lg:shrink-0 bg-[#0A1220] border-r border-[#213047] select-none transition-[width] duration-200 ${
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-[244px]'
        }`}
      >
        {/* Brand Identity Header */}
        <div
          className={`h-[64px] px-4 border-b border-[#213047] flex items-center ${
            sidebarCollapsed ? 'justify-center' : 'justify-between'
          } gap-2`}
        >
          <button
            type="button"
            onClick={() => handleSelectRoute('/')}
            className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
          >
            <div className="w-8 h-8 rounded-[8px] bg-[#131F31] border border-[#35465F] flex items-center justify-center text-[#60A5FA] shrink-0">
              <AudioWaveform className="w-4 h-4" />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="text-sm font-semibold tracking-tight text-[#F1F5F9] truncate">
                  Voice Authenticity Lab
                </div>
                <div className="text-[11px] text-[#74839A] truncate">
                  Audio Forensics Studio
                </div>
              </div>
            )}
          </button>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="p-1.5 rounded-[8px] text-[#74839A] hover:text-[#F1F5F9] hover:bg-[#131F31] transition-colors cursor-pointer"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Grouped Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          {navGroups.map((group, idx) => (
            <div
              key={group.name}
              className={
                idx > 0
                  ? 'pt-3.5 border-t border-[#213047] space-y-1'
                  : 'space-y-1'
              }
            >
              {!sidebarCollapsed && (
                <div className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-[#74839A]">
                  {group.name}
                </div>
              )}
              {group.items.map((item) => renderNavLink(item, sidebarCollapsed))}
            </div>
          ))}
        </nav>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-[#213047] bg-[#080D17] space-y-2.5">
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="w-full py-2 rounded-[8px] flex items-center justify-center text-[#A8B6CA] hover:text-[#F1F5F9] hover:bg-[#131F31] transition-colors cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          ) : (
            <div className="px-1.5 py-1 space-y-2.5">
              <button
                type="button"
                onClick={() => onNavigate('/welcome')}
                className="w-full flex items-center gap-2 text-xs text-[#A8B6CA] hover:text-[#F1F5F9] transition-colors cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5 text-[#60A5FA]" />
                <span>Public Overview &amp; Research</span>
              </button>

              <div className="pt-2 border-t border-[#213047] space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#74839A] font-medium">
                    Provider ({modelStatus?.provider || 'self_hosted'})
                  </span>
                  <span className="font-mono text-[#A8B6CA]">16 kHz Mono</span>
                </div>
                <div
                  className="text-xs font-mono text-[#A8B6CA] truncate"
                  title={
                    modelStatus?.model_name || 'Vansh180/deepfake-audio-wav2vec2'
                  }
                >
                  {modelStatus?.model_name || 'Vansh180/deepfake-audio-wav2vec2'}
                </div>
              </div>

              {currentUser && (
                <div className="pt-2 border-t border-[#213047] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F1F5F9] truncate">
                      {currentUser.displayName || 'Researcher'}
                    </div>
                    <div className="text-[11px] font-mono text-[#74839A] truncate">
                      {currentUser.email}
                    </div>
                  </div>
                  {onSignOut && (
                    <button
                      type="button"
                      onClick={onSignOut}
                      title="Sign out"
                      aria-label="Sign out"
                      className="p-1.5 rounded-[8px] text-[#A8B6CA] hover:text-[#FB7185] hover:bg-[#FB7185]/10 transition-colors cursor-pointer shrink-0"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Mobile & Tablet Top Header Bar */}
      <header className="lg:hidden sticky top-0 z-30 h-15 bg-[#0A1220] border-b border-[#213047] px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileDrawerOpen}
            data-testid="mobile-menu-open-btn"
            className="p-2 rounded-[8px] bg-[#0F1928] border border-[#213047] text-[#F1F5F9] hover:bg-[#131F31] cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-[8px] bg-[#131F31] border border-[#35465F] flex items-center justify-center text-[#60A5FA] shrink-0">
              <AudioWaveform className="w-4 h-4" />
            </div>
            <span className="text-sm font-semibold text-[#F1F5F9] truncate">
              Voice Authenticity Lab
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              isDarkTheme ? 'Switch to light theme' : 'Switch to dark theme'
            }
            className="p-2 rounded-[8px] bg-[#131F31] border border-[#35465F] text-[#A8B6CA] hover:text-[#F1F5F9] cursor-pointer"
          >
            {isDarkTheme ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] border text-xs font-medium ${detectorBadgeClasses}`}
          >
            {isReady ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : isReachable || modelStatus === null ? (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <XCircle className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden sm:inline">{detectorBadgeText}</span>
          </span>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation Drawer"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-[#0A1220] border-r border-[#35465F] flex flex-col justify-between z-10">
            <div>
              <div className="h-15 px-4 border-b border-[#213047] flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-[8px] bg-[#131F31] border border-[#35465F] flex items-center justify-center text-[#60A5FA]">
                    <AudioWaveform className="w-4 h-4" />
                  </div>
                  <span className="text-sm font-semibold text-[#F1F5F9]">
                    Voice Authenticity Lab
                  </span>
                </div>
                <button
                  ref={drawerCloseBtnRef}
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-1.5 rounded-[8px] text-[#A8B6CA] hover:text-[#F1F5F9] hover:bg-[#131F31]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="p-3 space-y-4">
                {navGroups.map((group, idx) => (
                  <div
                    key={group.name}
                    className={
                      idx > 0
                        ? 'pt-3 border-t border-[#213047] space-y-1'
                        : 'space-y-1'
                    }
                  >
                    <div className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-[#74839A]">
                      {group.name}
                    </div>
                    {group.items.map((item) => renderNavLink(item, false))}
                  </div>
                ))}
              </nav>
            </div>

            <div className="p-4 border-t border-[#213047] bg-[#080D17] space-y-3 text-xs">
              {currentUser && (
                <div className="pb-3 border-b border-[#213047] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-[#F1F5F9] truncate">
                      {currentUser.displayName || 'Authenticated Researcher'}
                    </div>
                    <div className="text-xs text-[#A8B6CA] truncate font-mono">
                      {currentUser.email}
                    </div>
                  </div>
                  {onSignOut && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileDrawerOpen(false);
                        onSignOut();
                      }}
                      className="px-2.5 py-1.5 rounded-[8px] bg-[#131F31] border border-[#35465F] text-[#FB7185] font-medium shrink-0"
                    >
                      Sign Out
                    </button>
                  )}
                </div>
              )}
              <div className="text-[#A8B6CA] font-mono truncate">
                {modelStatus?.model_name || 'Vansh180/deepfake-audio-wav2vec2'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Column with Desktop Topbar */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Desktop Topbar (64px height) */}
        <header className="hidden lg:flex h-[64px] bg-[#0A1220] border-b border-[#213047] px-8 items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-xs font-medium text-[#74839A]">
              Workspace
            </span>
            <span className="text-[#35465F]">/</span>
            <span className="text-sm font-semibold text-[#F1F5F9] truncate">
              {activeRouteMeta.title}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Theme Toggle (Light Forensic Studio default / Dark Studio optional) */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                isDarkTheme ? 'Switch to light theme' : 'Switch to dark theme'
              }
              title={
                isDarkTheme
                  ? 'Switch to Light Forensic Studio'
                  : 'Switch to Dark Studio'
              }
              data-testid="theme-toggle-btn"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] bg-[#131F31] hover:bg-[#19273A] border border-[#35465F] text-xs font-medium text-[#A8B6CA] hover:text-[#F1F5F9] transition-colors cursor-pointer"
            >
              {isDarkTheme ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#FBBF24]" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-[#60A5FA]" />
                  <span>Dark</span>
                </>
              )}
            </button>

            {/* Live Detector Readiness Pill */}
            <div
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-[8px] border text-xs font-medium ${detectorBadgeClasses}`}
              data-testid="topbar-detector-status"
            >
              {isReady ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : isReachable || modelStatus === null ? (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <XCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{detectorBadgeText}</span>
            </div>

            {/* Contextual Quick Action */}
            {currentRoute !== '/analyze' && (
              <PrimaryButton
                size="sm"
                onClick={() => handleSelectRoute('/analyze')}
                icon={<AudioWaveform className="w-3.5 h-3.5" />}
              >
                Analyze Audio
              </PrimaryButton>
            )}

            {/* Authenticated User Profile Menu */}
            {currentUser && (
              <div className="relative" ref={userMenuRef}>
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((prev) => !prev)}
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                  data-testid="topbar-user-menu-btn"
                  className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-[8px] bg-[#0F1928] hover:bg-[#131F31] border border-[#35465F] text-xs text-[#F1F5F9] transition-colors cursor-pointer"
                >
                  <div className="w-6 h-6 rounded-[6px] bg-[#131F31] border border-[#35465F] flex items-center justify-center text-[#60A5FA] shrink-0">
                    <UserIcon className="w-3.5 h-3.5" />
                  </div>
                  <span
                    className="font-medium max-w-[160px] truncate"
                    data-testid="sidebar-user-identity"
                  >
                    {currentUser.displayName ||
                      currentUser.email ||
                      'Researcher'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-[#74839A]" />
                </button>

                {userMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-60 rounded-[12px] bg-[#0F1928] border border-[#35465F] shadow-2xl py-2 z-40 text-xs"
                  >
                    <div className="px-3.5 py-2 border-b border-[#213047]">
                      <div className="font-semibold text-[#F1F5F9] truncate">
                        {currentUser.displayName || 'Authenticated Analyst'}
                      </div>
                      <div className="font-mono text-xs text-[#A8B6CA] truncate mt-0.5">
                        {currentUser.email}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleSelectRoute('/settings')}
                      className="w-full px-3.5 py-2 text-left text-[#A8B6CA] hover:text-[#F1F5F9] hover:bg-[#131F31] flex items-center gap-2 cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5 text-[#60A5FA]" />
                      <span>Account &amp; System Settings</span>
                    </button>
                    {onSignOut && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          onSignOut();
                        }}
                        data-testid="sidebar-sign-out-btn"
                        className="w-full px-3.5 py-2 text-left text-[#FB7185] hover:bg-[#FB7185]/10 flex items-center gap-2 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Main Workspace Container (1440px max width) */}
        <main className="flex-1 min-w-0">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};

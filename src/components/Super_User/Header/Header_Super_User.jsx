import { APP_ROOT } from '../../config/pathConfig';
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { getValidToken } from '../../utils/Interceptors/Api';
import axios from 'axios';
import { jwtDecode } from 'jwt-decode';
import { ChartNoAxesCombined, UserRound, ChevronDown } from 'lucide-react';

// File: public/logo.png
const TEKHAWK_LOGO_PATH = `${import.meta.env.BASE_URL}logo.png`;

export const navMap = {
  data: (clientId) => `/${APP_ROOT}/${clientId}/super-user-data`,
  home: (clientId) => `/${APP_ROOT}/${clientId}/home`,
  menu: (clientId) => `/${APP_ROOT}/${clientId}/menu`,
  billing: (clientId) => `/${APP_ROOT}/${clientId}/billing-super-user`,
  users: (clientId) => `/${APP_ROOT}/${clientId}/users`,
  inventory: (clientId) => `/${APP_ROOT}/${clientId}/inventory`,
  role: (clientId) => `/${APP_ROOT}/${clientId}/role`,
  summary: (clientId) => `/${APP_ROOT}/${clientId}/order-summary`,
  details: (clientId) => `/${APP_ROOT}/${clientId}/details`,
  documents: (clientId) => `/${APP_ROOT}/${clientId}/documents`,
  profile: (clientId) => `/${APP_ROOT}/${clientId}/user-profile`,
};

// Tabs shown in the header and the mobile drawer
const NAV_TABS = [{ id: 'summary', label: 'Summary', Icon: ChartNoAxesCombined }];

const getTokenName = () => {
  try {
    const p = jwtDecode(getValidToken());
    return p.preferred_username || p.username || p.name || p.email || '';
  } catch {
    return '';
  }
};

const getStoredClientName = (clientId) => {
  try {
    const client = JSON.parse(localStorage.getItem('client') || 'null');
    return client && (!client.id || client.id === clientId) ? client.name : '';
  } catch {
    return '';
  }
};

const Header_Super_User = ({ onLogout }) => {
  const navigate = useNavigate();
  const { clientId } = useParams();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [clientName, setClientName] = useState('');
  const [fetchedName, setFetchedName] = useState('');
  const [logoFailed, setLogoFailed] = useState(false);

  // apply the saved theme
  useEffect(() => {
    const saved = localStorage.getItem('theme');
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.classList.toggle('dark', saved === 'dark' || (!saved && systemDark));
  }, []);

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [mobileOpen]);

  // client name
  useEffect(() => {
    setClientName('');
    if (!clientId) return;
    const token = getValidToken();
    if (!token) return;
    axios
      .get(`${import.meta.env.VITE_API_USER_SERVICE_URL}/${clientId}/users/realm`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((res) => {
        const match = (res.data?.data?.clients || []).find((c) => c.id === clientId);
        if (match?.name) setClientName(match.name);
      })
      .catch(() => {});
  }, [clientId]);

  // logged-in user's own name; refreshed when the profile page saves
  useEffect(() => {
    const loadUserName = async () => {
      const token = getValidToken();
      if (!clientId || !token) return;
      try {
        const res = await axios.get(
          `${import.meta.env.VITE_API_USER_SERVICE_URL}/${clientId}/users/person-details`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        setFetchedName(res.data?.data?.person?.first_name || '');
      } catch {
        setFetchedName('');
      }
    };
    loadUserName();
    window.addEventListener('user-profile-updated', loadUserName);
    return () => window.removeEventListener('user-profile-updated', loadUserName);
  }, [clientId]);

  const displayLabel = clientName || getStoredClientName(clientId) || (clientId || 'APP').toUpperCase();
  const userName = fetchedName || getTokenName() || 'User';

  const deriveActive = () => {
    if (!clientId) return 'data';
    const path = location.pathname.replace(/\/+$/, '');
    const pair = Object.entries(navMap).find(([, fn]) => fn(clientId) === path);
    if (pair) return pair[0];
    if (path.includes('/order-summary')) return 'summary';
    return 'data';
  };
  const active = deriveActive();

  const handleNavigate = (id) => {
    const fn = navMap[id];
    if (!fn) return;
    setMobileOpen(false);
    setProfileOpen(false);
    navigate(fn(clientId));
  };

  const handleLogout = () => {
    setMobileOpen(false);
    setProfileOpen(false);
    onLogout?.();
  };

  const renderTab = ({ id, label, Icon }, mobile = false) => (
    <button
      key={id}
      type="button"
      onClick={() => handleNavigate(id)}
      aria-current={active === id ? 'page' : undefined}
      className={`ui-tab !px-2 !py-[2.5px] ${mobile ? '!text-base !leading-6 w-full' : '!text-sm !leading-5'}
        inline-flex items-center gap-1.5 whitespace-nowrap ${active === id ? 'ui-tab-active' : ''}`}
    >
      <Icon size={mobile ? 17 : 15} strokeWidth={1.9} className="shrink-0" />
      {label}
    </button>
  );

  const logo = (className) =>
    logoFailed ? (
      <span className="text-lg font-bold text-brand-dark">TekHawk</span>
    ) : (
      <img src={TEKHAWK_LOGO_PATH} alt="TekHawk" className={className} onError={() => setLogoFailed(true)} />
    );

  const menuItemClass = (isActive) =>
    `w-full px-4 py-3 text-left text-ui font-semibold transition-colors ${
      isActive ? 'bg-brand-light text-brand-dark' : 'text-ink-soft hover:bg-brand-light hover:text-brand-dark'
    }`;

  // Profile icon + user name with its menu (top right, desktop and mobile)
  const renderProfile = () => (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => { setMobileOpen(false); setProfileOpen((p) => !p); }}
        aria-haspopup="menu"
        aria-expanded={profileOpen}
        className={`ui-tab !px-2 !py-[2.5px] !text-sm !leading-5 inline-flex items-center gap-2 ${active === 'profile' || profileOpen ? 'ui-tab-active' : ''}`}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-light text-brand-dark">
          <UserRound size={16} strokeWidth={2} />
        </span>
        <span className="max-w-[80px] sm:max-w-[140px] truncate font-semibold">{userName}</span>
        <ChevronDown size={16} className={`transition-transform duration-200 ${profileOpen ? 'rotate-180' : ''}`} />
      </button>

      {profileOpen && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 cursor-default"
            onClick={() => setProfileOpen(false)}
            aria-label="Close menu"
          />
          <div className="absolute right-0 top-full mt-2 z-50 w-44 bg-surface border border-brand-line rounded-panel shadow-soft overflow-hidden">
            <button type="button" onClick={() => handleNavigate('profile')} className={menuItemClass(active === 'profile')}>
              My Profile
            </button>
            <div className="border-t border-line-soft" />
            <button type="button" onClick={handleLogout} className="w-full px-4 py-3 text-left text-ui font-semibold text-action-danger hover:bg-brand-light transition-colors">
              Logout
            </button>
          </div>
        </>
      )}
    </div>
  );

  return (
    <header className="sticky top-0 z-50 bg-bg-primary dark:bg-bg-primary-dark border-b border-brand-tab-line shadow-tabs font-inter transition-colors duration-300">

      {/* Desktop header */}
      <div className="hidden lg:flex items-center justify-between gap-4 px-4 md:px-2 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <button type="button" onClick={() => handleNavigate('data')} className="flex items-center shrink-0">
            {logo('h-7 w-auto object-contain')}
          </button>
          <div className="h-7 w-px bg-brand-tab-line" />
          <button
            type="button"
            onClick={() => handleNavigate('data')}
            title={displayLabel}
            className="text-lg font-semibold tracking-tight text-brand-dark hover:text-brand transition-colors truncate"
          >
            {displayLabel}
          </button>
        </div>

        {/* Tabs sit on the right so the floating realm tabs have the centre */}
        <div className="flex items-center gap-2 shrink-0 text-ink-tab">
          {NAV_TABS.map((tab) => renderTab(tab))}

          {renderProfile()}
        </div>
      </div>

      {/* Mobile header */}
      <div className="lg:hidden px-4 md:px-2 py-3 flex items-center justify-between gap-3">
        <button type="button" onClick={() => handleNavigate('data')} className="flex items-center gap-2 min-w-0">
          {logo('h-8 w-auto object-contain shrink-0')}
          <span className="text-lg font-semibold tracking-tight text-brand-dark truncate">{displayLabel}</span>
        </button>
        <div className="flex items-center gap-2 shrink-0">
        {renderProfile()}
        <button
          type="button"
          onClick={() => { setProfileOpen(false); setMobileOpen((p) => !p); }}
          aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={mobileOpen}
          className="shrink-0 p-2 rounded-button border border-brand-line bg-brand-light text-brand-dark hover:bg-brand-soft transition-all"
        >
          <div className="relative w-6 h-6">
            <span className={`block absolute left-0 right-0 h-0.5 bg-current transform transition-all duration-300 ${mobileOpen ? 'rotate-45 top-2.5' : 'top-1'}`} />
            <span className={`block absolute left-0 right-0 h-0.5 bg-current transform transition-all duration-300 top-2.5 ${mobileOpen ? 'opacity-0' : ''}`} />
            <span className={`block absolute left-0 right-0 h-0.5 bg-current transform transition-all duration-300 ${mobileOpen ? '-rotate-45 top-2.5' : 'top-4'}`} />
          </div>
        </button>
        </div>
      </div>

      {/* Mobile backdrop */}
      <div
        className={`lg:hidden fixed inset-0 z-40 bg-black transition-opacity duration-300 ${mobileOpen ? 'opacity-60' : 'opacity-0 pointer-events-none'}`}
        onClick={() => setMobileOpen(false)}
        aria-hidden={!mobileOpen}
      />

      {/* Mobile drawer */}
      <nav
        className={`lg:hidden fixed right-0 top-0 z-50 w-full max-w-xs h-full shadow-soft transform transition-transform duration-300 bg-bg-primary dark:bg-bg-primary-dark border-l border-brand-line ${mobileOpen ? 'translate-x-0' : 'translate-x-full'}`}
        aria-hidden={!mobileOpen}
      >
        <div className="p-4 border-b border-brand-line flex items-center justify-between gap-3">
          <div className="text-lg font-semibold text-brand-dark dark:text-text-primary-dark uppercase truncate">{displayLabel}</div>
          <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close menu" className="p-2 rounded-button text-brand-dark hover:bg-brand-light transition-colors">✕</button>
        </div>
        <div className="p-4 space-y-3 h-full overflow-y-auto">
          <div className="flex flex-col space-y-1">
            {NAV_TABS.map((tab) => renderTab(tab, true))}
            {renderTab({ id: 'profile', label: 'My Profile', Icon: UserRound }, true)}
          </div>
          <hr className="my-2 border-brand-tab-line" />
          <div className="flex items-center gap-2 px-2 py-1 text-sm font-semibold text-brand-dark dark:text-text-primary-dark">
            <UserRound size={17} strokeWidth={1.9} /> <span className="truncate">{userName}</span>
          </div>
          <button type="button" onClick={handleLogout} className="ui-tab !px-2 !py-[2.5px] !text-base !leading-6 w-full text-left text-action-danger">
            Logout
          </button>
        </div>
      </nav>
    </header>
  );
};

export default Header_Super_User;
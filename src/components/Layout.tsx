import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { signOut } from '../services/auth'
import { isAdmin, roleLabels } from '../lib/roles'
import { BrandLogo } from './BrandLogo'
import { NotificationBell } from './NotificationBell'
import { ThemeMenu } from './ThemeMenu'
import { NavIcon, type NavIconName } from './NavIcon'
import { school } from '../data/school'

type NavItem = { to: string; label: string; icon: NavIconName; end?: boolean; adminOnly?: boolean }
type NavGroup = { title?: string; items: NavItem[] }

const groups: NavGroup[] = [
  {
    items: [
      { to: '/', label: 'Dashboard', icon: 'dashboard', end: true },
      { to: '/cose-da-fare', label: 'Cose da fare', icon: 'todos' },
    ],
  },
  {
    title: 'Didattica',
    items: [
      { to: '/corsi', label: 'Corsi', icon: 'courses' },
      { to: '/alunni', label: 'Alunni', icon: 'students' },
      { to: '/personale', label: 'Personale', icon: 'staff' },
      { to: '/eipass', label: 'EIPASS privato', icon: 'eipass' },
      { to: '/import/jforma', label: 'Import JForma', icon: 'import' },
    ],
  },
  {
    title: 'Amministrazione',
    items: [
      { to: '/proposte', label: 'Proposte', icon: 'proposals' },
      { to: '/posta', label: 'Posta da verificare', icon: 'mail' },
      { to: '/documenti-societa', label: 'Documenti società', icon: 'company' },
      { to: '/protocollo', label: 'Protocollo', icon: 'protocol' },
      { to: '/qualita', label: 'Qualità ISO 9001', icon: 'quality' },
      { to: '/contratti', label: 'Contratti', icon: 'contracts' },
      { to: '/pagamenti', label: 'Pagamenti', icon: 'payments' },
      { to: '/fatturazione', label: 'Fatturazione', icon: 'invoices' },
      { to: '/bilancio', label: 'Bilancio interno', icon: 'balance', adminOnly: true },
      { to: '/template', label: 'Template', icon: 'templates' },
      { to: '/utenti', label: 'Utenti', icon: 'users', adminOnly: true },
    ],
  },
]

function Brand() {
  return (
    <NavLink to="/" className="flex min-w-0 items-center gap-2.5">
      <BrandLogo size="sm" className="shrink-0" />
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-sm font-semibold text-slate-900">{school.shortName}</span>
        <span className="block text-[11px] text-slate-500">Formazione</span>
      </span>
    </NavLink>
  )
}

const SIDEBAR_KEY = 'cm.sidebarCollapsed'

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === '1'
  } catch {
    return false
  }
}

function initials(email: string | null | undefined): string {
  const name = (email ?? '').split('@')[0].replace(/[^a-zA-Z]/g, '')
  return (name.slice(0, 2) || '?').toUpperCase()
}

export function Layout({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  // Su desktop la barra laterale si può chiudere per dare tutta la larghezza al contenuto; la scelta resta salvata.
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const admin = isAdmin(profile?.role)

  // Chiude il menu mobile quando si cambia pagina o si preme Esc.
  useEffect(() => setMenuOpen(false), [location.pathname])
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false)
    // Se la finestra si allarga fino alla barra laterale, il menu mobile si chiude e sblocca lo scorrimento.
    const desktop = window.matchMedia('(min-width: 64rem)') // uguale al breakpoint lg di Tailwind
    const onResize = () => desktop.matches && setMenuOpen(false)
    onResize()
    desktop.addEventListener('change', onResize)
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      desktop.removeEventListener('change', onResize)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [menuOpen])

  function toggleSidebar(next: boolean) {
    setCollapsed(next)
    try {
      localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0')
    } catch {
      // archivio non disponibile: la scelta vale solo per questa visita
    }
  }

  // Il pulsante menu della barra superiore riapre la barra laterale su desktop e apre il menu a scomparsa altrove.
  function openMenu() {
    if (window.matchMedia('(min-width: 64rem)').matches) toggleSidebar(false)
    else setMenuOpen(true)
  }

  async function handleLogout() {
    await signOut()
    navigate('/login')
  }

  const nav = (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Menu principale">
      {groups.map((g, i) => {
        const items = g.items.filter((it) => !it.adminOnly || admin)
        if (items.length === 0) return null
        return (
          <div key={g.title ?? i}>
            {g.title && (
              <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {g.title}
              </p>
            )}
            <ul className="space-y-0.5">
              {items.map((it) => (
                <li key={it.to}>
                  <NavLink
                    to={it.to}
                    end={it.end}
                    className={({ isActive }) =>
                      'group relative flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ' +
                      (isActive
                        ? 'bg-indigo-50 text-indigo-700 before:absolute before:inset-y-1.5 before:left-0 before:w-1 before:rounded-full before:bg-indigo-600'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900')
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <NavIcon
                          name={it.icon}
                          className={
                            'h-5 w-5 shrink-0 ' +
                            (isActive ? 'text-indigo-600' : 'text-slate-400 group-hover:text-slate-600')
                          }
                        />
                        {it.label}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </nav>
  )

  const userBox = (
    <div className="border-t border-slate-200 p-3">
      <div className="flex items-center gap-3 rounded-lg px-2 py-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700">
          {initials(profile?.email)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-800" title={profile?.email ?? ''}>
            {profile?.email}
          </p>
          {profile?.role && <p className="text-xs text-slate-500">{roleLabels[profile.role]}</p>}
        </div>
        <ThemeMenu up />
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
          title="Esci"
          aria-label="Esci"
        >
          <NavIcon name="logout" className="h-5 w-5" />
        </button>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Barra laterale fissa su schermi larghi */}
      <aside
        className={
          'fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white ' +
          (collapsed ? '' : 'lg:flex')
        }
      >
        <div className="flex h-16 items-center justify-between gap-1 border-b border-slate-200 pl-4 pr-2">
          <Brand />
          <div className="flex shrink-0 items-center">
            <NotificationBell align="left" />
            <button
              type="button"
              onClick={() => toggleSidebar(true)}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              title="Chiudi barra laterale"
              aria-label="Chiudi barra laterale"
            >
              <NavIcon name="sidebar" className="h-5 w-5" />
            </button>
          </div>
        </div>
        {nav}
        {userBox}
      </aside>

      {/* Barra superiore e menu a scomparsa su tablet e telefono (e su desktop con la barra laterale chiusa) */}
      <header
        className={
          'flex h-14 items-center justify-between border-b border-slate-200 bg-white px-3 ' +
          (collapsed ? '' : 'lg:hidden')
        }
      >
        <button
          type="button"
          onClick={openMenu}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
          aria-label="Apri menu"
          title="Apri menu"
          aria-expanded={menuOpen}
        >
          <NavIcon name="menu" className="h-6 w-6" />
        </button>
        <Brand />
        <div className="flex items-center">
          <ThemeMenu />
          <NotificationBell />
        </div>
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setMenuOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <Brand />
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                aria-label="Chiudi menu"
              >
                <NavIcon name="close" className="h-5 w-5" />
              </button>
            </div>
            {nav}
            {userBox}
          </aside>
        </div>
      )}

      <div className={collapsed ? '' : 'lg:pl-64'}>
        <main className={'mx-auto px-4 py-6 ' + (collapsed ? 'max-w-none lg:px-6' : 'max-w-6xl')}>{children}</main>
      </div>
    </div>
  )
}

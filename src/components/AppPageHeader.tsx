import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { getUserInitials } from './pageChrome'
import './AppPageChrome.css'

function ChevronDown({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3 4.5L6 7.5L9 4.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

type AppPageHeaderProps = {
  breadcrumb: string
  title: string
  titleTruncate?: boolean
  defaultRole?: string
}

export default function AppPageHeader({
  breadcrumb,
  title,
  titleTruncate = false,
  defaultRole = 'Super Admin',
}: AppPageHeaderProps) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [isUserDropdownOpen, setIsUserDropdownOpen] = useState(false)
  const [avatarBroken, setAvatarBroken] = useState(false)
  const userDropdownRef = useRef<HTMLDivElement>(null)

  // Se a URL do avatar falhar (arquivo removido, S3 fora do ar), cai para
  // as iniciais em vez de mostrar o ícone de imagem quebrada.
  useEffect(() => { setAvatarBroken(false) }, [user?.avatar])

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (userDropdownRef.current && !userDropdownRef.current.contains(event.target as Node)) {
        setIsUserDropdownOpen(false)
      }
    }
    if (isUserDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [isUserDropdownOpen])

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  const fullName = user?.name ?? 'Karoline Nascimento'
  const role = user?.role ?? defaultRole
  const initials = getUserInitials(fullName)
  const titleClassName = titleTruncate
    ? 'dashboard-title dashboard-title--truncate'
    : 'dashboard-title'

  return (
    <header className="dashboard-page-header">
      <div className="dashboard-header-left">
        <span className="dashboard-breadcrumb">{breadcrumb}</span>
        <h1 className={titleClassName}>{title}</h1>
      </div>

      <div
        className="dashboard-user"
        onClick={() => setIsUserDropdownOpen(!isUserDropdownOpen)}
        ref={userDropdownRef}
        aria-expanded={isUserDropdownOpen}
      >
        <div className="dashboard-user-info">
          <span className="dashboard-user-name">{fullName}</span>
          <span className="dashboard-user-role">{role}</span>
        </div>
        <span className={`dashboard-user-avatar ${user?.avatar && !avatarBroken ? '' : 'dashboard-user-avatar--initials'}`} aria-hidden="true">
          {user?.avatar && !avatarBroken ? (
            <img src={user.avatar} alt="" onError={() => setAvatarBroken(true)} />
          ) : (
            initials
          )}
        </span>
        <ChevronDown className="dashboard-user-chevron" />
        {isUserDropdownOpen && (
          <div className="dashboard-user-dropdown">
            <button
              type="button"
              className="dashboard-user-menu-item"
              onClick={() => {
                setIsUserDropdownOpen(false)
                navigate('/perfil')
              }}
            >
              Meu perfil
            </button>
            <hr className="dashboard-user-menu-divider" />
            <button type="button" className="dashboard-user-menu-item" onClick={handleLogout}>
              Sair
            </button>
          </div>
        )}
      </div>
    </header>
  )
}

import './AppPageChrome.css'

type AppHamburgerProps = {
  isSidebarOpen: boolean
  onToggle: () => void
}

export default function AppHamburger({ isSidebarOpen, onToggle }: AppHamburgerProps) {
  return (
    <button
      type="button"
      className="dashboard-hamburger"
      onClick={onToggle}
      aria-label={isSidebarOpen ? 'Esconder menu lateral' : 'Mostrar menu lateral'}
    >
      <span />
      <span />
      <span />
    </button>
  )
}

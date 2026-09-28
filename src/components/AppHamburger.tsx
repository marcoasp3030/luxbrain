import './AppPageChrome.css'

type AppHamburgerProps = {
  isSidebarOpen: boolean
  onToggle: () => void
}

export default function AppHamburger({ isSidebarOpen, onToggle }: AppHamburgerProps) {
  return (
    <>
      <button
        type="button"
        className="dashboard-hamburger"
        onClick={onToggle}
        aria-label={isSidebarOpen ? 'Esconder menu lateral' : 'Mostrar menu lateral'}
        aria-expanded={isSidebarOpen}
        aria-controls="luxbrain-main-menu"
      >
        <span />
        <span />
        <span />
      </button>
      {isSidebarOpen && (
        <button
          type="button"
          className="dashboard-sidebar-overlay"
          onClick={onToggle}
          aria-label="Fechar menu lateral"
          tabIndex={-1}
        />
      )}
    </>
  )
}

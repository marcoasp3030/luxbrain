import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import './NotFound.css'

export default function NotFound() {
  const { isAuthenticated } = useAuth()
  const destino = isAuthenticated ? '/dashboard' : '/login'

  return (
    <main className="notfound-page">
      <div className="notfound-card">
        <p className="notfound-eyebrow">LuxBrain</p>
        <p className="notfound-code">404</p>
        <h1 className="notfound-title">Página não encontrada</h1>
        <p className="notfound-text">O endereço acessado não existe ou foi movido. Confira o link ou volte para um lugar conhecido.</p>
        <Link to={destino} className="notfound-link">
          {isAuthenticated ? 'Voltar ao painel' : 'Ir para o login'}
        </Link>
      </div>
    </main>
  )
}

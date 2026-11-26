import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { detectRack } from './scene/models'
import './styles.css'

// On choisit le modèle de rack (Sketchfab si présent, sinon low-poly) avant d'afficher le jeu
detectRack().then(() => {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
})

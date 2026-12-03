import { Check } from 'lucide-react'
import { REGRAS_SENHA } from '@/domain/senha'
import './RegrasSenha.css'

/**
 * O que a senha nova precisa ter (src/domain/senha.js), embaixo do campo:
 * cada linha ganha o check assim que a senha digitada a cumpre. Serve a
 * troca em Configuracoes e o "Esqueci minha senha".
 */
export default function RegrasSenha({ senha = '', largo = false }) {
  return (
    <div className={`regrassenha ${largo ? 'regrassenha--largo' : ''}`.trim()}>
      <span className="regrassenha__titulo">A senha precisa ter, no mínimo:</span>
      <ul>
        {REGRAS_SENHA.map((regra) => {
          const ok = regra.cumpre(senha)
          return (
            <li key={regra.id} className={ok ? 'is-ok' : ''}>
              <span className="regrassenha__marca" aria-hidden="true">
                {ok && <Check size={11} strokeWidth={3} />}
              </span>
              {regra.rotulo}
              <span className="sr-only">{ok ? ' — feito' : ' — falta'}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

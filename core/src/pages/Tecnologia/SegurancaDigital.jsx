import {
  Clock,
  CodeXml,
  Cookie,
  FileCheck2,
  Fingerprint,
  History,
  KeyRound,
  Lock,
  LockKeyhole,
  MailCheck,
  OctagonX,
  ShieldCheck,
  UsersRound,
} from 'lucide-react'
import { FaMicrosoft } from 'react-icons/fa6'
import { SiCloudflare, SiGoogle, SiJsonwebtokens, SiPostgresql } from 'react-icons/si'
import { Selo, Tela, useCarregar } from '@/components/Quadro/Quadro'
import { NIVEIS_SEGURANCA } from '@/domain/segurancaDigital'
import { carregarSeguranca } from '@/services/tecnologiaService'

/* ============================================================
   SEGURANCA DIGITAL (/app/excelencia/seguranca-digital), em Tecnologia e
   Segurança. Atualizacao 93. O que protege o site, do mais basico ao mais
   avancado: a logo, o nome e para que serve (domain/segurancaDigital.js).
   ============================================================ */

/* a marca de quem faz, na cor dela; o que e do proprio site leva um desenho */
const LOGOS = {
  google: [SiGoogle, '#4285f4'],
  microsoft: [FaMicrosoft, '#0078d4'],
  cloudflare: [SiCloudflare, '#f38020'],
  postgres: [SiPostgresql, '#4169e1'],
  jwt: [SiJsonwebtokens, '#111111'],
  senha: [KeyRound],
  https: [Lock],
  relogio: [Clock],
  email: [MailCheck],
  bloqueio: [OctagonX],
  permissoes: [UsersRound],
  historico: [History],
  arquivo: [FileCheck2],
  digital: [Fingerprint],
  cookie: [Cookie],
  escudo: [ShieldCheck],
  codigo: [CodeXml],
  cifra: [LockKeyhole],
}

export default function SegurancaDigital() {
  const { dados, erro } = useCarregar(carregarSeguranca)
  return (
    <Tela titulo="Segurança Digital" lead="O que protege o site e para que serve cada proteção" erro={erro}>
      {NIVEIS_SEGURANCA.map((n) => (
        <section key={n.id} className="qnivel">
          <header>
            <h2>{n.rotulo}</h2>
            <p>{n.descricao}</p>
          </header>
          <ul className="quadro__grade">
            {n.itens.map((i) => {
              const [Logo, cor] = LOGOS[i.logo]
              const ligado = !i.depende || dados?.ligados[i.depende]
              return (
                <li key={i.id}>
                  <article className="qcartao">
                    <div className="qmarca">
                      <span className="qlogo" style={cor ? { color: cor } : undefined} aria-hidden="true">
                        <Logo size={24} />
                      </span>
                      <div>
                        <strong className="qcartao__titulo">{i.nome}</strong>
                        <small>{i.fornecedor}</small>
                      </div>
                    </div>
                    <p className="qcartao__texto">{i.faz}</p>
                    {(!i.depende || dados) && (
                      <div className="qcartao__rodape">
                        <Selo tom={ligado ? 'verde' : 'laranja'}>{ligado ? 'Ativo' : 'Falta configurar no servidor'}</Selo>
                      </div>
                    )}
                  </article>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </Tela>
  )
}

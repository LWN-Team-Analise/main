import { useId, useState } from 'react'
import {
  Bot,
  ChevronDown,
  Clock,
  CodeXml,
  Cookie,
  DatabaseBackup,
  DoorOpen,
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
import { SiCloudflare, SiGoogle, SiJsonwebtokens, SiNeon, SiPostgresql, SiVercel } from 'react-icons/si'
import Confirma from '@/components/Confirma/Confirma'
import { Erro, Selo, Tela, useCarregar, useEnvio } from '@/components/Quadro/Quadro'
import { NIVEIS_SEGURANCA } from '@/domain/segurancaDigital'
import { carregarSeguranca, ligarCodigoDeEntrada } from '@/services/tecnologiaService'
import { dataBR } from '@/utils/formato'
import './SegurancaDigital.css'

/* ============================================================
   SEGURANCA DIGITAL (/app/excelencia/seguranca-digital), em Tecnologia e
   Segurança. Atualizacao 93. O que protege o site, do mais avancado ao mais
   basico: a logo, o nome e para que serve (domain/segurancaDigital.js). A que
   nao esta em uso fica como desativada, no fim do grupo dela, e o card abre
   para baixo com o motivo.
   ============================================================ */

/* a marca de quem faz, na cor dela; o que e do proprio site leva um desenho */
const LOGOS = {
  google: [SiGoogle, '#4285f4'],
  microsoft: [FaMicrosoft, '#0078d4'],
  cloudflare: [SiCloudflare, '#f38020'],
  postgres: [SiPostgresql, '#4169e1'],
  jwt: [SiJsonwebtokens, '#111111'],
  neon: [SiNeon, '#0f9f6e'],
  vercel: [SiVercel, '#111111'],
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
  robo: [Bot],
  porta: [DoorOpen],
  cofre: [DatabaseBackup],
}

export default function SegurancaDigital() {
  const { dados, setDados, erro } = useCarregar(carregarSeguranca)
  /* true, false, ou null enquanto o servidor nao respondeu */
  const ativa = (i) => (i.desativada ? false : !i.depende ? true : dados ? Boolean(dados.ligados[i.depende]) : null)
  return (
    <Tela titulo="Segurança Digital" erro={erro}>
      {NIVEIS_SEGURANCA.map((n) => (
        <section key={n.id} className="qnivel">
          <header>
            <h2>{n.rotulo}</h2>
          </header>
          <ul className="seg__grade">
            {n.itens
              .toSorted((a, b) => (ativa(a) === false) - (ativa(b) === false))
              .map((i) => (
                <li key={i.id}>
                  <Protecao item={i} ativa={ativa(i)}>
                    {i.id === 'codigo_entrada' && dados?.codigo.ligado && dados.codigo.comecaEm && (
                      <p className="cartaoq__texto seg__comeco">
                        O código começa em {dataBR(dados.codigo.comecaEm)}. Antes disso, o site só reconhece os aparelhos que a equipe já usa.
                      </p>
                    )}
                    {i.id === 'codigo_entrada' && dados?.codigo.pode && (
                      <LigarCodigo
                        ligado={dados.codigo.ligado}
                        aoMudar={({ ligado, valendo }) =>
                          setDados((d) => ({ ...d, codigo: { ...d.codigo, ligado }, ligados: { ...d.ligados, codigoEntrada: valendo } }))
                        }
                      />
                    )}
                  </Protecao>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </Tela>
  )
}

/* a unica protecao que se liga e desliga aqui: a saida para um dia de problema
   no e-mail. Desligar pede confirmacao */
function LigarCodigo({ ligado, aoMudar }) {
  const envio = useEnvio()
  const [desligando, setDesligando] = useState(false)
  const mudar = (novo) => envio.enviar(async () => aoMudar(await ligarCodigoDeEntrada(novo)))
  return (
    <div className="seg__ligar">
      <Erro>{envio.erro}</Erro>
      <button
        type="button"
        className="acao acao--fraca"
        disabled={envio.enviando}
        onClick={() => (ligado ? setDesligando(true) : mudar(true))}
      >
        {ligado ? 'Desligar' : 'Ligar'}
      </button>
      <Confirma
        aberto={desligando}
        titulo="Desligar o código?"
        mensagem="A senha sozinha vai abrir a conta em qualquer aparelho, de toda a equipe."
        rotuloConfirmar="Desligar"
        aoConfirmar={() => mudar(false).then(() => setDesligando(false))}
        aoFechar={() => setDesligando(false)}
      />
    </div>
  )
}

function Protecao({ item, ativa, children }) {
  const [aberta, setAberta] = useState(false)
  const idMotivo = useId()
  const [Logo, cor] = LOGOS[item.logo]
  const mostra = aberta && ativa === false
  return (
    <article className={`seg__card ${mostra ? 'is-aberto' : ''}`.trim()} data-desativada={ativa === false || undefined}>
      <div className="seg__corpo">
        <div className="qmarca">
          <span className="qlogo" style={cor ? { color: cor } : undefined} aria-hidden="true">
            <Logo size={24} />
          </span>
          <div>
            <strong className="cartaoq__titulo">{item.nome}</strong>
            <small>{item.fornecedor}</small>
          </div>
        </div>
        <p className="cartaoq__texto">{item.faz}</p>
        {children}
        {ativa === true && (
          <div className="seg__situacao">
            <Selo tom="verde">Ativo</Selo>
          </div>
        )}
        {ativa === false && (
          <button
            type="button"
            className="seg__situacao"
            aria-expanded={mostra}
            aria-controls={idMotivo}
            aria-label={`Desativado: ver o motivo de ${item.nome}`}
            onClick={() => setAberta((v) => !v)}
          >
            <Selo>Desativado</Selo>
            <ChevronDown size={20} aria-hidden="true" />
          </button>
        )}
      </div>
      {ativa === false && (
        <p id={idMotivo} className="seg__motivo" hidden={!mostra}>
          {item.motivo}
        </p>
      )}
    </article>
  )
}

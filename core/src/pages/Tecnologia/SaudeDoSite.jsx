import { useEffect, useState } from 'react'
import { CalendarClock, Check, Copy, DatabaseBackup, ExternalLink, KeyRound, ShieldAlert } from 'lucide-react'
import Button from '@/components/Button/Button'
import Modal from '@/components/Modal/Modal'
import { Erro, Selo, Tela, useCarregar, useEnvio } from '@/components/Quadro/Quadro'
import { SITUACOES_BACKUP, tamanhoBR } from '@/domain/saudeDoSite'
import { carregarSaude, chaveGuardada, fazerBackup, verChaveDoBackup } from '@/services/saudeService'
import { dataHora } from '@/utils/formato'
import './SaudeDoSite.css'

/* ============================================================
   SAUDE DO SITE (/app/excelencia/saude-do-site), em Tecnologia e
   Segurança. Atualizacao 96.

   O backup do banco: o de toda sexta, o "Fazer backup agora" e a chave de
   recuperacao, que abre o arquivo e precisa estar guardada fora do servidor.
   ============================================================ */

/* enquanto um backup roda, a tela pergunta de novo a cada tanto */
const ESPERA = 2500

export default function SaudeDoSite() {
  const { dados, setDados, erro, ler } = useCarregar(carregarSaude)
  const envio = useEnvio()
  const [chaveAberta, setChaveAberta] = useState(false)
  const fazendo = Boolean(dados?.backup.fazendo)

  useEffect(() => {
    if (!fazendo) return undefined
    const relogio = setInterval(ler, ESPERA)
    return () => clearInterval(relogio)
  }, [fazendo, ler])

  const trocarBackup = (backup) => setDados((d) => ({ ...d, backup }))
  const comecar = () => envio.enviar(async () => trocarBackup(await fazerBackup()))

  return (
    <Tela
      titulo="Saúde do Site"
      lead="Tecnologia e Segurança"
      dados={dados}
      erro={erro}
      acoes={
        dados?.pode.backup && (
          <button type="button" className="acao acao--padrao" disabled={fazendo || envio.enviando} onClick={comecar}>
            <DatabaseBackup size={16} aria-hidden="true" />
            <span>{fazendo ? 'Fazendo backup...' : 'Fazer backup agora'}</span>
          </button>
        )
      }
    >
      {dados && (
        <section className="qnivel">
          <header>
            <h2>Backup</h2>
          </header>
          <Erro>{envio.erro}</Erro>
          <Resumo backup={dados.backup} podeVerChave={dados.pode.chave} aoVerChave={() => setChaveAberta(true)} />
          <Lista backups={dados.backup.lista} />
        </section>
      )}
      {chaveAberta && <ModalChave aoGuardar={trocarBackup} aoFechar={() => setChaveAberta(false)} />}
    </Tela>
  )
}

function Resumo({ backup, podeVerChave, aoVerChave }) {
  const ultimo = backup.lista.find((b) => b.situacao === 'pronto')
  const guardada = Boolean(backup.chave?.guardadaEm)
  return (
    <ul className="quadro__grade">
      <li>
        <article className="cartaoq">
          <span className="saude__rotulo">
            <DatabaseBackup size={17} aria-hidden="true" />
            Último backup
          </span>
          <strong className="cartaoq__titulo">{ultimo ? dataHora(ultimo.inicio) : 'Nenhum ainda'}</strong>
          {ultimo && <Lugar backup={ultimo} />}
        </article>
      </li>
      <li>
        <article className="cartaoq">
          <span className="saude__rotulo">
            <CalendarClock size={17} aria-hidden="true" />
            Próximo automático
          </span>
          <strong className="cartaoq__titulo">{dataHora(backup.proximo)}</strong>
          <span className="cartaoq__meta">Toda sexta-feira</span>
        </article>
      </li>
      <li>
        <article className="cartaoq">
          <span className="saude__rotulo">
            {guardada ? <KeyRound size={17} aria-hidden="true" /> : <ShieldAlert size={17} aria-hidden="true" />}
            Chave de recuperação
          </span>
          <div className="cartaoq__topo">
            <strong className="cartaoq__titulo">{guardada ? 'Guardada' : 'Precisa ser guardada'}</strong>
            <Selo tom={guardada ? 'verde' : 'laranja'}>{guardada ? 'Em dia' : 'Pendente'}</Selo>
          </div>
          {podeVerChave ? (
            <button type="button" className="acao acao--fraca saude__ver" onClick={aoVerChave}>
              Ver a chave
            </button>
          ) : (
            <span className="cartaoq__meta">Só quem tem a permissão vê a chave</span>
          )}
        </article>
      </li>
    </ul>
  )
}

function Lugar({ backup: b }) {
  return (
    <div className="cartaoq__meta">
      {b.tamanho !== null && <span>{tamanhoBR(b.tamanho)}</span>}
      {b.url ? (
        <a href={b.url} target="_blank" rel="noreferrer" className="saude__link">
          Abrir no SharePoint
          <ExternalLink size={13} aria-hidden="true" />
        </a>
      ) : (
        <span>{b.noServidor ? 'Só no servidor' : 'Arquivo já removido'}</span>
      )}
    </div>
  )
}

function Lista({ backups }) {
  if (backups.length === 0) return <p className="dvazio">Nenhum backup feito ainda.</p>
  return (
    <ul className="quadro__lista">
      {backups.map((b) => {
        const situacao = SITUACOES_BACKUP[b.situacao]
        return (
          <li key={b.id}>
            <article className="cartaoq">
              <div className="cartaoq__topo">
                <strong className="cartaoq__titulo">{dataHora(b.inicio)}</strong>
                <Selo tom={situacao.tom}>{situacao.rotulo}</Selo>
              </div>
              <div className="cartaoq__meta">
                <span>{b.origem === 'automatico' ? 'Automático' : `Feito por ${b.por ?? 'alguém da equipe'}`}</span>
                {b.chave && <span>Chave {b.chave}</span>}
              </div>
              {b.situacao === 'pronto' && <Lugar backup={b} />}
              {b.erro && <p className="cartaoq__texto">{b.erro}</p>}
            </article>
          </li>
        )
      })}
    </ul>
  )
}

function ModalChave({ aoGuardar, aoFechar }) {
  const envio = useEnvio()
  const { enviar } = envio
  const [chave, setChave] = useState(null)
  const [copiada, setCopiada] = useState(false)
  useEffect(() => {
    enviar(async () => setChave(await verChaveDoBackup()))
  }, [enviar])

  const copiar = () =>
    navigator.clipboard
      .writeText(chave.chave)
      .then(() => setCopiada(true))
      .catch(() => setCopiada(false))
  const guardei = async () => {
    if (await enviar(async () => aoGuardar(await chaveGuardada()))) aoFechar()
  }

  return (
    <Modal aberto aoFechar={aoFechar} titulo="Chave de recuperação" largura={520}>
      <div className="saude__chave">
        <Erro>{envio.erro}</Erro>
        {chave && (
          <>
            <code>{chave.chave}</code>
            <button type="button" className="acao acao--fraca" onClick={copiar}>
              {copiada ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              <span>{copiada ? 'Copiada' : 'Copiar'}</span>
            </button>
            <p>
              Guarde num gerenciador de senhas, fora do servidor. Sem ela, o backup <strong>não abre</strong>, e ninguém consegue criar
              outra igual.
            </p>
            <div className="saude__botoes">
              <Button variant="ghost" onClick={aoFechar}>
                Fechar
              </Button>
              <Button loading={envio.enviando} onClick={guardei}>
                Já guardei
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

import { useEffect, useState } from 'react'
import { CalendarClock, Check, CircleCheck, Copy, DatabaseBackup, ExternalLink, KeyRound, Rocket, ShieldAlert, TriangleAlert } from 'lucide-react'
import Button from '@/components/Button/Button'
import Modal from '@/components/Modal/Modal'
import { Erro, Selo, Tela, useCarregar, useEnvio } from '@/components/Quadro/Quadro'
import { ORIGENS_ERRO, SITUACOES_BACKUP, tamanhoBR } from '@/domain/saudeDoSite'
import { carregarSaude, chaveGuardada, fazerBackup, resolverErro, verChaveDoBackup } from '@/services/saudeService'
import { dataHora } from '@/utils/formato'
import './SaudeDoSite.css'

/* ============================================================
   SAUDE DO SITE (/app/excelencia/saude-do-site), em Tecnologia e
   Segurança. Atualizacoes 96 e 97.

   O que quebrou (nas telas, no servidor e ao publicar) e a versao no ar.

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
        <Funcionamento
          erros={dados.erros}
          versao={dados.versao}
          podeResolver={dados.pode.resolver}
          aoMudar={(erros) => setDados((d) => ({ ...d, erros }))}
        />
      )}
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

function Funcionamento({ erros, versao, podeResolver, aoMudar }) {
  const envio = useEnvio()
  const parada = erros.find((e) => e.origem === 'publicacao')
  return (
    <section className="qnivel">
      <header>
        <h2>Funcionamento</h2>
      </header>
      <Erro>{envio.erro}</Erro>
      <ul className="quadro__grade">
        <li>
          <article className="cartaoq">
            <span className="saude__rotulo">
              {erros.length ? <TriangleAlert size={17} aria-hidden="true" /> : <CircleCheck size={17} aria-hidden="true" />}
              Erros abertos
            </span>
            <strong className="cartaoq__titulo">{erros.length || 'Nenhum'}</strong>
          </article>
        </li>
        {versao && (
          <li>
            <article className="cartaoq">
              <span className="saude__rotulo">
                <Rocket size={17} aria-hidden="true" />
                Versão no ar
              </span>
              <div className="cartaoq__topo">
                <strong className="cartaoq__titulo">{dataHora(versao.data)}</strong>
                <Selo tom={parada ? 'vermelho' : 'verde'}>{parada ? 'A nova falhou' : 'Em dia'}</Selo>
              </div>
              <span className="cartaoq__meta">{versao.titulo}</span>
            </article>
          </li>
        )}
      </ul>
      {erros.length > 0 && (
        <ul className="quadro__lista">
          {erros.map((e) => (
            <li key={e.id}>
              <CartaoErro
                erro={e}
                enviando={envio.enviando}
                aoResolver={podeResolver ? () => envio.enviar(async () => aoMudar(await resolverErro(e.id))) : null}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function CartaoErro({ erro: e, enviando, aoResolver }) {
  const [copiado, setCopiado] = useState(false)
  /* o que quem conserta precisa ver, num texto so */
  const copiar = () =>
    navigator.clipboard
      .writeText([`${ORIGENS_ERRO[e.origem]}: ${e.onde}`, e.mensagem, `${e.vezes}x, última em ${dataHora(e.ultima)}`, e.navegador, e.detalhe].filter(Boolean).join('\n'))
      .then(() => setCopiado(true))
      .catch(() => setCopiado(false))
  return (
    <article className="cartaoq">
      <div className="cartaoq__topo">
        <strong className="cartaoq__titulo">{e.origem === 'publicacao' ? 'Versão nova do site' : e.onde}</strong>
        <Selo tom="vermelho">{ORIGENS_ERRO[e.origem]}</Selo>
      </div>
      <p className="cartaoq__texto">{e.mensagem}</p>
      <div className="cartaoq__meta">
        <span>{e.vezes === 1 ? '1 vez' : `${e.vezes} vezes`}</span>
        <span>Última em {dataHora(e.ultima)}</span>
        {e.pessoa && <span>Com {e.pessoa}</span>}
        {e.navegador && <span>{e.navegador}</span>}
      </div>
      <div className="saude__acoes">
        <button type="button" className="acao acao--fraca" onClick={copiar}>
          {copiado ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
          <span>{copiado ? 'Copiado' : 'Copiar o erro'}</span>
        </button>
        {aoResolver && (
          <button type="button" className="acao acao--fraca" disabled={enviando} onClick={aoResolver}>
            <CircleCheck size={16} aria-hidden="true" />
            <span>Resolvido</span>
          </button>
        )}
      </div>
    </article>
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

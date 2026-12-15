import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Search } from 'lucide-react'
import Avatar from '@/components/Avatar/Avatar'
import Button from '@/components/Button/Button'
import Modal from '@/components/Modal/Modal'
import { useDados } from '@/context/DadosContext'
import { semAcento } from '@/domain/busca'
import { carregarFormularios, carregarPessoas, criarFormulario, enviarFormulario } from '@/services/formulariosService'
import '@/components/FormularioCliente/FormularioCliente.css'
import './ModalEnviarEquipe.css'

/* ============================================================
   "Enviar formulário para colaborador" (atualizacao 75) — o mesmo caminho
   do formulario do cliente:

     1. o formulario: um dos que ja existem, ou um novo, que abre o editor;
     2. para quem: um a um, o setor inteiro ou todos;
     3. automatico (Teams, e-mail, WhatsApp e o sino do site) ou manual (so
        os links, e quem pediu leva a cada um);
     4. o que saiu para cada pessoa, com os links para copiar.

   Aberto de dentro do editor (`formulario`), comeca no passo 2.
   ============================================================ */

export const MEIOS = [
  { id: 'teams', rotulo: 'Teams', desligado: 'O Teams não está conectado (Configurações)' },
  { id: 'email', rotulo: 'E-mail', desligado: 'E-mail não configurado neste servidor' },
  { id: 'whatsapp', rotulo: 'WhatsApp', desligado: 'WhatsApp ainda não conectado' },
]
export const NOME_DO_MEIO = { sino: 'sino do site', teams: 'Teams', email: 'e-mail', whatsapp: 'WhatsApp' }

const SITUACAO = {
  aguardando: { rotulo: 'falta responder', cor: 'amarelo' },
  respondeu: { rotulo: 'já respondeu', cor: 'verde' },
  enviado: { rotulo: 'já recebeu', cor: 'amarelo' },
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`

/** Copia o texto; devolve se deu. */
export async function copiarTexto(texto) {
  try {
    await navigator.clipboard.writeText(texto)
    return true
  } catch {
    return false
  }
}

export function CopiarLink({ link, rotulo = 'Copiar link' }) {
  const [feito, setFeito] = useState(false)
  useEffect(() => {
    if (!feito) return undefined
    const t = setTimeout(() => setFeito(false), 1800)
    return () => clearTimeout(t)
  }, [feito])
  return (
    <button type="button" className="fc__link-botao" onClick={async () => setFeito(await copiarTexto(link))}>
      {feito ? 'Copiado!' : rotulo}
    </button>
  )
}

/** Os canais com o que esta desligado travado e explicado (tambem no lembrete). */
export function EscolhaDeMeios({ canais, meios, aoMudar }) {
  return (
    <ul className="fc__escolhas" aria-label="Por onde avisar">
      <li>
        <label className="fc__escolha ee-sempre">
          <input type="checkbox" checked disabled readOnly />
          <span>
            <strong>Sino do site</strong>
            <em>Vai sempre, e no celular de quem ligou as notificações</em>
          </span>
        </label>
      </li>
      {MEIOS.map((m) => (
        <li key={m.id}>
          <label className={`fc__escolha ${canais[m.id] ? '' : 'is-travada'}`.trim()}>
            <input
              type="checkbox"
              checked={canais[m.id] && meios.includes(m.id)}
              disabled={!canais[m.id]}
              onChange={(e) => aoMudar(e.target.checked ? [...meios, m.id] : meios.filter((x) => x !== m.id))}
            />
            <span>
              <strong>{m.rotulo}</strong>
              {!canais[m.id] && <em>{m.desligado}</em>}
            </span>
          </label>
        </li>
      ))}
    </ul>
  )
}

function EscolhaDoFormulario({ lista, escolhido, aoEscolher, aoCriar, ocupado }) {
  const [busca, setBusca] = useState('')
  const achados = (lista ?? []).filter((f) => semAcento(f.titulo).includes(semAcento(busca)))
  return (
    <>
      <button type="button" className="fc__modo ee-novo" onClick={aoCriar} disabled={ocupado}>
        <strong>
          <Plus size={17} aria-hidden="true" /> Criar um formulário novo
        </strong>
        <span>Monte as perguntas aqui no site: texto, opções, notas, imagens.</span>
      </button>
      {lista === null && <p className="fc__nota">Carregando...</p>}
      {lista?.length > 6 && (
        <label className="procura ee-busca">
          <Search size={16} aria-hidden="true" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar formulário" aria-label="Procurar formulário" />
        </label>
      )}
      {lista?.length > 0 && (
        <ul className="fc__escolhas ee-rola" role="radiogroup" aria-label="Formulário">
          {achados.map((f) => {
            const porque = f.encerradoEm ? 'Encerrado' : f.perguntas === 0 ? 'Ainda sem perguntas' : null
            return (
              <li key={f.id}>
                <label className={`fc__escolha ${porque ? 'is-travada' : ''}`.trim()}>
                  <input
                    type="radio"
                    name="formulario"
                    checked={escolhido === f.id}
                    disabled={Boolean(porque)}
                    onChange={() => aoEscolher(f.id)}
                  />
                  <span>
                    <strong>{f.titulo || 'Formulário sem título'}</strong>
                    <em>
                      {porque ??
                        [
                          plural(f.perguntas, 'pergunta', 'perguntas'),
                          f.anonimo && 'anônimo',
                          f.enviados > 0 && `${f.respondidos} de ${f.enviados} responderam`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                    </em>
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

function EscolhaDePessoas({ pessoas, escolhidas, aoMudar }) {
  const { pessoaPorId } = useDados()
  const [busca, setBusca] = useState('')
  const [setor, setSetor] = useState('')

  const setores = useMemo(() => {
    const mapa = new Map()
    for (const p of pessoas) if (p.setorId) mapa.set(p.setorId, p.setor)
    return [...mapa].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  }, [pessoas])

  const visiveis = pessoas.filter(
    (p) =>
      (!setor || p.setorId === setor) &&
      (!busca || semAcento(`${p.nome} ${p.cargo ?? ''} ${p.setor ?? ''}`).includes(semAcento(busca))),
  )
  /* o "todos" nao puxa quem ja respondeu: mandar de novo abre uma segunda
     resposta, e isso so de proposito */
  const doTodos = visiveis.filter((p) => p.situacao !== 'respondeu').map((p) => p.id)
  const todos = doTodos.length > 0 && doTodos.every((id) => escolhidas.includes(id))
  const alternar = (id) => aoMudar(escolhidas.includes(id) ? escolhidas.filter((x) => x !== id) : [...escolhidas, id])

  return (
    <>
      <label className="procura ee-busca">
        <Search size={16} aria-hidden="true" />
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar por nome, cargo ou setor" aria-label="Procurar pessoa" />
      </label>
      <div className="ee-setores" role="group" aria-label="Setor">
        {[{ id: '', nome: 'Todos os setores' }, ...setores].map((s) => (
          <button
            key={s.id || 'todos'}
            type="button"
            className={`chip ${setor === s.id ? 'is-atual' : ''}`.trim()}
            aria-pressed={setor === s.id}
            onClick={() => setSetor(s.id)}
          >
            {s.nome}
          </button>
        ))}
      </div>
      <label className="ee-todos">
        <input
          type="checkbox"
          checked={todos}
          disabled={doTodos.length === 0}
          ref={(el) => {
            if (el) el.indeterminate = !todos && doTodos.some((id) => escolhidas.includes(id))
          }}
          onChange={() =>
            aoMudar(todos ? escolhidas.filter((id) => !doTodos.includes(id)) : [...new Set([...escolhidas, ...doTodos])])
          }
        />
        <span>
          Selecionar {busca || setor ? 'os da lista' : 'todos'} ({doTodos.length})
        </span>
        <strong>{plural(escolhidas.length, 'escolhida', 'escolhidas')}</strong>
      </label>
      <ul className="ee-pessoas">
        {visiveis.map((p) => (
          <li key={p.id}>
            <label className="ee-pessoa">
              <input type="checkbox" checked={escolhidas.includes(p.id)} onChange={() => alternar(p.id)} />
              <Avatar nome={p.nome} foto={pessoaPorId(p.id)?.foto} tamanho={30} />
              <span className="ee-pessoa__nome">
                <strong>{p.nome}</strong>
                <em>{[p.cargo, p.setor].filter(Boolean).join(' · ')}</em>
              </span>
              {p.situacao && (
                <span className={`fc__estado fc__estado--${SITUACAO[p.situacao].cor}`}>{SITUACAO[p.situacao].rotulo}</span>
              )}
            </label>
          </li>
        ))}
        {visiveis.length === 0 && <li className="fc__nota">Ninguém com esse nome.</li>}
      </ul>
    </>
  )
}

/** O que saiu para cada pessoa, e os links. */
export function ResultadoDoEnvio({ resultados, manual }) {
  const semNada = resultados.filter((r) => r.falhas.length > 0)
  return (
    <>
      {semNada.length > 0 && (
        <div className="fc__aviso">
          <strong>Não saiu por todos os caminhos:</strong>
          <ul className="ee-falhas">
            {semNada.map((r) => (
              <li key={r.envioId}>
                {r.nome}: {r.falhas.map((x) => x.motivo).join(', ')}
                {r.meios.length > 0 && ` (foi pelo ${r.meios.map((m) => NOME_DO_MEIO[m]).join(' e ')})`}
              </li>
            ))}
          </ul>
        </div>
      )}
      <ul className="ee-links">
        {resultados.map((r) => (
          <li key={r.envioId}>
            <span>
              <strong>{r.nome}</strong>
              {!manual && r.meios.length > 0 && <em>{r.meios.map((m) => NOME_DO_MEIO[m]).join(', ')}</em>}
            </span>
            <CopiarLink link={r.link} />
          </li>
        ))}
      </ul>
      {resultados.length > 1 && (
        <CopiarLink link={resultados.map((r) => `${r.nome}: ${r.link}`).join('\n')} rotulo="Copiar todos os links" />
      )}
    </>
  )
}

/**
 * `formulario`: { id, titulo, anonimo } fixa o formulario (o editor).
 * `aoEnviar()` avisa a tela de tras que ha envio novo.
 */
export default function ModalEnviarEquipe({ aberto, aoFechar, formulario = null, aoEnviar }) {
  const navegar = useNavigate()
  const [passo, setPasso] = useState('formulario')
  const [lista, setLista] = useState(null)
  const [escolhido, setEscolhido] = useState(null)
  const [destino, setDestino] = useState(null)
  const [pessoas, setPessoas] = useState([])
  const [meios, setMeios] = useState([])
  const [manual, setManual] = useState(false)
  const [recado, setRecado] = useState('')
  const [feito, setFeito] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')

  /** Faz `acao` com a espera e o erro na tela. */
  const tentar = async (acao) => {
    setOcupado(true)
    setErro('')
    try {
      await acao()
    } catch (e) {
      setErro(e.message)
    } finally {
      setOcupado(false)
    }
  }

  const buscarPessoas = (id) =>
    tentar(async () => {
      const d = await carregarPessoas(id)
      setDestino(d)
      setMeios(MEIOS.filter((m) => m.id !== 'whatsapp' && d.canais[m.id]).map((m) => m.id))
      setPasso('pessoas')
    })

  /* abre do comeco a cada vez */
  useEffect(() => {
    if (!aberto) return
    setPasso(formulario ? 'pessoas' : 'formulario')
    setEscolhido(formulario?.id ?? null)
    setDestino(null)
    setPessoas([])
    setManual(false)
    setRecado('')
    setFeito(null)
    setErro('')
    if (formulario) buscarPessoas(formulario.id)
    else {
      setLista(null)
      tentar(async () => setLista(await carregarFormularios()))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto])

  const f = formulario ?? lista?.find((x) => x.id === escolhido) ?? null

  const criar = () =>
    tentar(async () => {
      const novo = await criarFormulario()
      aoFechar()
      navegar(`/app/avaliacoes/formularios/${novo.id}`)
    })

  const enviar = () =>
    tentar(async () => {
      const r = await enviarFormulario(escolhido, { pessoas, meios, recado, soLinks: manual })
      setFeito(r)
      setPasso('feito')
      aoEnviar?.()
    })

  const n = feito?.resultados.length ?? 0

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Enviar formulário para colaborador"
      subtitulo={passo === 'formulario' ? 'Escolha o formulário' : f?.titulo || 'Formulário sem título'}
      largura={600}
    >
      <div className="fc">
        {passo === 'formulario' && (
          <EscolhaDoFormulario lista={lista} escolhido={escolhido} aoEscolher={setEscolhido} aoCriar={criar} ocupado={ocupado} />
        )}

        {passo === 'pessoas' &&
          (destino ? (
            <EscolhaDePessoas pessoas={destino.pessoas} escolhidas={pessoas} aoMudar={setPessoas} />
          ) : (
            !erro && <p className="fc__nota">Carregando...</p>
          ))}

        {passo === 'envio' && (
          <>
            <p className="fc__pergunta">Como enviar para {plural(pessoas.length, 'pessoa', 'pessoas')}?</p>
            <div className="fc__modos" role="radiogroup" aria-label="Como enviar">
              {[
                { v: false, rotulo: 'Automático', texto: 'O sistema avisa cada um, com o link dele.' },
                { v: true, rotulo: 'Manual', texto: 'Só gera os links, e você manda a cada um.' },
              ].map((m) => (
                <button
                  key={m.rotulo}
                  type="button"
                  role="radio"
                  aria-checked={manual === m.v}
                  className={`fc__modo ${manual === m.v ? 'is-escolhido' : ''}`.trim()}
                  onClick={() => setManual(m.v)}
                >
                  <strong>{m.rotulo}</strong>
                  <span>{m.texto}</span>
                </button>
              ))}
            </div>
            {!manual && (
              <>
                <EscolhaDeMeios canais={destino.canais} meios={meios} aoMudar={setMeios} />
                <label className="ee-recado">
                  <span>Recado (opcional)</span>
                  <textarea
                    rows={2}
                    maxLength={600}
                    value={recado}
                    onChange={(e) => setRecado(e.target.value)}
                    placeholder="Ex.: Responda até sexta, leva dois minutos."
                  />
                </label>
              </>
            )}
            <p className="fc__nota fc__fraco">
              {f?.anonimo
                ? 'Anônimo: você vê quantos responderam, sem saber quem.'
                : 'Cada pessoa recebe um link só dela, e a resposta vem com o nome.'}
            </p>
          </>
        )}

        {passo === 'feito' && (
          <>
            {n > 0 ? (
              <p className="fc__ok">
                {manual ? `${plural(n, 'link gerado', 'links gerados')}. Mande a cada pessoa o dela.` : `Enviado para ${plural(n, 'pessoa', 'pessoas')}.`}
              </p>
            ) : (
              <p className="fc__aviso">Ninguém novo para receber: quem você escolheu já respondeu.</p>
            )}
            {n > 0 && feito.foraDoEnvio > 0 && <p className="fc__nota">{plural(feito.foraDoEnvio, 'pessoa ficou', 'pessoas ficaram')} de fora: já tinham respondido.</p>}
            {n > 0 && <ResultadoDoEnvio resultados={feito.resultados} manual={manual} />}
          </>
        )}

        {erro && (
          <p className="fc__erro" role="alert">
            {erro}
          </p>
        )}

        <footer className="fc__acoes">
          {passo === 'formulario' && (
            <>
              <Button variant="ghost" onClick={aoFechar}>
                Cancelar
              </Button>
              <Button onClick={() => buscarPessoas(escolhido)} loading={ocupado} disabled={!escolhido}>
                Continuar
              </Button>
            </>
          )}
          {passo === 'pessoas' && (
            <>
              <Button variant="ghost" onClick={() => (formulario ? aoFechar() : setPasso('formulario'))}>
                {formulario ? 'Cancelar' : 'Voltar'}
              </Button>
              <Button onClick={() => setPasso('envio')} disabled={pessoas.length === 0}>
                Continuar
              </Button>
            </>
          )}
          {passo === 'envio' && (
            <>
              <Button variant="ghost" onClick={() => setPasso('pessoas')} disabled={ocupado}>
                Voltar
              </Button>
              <Button onClick={enviar} loading={ocupado}>
                {manual ? 'Gerar os links' : 'Enviar'}
              </Button>
            </>
          )}
          {passo === 'feito' && <Button onClick={aoFechar}>Fechar</Button>}
        </footer>
      </div>
    </Modal>
  )
}

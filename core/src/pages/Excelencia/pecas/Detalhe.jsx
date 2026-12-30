import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, ExternalLink, FileText, Paperclip, Pencil, Plus, Trash2 } from 'lucide-react'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import { CampoArea, CampoSelecao } from '@/components/Campo/Campo'
import { Erro, Selo, emOpcoes, useEnvio } from '@/components/Quadro/Quadro'
import { useDados } from '@/context/DadosContext'
import { TELAS_EXCELENCIA } from '@/domain/excelencia'
import { ACEITA_LICENCA, LIMITE_ARQUIVO_LICENCA } from '@/domain/licencas'
import {
  MODULO_POR_ID,
  RESULTADOS_ITEM,
  atrasado,
  conformidade,
  permissaoDeEditar,
  permissaoDeVer,
  situacaoDe,
  situacoesPossiveis,
  travado,
} from '@/domain/registrosExcelencia'
import {
  carregarRegistro,
  comentar,
  enderecoDoArquivo,
  enviarArquivo,
  excluirArquivo,
  excluirRegistro,
  mudarRegistro,
} from '@/services/excelenciaService'
import { dataBR, dataHora } from '@/utils/formato'
import { Campo } from './Formulario'
import { useEmTexto } from './valores'
import Medicoes from './Medicoes'

/* ============================================================
   O registro aberto: o que ele diz, o andamento, as listas para marcar, as
   medicoes, os arquivos, o que esta ligado a ele e a conversa.

   Quem edita a tela muda tudo; o responsavel, a situacao e o andamento; quem
   so ve, comenta.
   ============================================================ */

/* de onde pode nascer um plano de acao ou uma ocorrencia */
const GERAM_PLANO = new Set(['reclamacoes-e-sugestoes', 'auditorias', 'ocorrencias', 'melhorias', 'riscos', 'indicadores', 'metas', 'relacionamento', 'planejamento'])
const nomeDaTela = (id) => TELAS_EXCELENCIA.find((t) => t.id === id)?.rotulo ?? id

export default function Detalhe({ registro: r, ctx, extra, aoFechar }) {
  const modulo = MODULO_POR_ID[r.modulo]
  const { pode } = useDados()
  const emTexto = useEmTexto(ctx.opcoes)
  const [mais, setMais] = useState(null) // { ligados, notas }
  const [erroMais, setErroMais] = useState('')
  const [excluindo, setExcluindo] = useState(false)
  const { enviando, erro, enviar } = useEnvio()
  const editar = ctx.pode.editar
  const executa = editar || r.responsavelId === ctx.eu
  const fechado = travado(r)

  const reler = useCallback(
    () =>
      carregarRegistro({ modulo: r.modulo, id: r.id })
        .then(({ ligados, notas }) => {
          setMais({ ligados, notas })
          setErroMais('')
        })
        .catch((falha) => setErroMais(falha.message)),
    [r.modulo, r.id],
  )
  /* o que muda no registro (a situacao, um voto) escreve no historico dele */
  useEffect(() => {
    reler()
  }, [reler, r.atualizadoEm, r.respostas.length])

  const salvar = (campos) => enviar(async () => ctx.trocar(await mudarRegistro(r, campos)))
  const situacao = situacaoDe(r)
  /* o que esta no formulario do andamento nao se repete em cima; o link
     fica, que la ele so se edita */
  const mostra = (c) => c.tipo === 'link' || !c.executa || !executa || fechado
  const linhas = [
    ['Cliente', r.cliente],
    ['Obra', r.obra],
    /* as pessoas que aprovam aparecem na Aprovação, com a resposta de cada uma */
    ...modulo.campos.filter((c) => !['etapas', 'marcas', 'verificacao', 'area', 'link', 'pessoas'].includes(c.tipo) && mostra(c)).map((c) => [c.rotulo, emTexto(c, r)]),
    [modulo.responsavel?.rotulo, r.responsavel],
    [modulo.prazo?.rotulo, dataBR(r.prazo)],
  ].filter(([rotulo, valor]) => rotulo && valor)
  const textos = modulo.campos.filter((c) => ['area', 'link'].includes(c.tipo) && r.dados[c.id] && mostra(c))
  const podeCriar = (id) => pode(permissaoDeVer(id)) && pode(permissaoDeEditar(id))
  const criarDaqui = (id, inicial) =>
    ctx.criarEm(id, { ...inicial, origemId: r.id, origem: `A partir de: ${r.titulo}`, clienteId: r.clienteId, obraId: r.obraId })

  return (
    <Modal aberto aoFechar={aoFechar} titulo={r.titulo} subtitulo={nomeDaTela(r.modulo)} largura={760}>
      <div className="exc-detalhe">
        <div className="cartaoq__meta">
          <Selo tom={situacao.tom}>{situacao.rotulo}</Selo>
          {atrasado(r, ctx.hoje) && <Selo tom="vermelho">Atrasado</Selo>}
          <span>
            Criado {r.criadoPor ? `por ${r.criadoPor} ` : ''}em {dataHora(r.criadoEm).split(' às ')[0]}
          </span>
        </div>

        {linhas.length > 0 && (
          <dl className="exc-fatos">
            {linhas.map(([rotulo, valor]) => (
              <div key={rotulo}>
                <dt>{rotulo}</dt>
                <dd>{valor}</dd>
              </div>
            ))}
          </dl>
        )}

        {textos.map((c) => (
          <section key={c.id}>
            <h3>{c.rotulo}</h3>
            {c.tipo === 'link' ? (
              <a className="dlink" href={r.dados[c.id]} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={14} aria-hidden="true" />
                Abrir
              </a>
            ) : (
              <p className="cartaoq__texto">{r.dados[c.id]}</p>
            )}
          </section>
        ))}

        {r.dados.etapas?.length > 0 && <Etapas etapas={r.dados.etapas} />}
        {r.dados.acoes?.length > 0 && (
          <section>
            <h3>Ações</h3>
            <ul className="qacoes">
              {r.dados.acoes.map((a, i) => (
                <li key={i}>
                  <label className={a.feita ? 'is-feita' : ''}>
                    <input
                      type="checkbox"
                      checked={a.feita}
                      disabled={!executa || enviando}
                      onChange={() => salvar({ dados: { acoes: r.dados.acoes.map((x, n) => (n === i ? { ...x, feita: !x.feita } : x)) } })}
                    />
                    {a.texto}
                  </label>
                </li>
              ))}
            </ul>
          </section>
        )}
        {r.dados.itens?.length > 0 && (
          <Verificacao
            itens={r.dados.itens}
            executa={executa && !situacao.fim}
            enviando={enviando}
            aoSalvar={(itens) => salvar({ dados: { itens } })}
            aoAbrirOcorrencia={
              podeCriar('ocorrencias') &&
              ((item) => criarDaqui('ocorrencias', { titulo: item.texto.slice(0, 200), dados: { descricao: item.observacao, setor: r.dados.setor ?? '' } }))
            }
          />
        )}

        {extra?.(r)}
        {modulo.valores && <Medicoes registro={r} executa={executa} aoTrocar={ctx.trocar} />}
        <Erro>{erro}</Erro>
        {executa && <Andamento key={`${r.id}-${r.atualizadoEm}`} registro={r} fechado={fechado} enviando={enviando} aoSalvar={salvar} />}

        <Arquivos registro={r} executa={executa} aoTrocar={ctx.trocar} />

        {(mais?.ligados.length > 0 || (GERAM_PLANO.has(r.modulo) && podeCriar('planos-de-acao'))) && (
          <section>
            <h3>Ligados a este</h3>
            {mais?.ligados.length > 0 && (
              <ul className="exc-ligados">
                {mais.ligados.map((l) => {
                  const s = situacaoDe(l)
                  return (
                    <li key={l.id}>
                      <button type="button" className="dlink" onClick={() => ctx.irPara(l)}>
                        {l.titulo}
                      </button>
                      <small>{l.origem ? `Veio de ${nomeDaTela(l.modulo)}` : nomeDaTela(l.modulo)}</small>
                      <Selo tom={s.tom}>{s.rotulo}</Selo>
                    </li>
                  )
                })}
              </ul>
            )}
            {GERAM_PLANO.has(r.modulo) && podeCriar('planos-de-acao') && (
              <button type="button" className="acao acao--fraca exc-cabe" onClick={() => criarDaqui('planos-de-acao', { dados: { porque: r.titulo } })}>
                <Plus size={15} aria-hidden="true" />
                Criar plano de ação
              </button>
            )}
          </section>
        )}

        <Conversa registro={r} notas={mais?.notas} erro={erroMais} aoComentar={reler} />

        {editar && (
          <footer className="quadro-form__rodape">
            <button type="button" className="acao acao--fraca quadro-form__esquerda" onClick={() => setExcluindo(true)}>
              Excluir
            </button>
            {!fechado && (
              <button type="button" className="acao acao--padrao" onClick={() => ctx.editar(r)}>
                <Pencil size={15} aria-hidden="true" />
                Editar
              </button>
            )}
          </footer>
        )}
      </div>
      <Confirma
        aberto={excluindo}
        nivel={1}
        titulo={`Excluir ${modulo.um.toLowerCase()}`}
        mensagem={`"${r.titulo}" sai da tela, com os arquivos, as medições e os comentários. Não dá para desfazer.`}
        rotuloConfirmar="Excluir"
        aoConfirmar={() =>
          enviar(async () => {
            await excluirRegistro(r)
            aoFechar()
            ctx.tirar(r.id)
          })
        }
        aoFechar={() => setExcluindo(false)}
      />
    </Modal>
  )
}

function Etapas({ etapas }) {
  return (
    <section>
      <h3>Passo a passo</h3>
      <ol className="exc-fluxo">
        {etapas.map((e, i) => (
          <li key={i}>
            <span aria-hidden="true">{i + 1}</span>
            <div>
              <strong>{e.texto}</strong>
              {e.quem && <small>{e.quem}</small>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

/** A lista de verificacao: marcar salva na hora; a observacao, ao sair do campo. */
function Verificacao({ itens, executa, enviando, aoSalvar, aoAbrirOcorrencia }) {
  const conta = conformidade(itens)
  const trocar = (i, mudanca) => aoSalvar(itens.map((x, n) => (n === i ? { ...x, ...mudanca } : x)))
  return (
    <section>
      <h3>
        Lista de verificação
        {conta.porcento !== null && ` · ${conta.porcento}% conforme`}
      </h3>
      <ul className="exc-verificacao">
        {itens.map((item, i) => {
          const resultado = RESULTADOS_ITEM.find((x) => x.id === item.resultado)
          return (
            <li key={i}>
              <div className="exc-verificacao__topo">
                <strong>{item.texto}</strong>
                {!executa && (resultado ? <Selo tom={resultado.tom}>{resultado.rotulo}</Selo> : <Selo>Não verificado</Selo>)}
              </div>
              {executa && (
                <div className="dtrocar" role="group" aria-label={`Resultado de ${item.texto}`}>
                  {RESULTADOS_ITEM.map((x) => (
                    <button
                      key={x.id}
                      type="button"
                      className="quadro-tom exc-resultado"
                      data-tom={x.tom}
                      aria-pressed={item.resultado === x.id}
                      disabled={enviando}
                      onClick={() => trocar(i, { resultado: item.resultado === x.id ? '' : x.id })}
                    >
                      {x.rotulo}
                    </button>
                  ))}
                </div>
              )}
              {executa && item.resultado ? (
                <input
                  key={item.observacao}
                  className="campo__controle"
                  defaultValue={item.observacao}
                  maxLength={1000}
                  aria-label={`Observação de ${item.texto}`}
                  placeholder="O que foi visto"
                  onBlur={(e) => e.target.value.trim() !== item.observacao && trocar(i, { observacao: e.target.value })}
                />
              ) : (
                item.observacao && <p className="cartaoq__texto">{item.observacao}</p>
              )}
              {item.resultado === 'nao_conforme' && aoAbrirOcorrencia && (
                <button type="button" className="dlink" onClick={() => aoAbrirOcorrencia(item)}>
                  Abrir ocorrência
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** A situacao e os campos de quem executa, num formulario so. */
function Andamento({ registro: r, fechado, enviando, aoSalvar }) {
  const modulo = MODULO_POR_ID[r.modulo]
  const situacoes = situacoesPossiveis(r)
  const campos = fechado ? [] : modulo.campos.filter((c) => c.executa && !['marcas', 'verificacao'].includes(c.tipo))
  const [form, setForm] = useState(() => ({ situacao: r.situacao, ...Object.fromEntries(campos.map((c) => [c.id, r.dados[c.id] ?? ''])) }))
  if (situacoes.length < 2 && campos.length === 0) return null
  const mudou = form.situacao !== r.situacao || campos.some((c) => form[c.id] !== (r.dados[c.id] ?? ''))
  return (
    <form
      className="exc-andamento"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        const { situacao, ...dados } = form
        aoSalvar({ situacao, dados })
      }}
    >
      <h3>Andamento</h3>
      <div className="exc-grade">
        <CampoSelecao
          rotulo="Situação"
          opcoes={emOpcoes(situacoes)}
          value={form.situacao}
          onChange={(e) => setForm((f) => ({ ...f, situacao: e.target.value }))}
          disabled={situacoes.length < 2}
        />
        {campos.map((c) => (
          <div key={c.id} className={['area', 'link'].includes(c.tipo) ? 'is-largo' : undefined}>
            <Campo campo={c} valor={form[c.id]} aoMudar={(v) => setForm((f) => ({ ...f, [c.id]: v }))} />
          </div>
        ))}
      </div>
      <Button type="submit" loading={enviando} disabled={!mudou}>
        Salvar andamento
      </Button>
    </form>
  )
}

function Arquivos({ registro: r, executa, aoTrocar }) {
  const entrada = useRef(null)
  const [recado, setRecado] = useState('')
  const { enviando, erro, enviar } = useEnvio()
  const escolher = (e) => {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo) return
    setRecado(arquivo.size > LIMITE_ARQUIVO_LICENCA ? 'O arquivo passa de 10 MB.' : '')
    if (arquivo.size <= LIMITE_ARQUIVO_LICENCA) enviar(async () => aoTrocar(await enviarArquivo(r, arquivo)))
  }
  if (!executa && r.arquivos.length === 0) return null
  return (
    <section>
      <h3>Arquivos</h3>
      {r.arquivos.length > 0 && (
        <ul className="exc-ligados">
          {r.arquivos.map((a) => (
            <li key={a.id}>
              <a className="dlink" href={enderecoDoArquivo(r, a.id)} target="_blank" rel="noopener noreferrer">
                <FileText size={14} aria-hidden="true" />
                {a.nome}
              </a>
              {executa && (
                <button type="button" className="exc-lista__botao" disabled={enviando} aria-label={`Excluir ${a.nome}`} onClick={() => enviar(async () => aoTrocar(await excluirArquivo(r, a.id)))}>
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {executa && (
        <button type="button" className="acao acao--fraca exc-cabe" disabled={enviando} onClick={() => entrada.current.click()}>
          <Paperclip size={15} aria-hidden="true" />
          {enviando ? 'Enviando...' : 'Anexar arquivo'}
        </button>
      )}
      <input ref={entrada} type="file" className="sr-only" tabIndex={-1} aria-label="Anexar arquivo" accept={ACEITA_LICENCA} onChange={escolher} />
      <Erro>{recado || erro}</Erro>
    </section>
  )
}

function Conversa({ registro, notas, erro, aoComentar }) {
  const [texto, setTexto] = useState('')
  const envio = useEnvio()
  return (
    <section>
      <h3>Comentários e histórico</h3>
      <Erro>{erro || envio.erro}</Erro>
      {notas?.length > 0 && (
        <ul className="qconversa">
          {notas.map((n) => (
            <li key={n.id} className={n.tipo === 'mudanca' ? 'is-interna' : ''}>
              <small>
                {n.autor} · {dataHora(n.em)}
              </small>
              {n.texto}
            </li>
          ))}
        </ul>
      )}
      <form
        className="exc-comentar"
        onSubmit={(e) => {
          e.preventDefault()
          envio.enviar(async () => {
            await comentar(registro, texto)
            setTexto('')
            await aoComentar()
          })
        }}
      >
        <CampoArea aria-label="Comentário" placeholder="Escreva um comentário" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={2000} linhas={1} />
        <Button type="submit" loading={envio.enviando} disabled={!texto.trim()}>
          Comentar
        </Button>
      </form>
    </section>
  )
}

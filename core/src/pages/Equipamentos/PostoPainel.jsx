import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Archive, Armchair, ChevronLeft, ChevronRight, Monitor, Plus, Search, X } from 'lucide-react'
import Avatar from '@/components/Avatar/Avatar'
import Seletor from '@/components/Seletor/Seletor'
import { detalheDoEquipamento, marcaDoEquipamento, quemUsaOEquipamento, rotuloDaSituacao, setorDeQuemUsa, tipoDoEquipamento, tituloDoEquipamento } from '@/domain/equipamentos'
import { dataBR } from '@/utils/formato'
import Aparelho, { aparelhoPrincipal } from './Aparelho'

const semAcento = (t) =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/* "Notebook · Dell" — embaixo da TAG, que e o titulo ("Notebook · Sem TAG" sem ela) */
const subtitulo = (item) => [tipoDoEquipamento(item), detalheDoEquipamento(item)].filter(Boolean).join(' · ')

/**
 * O POSTO aberto, como o Buscar do iPhone: o cartao com a lista dos itens
 * que estao ali (o icone redondo, o nome e a setinha); tocar num item abre
 * as informacoes dele, com Trocar, Alterar e Retirar. Em cima, quem senta
 * ali (a cadeira) — escolhido na lista da equipe. "Colocar item" lista
 * todos os disponiveis (tambem os que estao num assento vazio ou no
 * armario, que saem de la). Em uso so com alguem: a pessoa do cadastro ou
 * quem senta no assento. Quando a pessoa sai do assento, os itens com ela
 * de responsavel vao junto; os sem responsavel ficam (a linha deles diz).
 *
 * No computador e um painel a direita; no celular, a folha que sobe de
 * baixo. Nao grava nada sozinho: cada gesto chama a Planta.
 */
export default function PostoPainel({
  posto,
  sala,
  itens,
  todos,
  equipe,
  /* quem pode sentar aqui (so quem nao esta em outro assento); sem, a equipe toda */
  opcoesDePessoa = null,
  /* onde o item esta na planta ("Sala Principal · Armário"); null = sem lugar */
  ondeEsta = () => null,
  rotulo,
  podeEditar,
  podeEditarItem,
  aoFechar,
  aoMudarPessoa,
  aoPor,
  aoRetirar,
  aoAlterarItem,
  aoNovoItem,
}) {
  const [tela, setTela] = useState({ nome: 'lista' })
  const [busca, setBusca] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')

  /* outro posto: volta para a lista */
  useEffect(() => {
    setTela({ nome: 'lista' })
    setBusca('')
    setErro('')
  }, [posto?.id])

  useEffect(() => {
    if (!posto) return undefined
    const tecla = (e) => {
      /* com um pop-up aberto por cima (o Alterar), o Esc e dele */
      if (e.key !== 'Escape' || document.querySelector('.modal [aria-modal="true"]')) return
      aoFechar()
    }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [posto, aoFechar])

  const todasAsPessoas = useMemo(
    () =>
      [
        { valor: '', rotulo: 'Ninguém' },
        ...equipe
          .filter((p) => p.ativo !== false)
          .map((p) => ({ valor: String(p.id), rotulo: p.nome }))
          .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR')),
      ],
    [equipe],
  )

  const pessoas = opcoesDePessoa ?? todasAsPessoas

  /* o que se pode colocar aqui, em dois grupos: TODOS os disponiveis (os
     sem lugar e os guardados no armario ou em outro posto, que saem de la)
     e, embaixo, os outros sem lugar na planta (em uso com alguem pelo
     cadastro). O que esta em uso em outro posto nao aparece — retira-se
     de la primeiro —, nem o que esta em manutencao, que volta dela antes
     (a API confere o mesmo) */
  const candidatos = useMemo(() => {
    if (tela.nome !== 'escolher') return { disponiveis: [], outros: [] }
    const alvo = semAcento(busca.trim())
    const aqui = (i) => String(i.plantaSalaId) === String(sala?.id) && i.plantaPosto === posto?.id
    const lista = todos
      .filter((i) => i.situacao !== 'baixado' && i.situacao !== 'manutencao' && !aqui(i) && (!i.plantaPosto || i.situacao === 'disponivel'))
      .filter(
        (i) =>
          !alvo ||
          semAcento([i.marca, i.modelo, i.patrimonio, i.numeroSerie, tipoDoEquipamento(i), i.responsavelNome, i.quemUsa, i.quemUsaSetor].filter(Boolean).join(' ')).includes(alvo),
      )
      .sort((a, b) => tituloDoEquipamento(a).localeCompare(tituloDoEquipamento(b), 'pt-BR'))
    return {
      disponiveis: lista.filter((i) => i.situacao === 'disponivel'),
      outros: lista.filter((i) => i.situacao !== 'disponivel'),
    }
  }, [tela.nome, todos, busca, sala?.id, posto?.id])

  if (!posto) return null

  const fazer = async (acao, depois) => {
    setOcupado(true)
    setErro('')
    try {
      await acao()
      depois?.()
    } catch (falha) {
      setErro(falha.message)
    } finally {
      setOcupado(false)
    }
  }

  const ehCadeira = posto.tipo === 'cadeira'
  const principal = aparelhoPrincipal(itens)
  const usuarioId = ehCadeira ? posto.usuarioId ?? '' : ''
  const pessoa = usuarioId ? equipe.find((p) => String(p.id) === String(usuarioId)) : null
  const item = tela.nome === 'item' ? itens.find((i) => i.id === tela.id) ?? todos.find((i) => i.id === tela.id) : null

  const titulo =
    tela.nome === 'item' && item
      ? tituloDoEquipamento(item)
      : tela.nome === 'escolher'
        ? tela.trocaCom
          ? 'Trocar por'
          : 'Colocar item'
        : rotulo

  const conteudo = (
    <>
      <button type="button" className="postoveu" aria-label="Fechar o posto" onClick={aoFechar} />
      <aside className="posto" role="dialog" aria-label={`Posto ${rotulo}`}>
        <span className="posto__puxador" aria-hidden="true" />
        <header className="posto__topo">
          {tela.nome !== 'lista' ? (
            <button
              type="button"
              className="posto__voltar"
              onClick={() => setTela(tela.nome === 'escolher' && tela.trocaCom ? { nome: 'item', id: tela.trocaCom } : { nome: 'lista' })}
            >
              <ChevronLeft size={18} aria-hidden="true" />
              {tela.nome === 'escolher' && tela.trocaCom ? 'Item' : 'Itens'}
            </button>
          ) : (
            <span className="posto__selo" aria-hidden="true">
              {/* o aparelho principal do posto, como a foto do item no Buscar */}
              {principal ? (
                <Aparelho tipo={principal.tipo} tamanho={34} />
              ) : posto.tipo === 'bloco' ? (
                <Archive size={20} strokeWidth={1.8} />
              ) : posto.equipamento ? (
                <Monitor size={20} strokeWidth={1.8} />
              ) : (
                <Armchair size={20} strokeWidth={1.8} />
              )}
            </span>
          )}
          <div className="posto__titulos">
            <h2>{titulo}</h2>
            <p>
              {sala.nome} · {ehCadeira ? 'Assento' : posto.tipo === 'bloco' ? 'Armário / móvel' : posto.equipamento ? 'Equipamento independente' : 'Assento avulso'}
            </p>
          </div>
          <button type="button" className="posto__fechar" onClick={aoFechar} aria-label="Fechar">
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        {erro && (
          <p className="posto__erro" role="alert">
            {erro}
          </p>
        )}

        <div className="posto__corpo">
          {tela.nome === 'lista' && (
            <>
              {ehCadeira && (
                <section className="posto__cartao posto__quem">
                  <Avatar nome={pessoa?.nome ?? (posto.apelido || '?')} foto={pessoa?.foto} tamanho={36} />
                  <div className="posto__quemtexto">
                    <span className="posto__rotulo">Quem senta aqui</span>
                    {podeEditar ? (
                      <Seletor
                        /* sem pessoa, o seletor mostra o nome do PDF ("Luis (escolha a pessoa)") */
                        valor={usuarioId || null}
                        aoMudar={(valor) => fazer(() => aoMudarPessoa(valor || null))}
                        opcoes={pessoas}
                        vazio={posto.apelido ? `${posto.apelido} (escolha a pessoa)` : 'Ninguém'}
                        desabilitado={ocupado}
                        largo
                        aria-label="Quem senta aqui"
                      />
                    ) : (
                      <strong>{pessoa?.nome ?? (posto.apelido || 'Ninguém')}</strong>
                    )}
                  </div>
                </section>
              )}

              <section className="posto__secao">
                <h3>
                  Itens <span>{itens.length}</span>
                </h3>
                {itens.length === 0 ? (
                  <p className="posto__vazio">Nenhum item do inventário aqui.</p>
                ) : (
                  <ul className="posto__lista posto__cartao">
                    {itens.map((i) => (
                      <li key={i.id}>
                        <button type="button" className="posto__linha" onClick={() => setTela({ nome: 'item', id: i.id })}>
                          <span className="posto__icone" data-tipo={i.tipo}>
                            <Aparelho tipo={i.tipo} tamanho={34} />
                          </span>
                          <span className="posto__textos">
                            <strong>{tituloDoEquipamento(i)}</strong>
                            <small>{subtitulo(i)}</small>
                            {/* com alguem sentado: o que fica na mesa quando a pessoa sair */}
                            {usuarioId && !quemUsaOEquipamento(i) && <small>Sem responsável</small>}
                          </span>
                          <ChevronRight size={16} className="posto__seta" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {podeEditar && (
                  <button type="button" className="posto__mais" onClick={() => setTela({ nome: 'escolher', trocaCom: null })}>
                    <Plus size={16} aria-hidden="true" />
                    Colocar item aqui
                  </button>
                )}
              </section>
            </>
          )}

          {tela.nome === 'item' && item && (
            <>
              <section className="posto__cartao posto__ficha">
                <span className="posto__icone posto__icone--grande" data-tipo={item.tipo}>
                  <Aparelho tipo={item.tipo} tamanho={84} />
                </span>
                <strong>{tituloDoEquipamento(item)}</strong>
                <span className="posto__onde">
                  {rotulo} · {sala.nome}
                </span>
                <span className="posto__situacao" data-situacao={item.situacao}>
                  {rotuloDaSituacao(item.situacao)}
                </span>
              </section>

              <dl className="posto__cartao posto__dados">
                {[
                  ['Tipo', tipoDoEquipamento(item)],
                  ['TAG', item.patrimonio],
                  ['Marca', marcaDoEquipamento(item)],
                  ['Nº de série', item.numeroSerie],
                  ['Processador', item.processador],
                  ['Memória', item.memoria],
                  ['Armazenamento', item.armazenamento],
                  ['Sistema', item.sistema],
                  /* alguem da equipe, ou o nome e o setor de quem nao tem cadastro */
                  ['Com quem está', quemUsaOEquipamento(item)],
                  ['Setor', setorDeQuemUsa(item, (id) => equipe.find((p) => String(p.id) === String(id))?.cargoNome)],
                  ['Local', item.local],
                  ['Compra', item.aquisicao && dataBR(item.aquisicao)],
                  ['Garantia até', item.garantiaAte && dataBR(item.garantiaAte)],
                  ['Observação', item.observacao],
                ]
                  .filter(([, valor]) => valor)
                  .map(([nome, valor]) => (
                    <div key={nome} className="posto__dado">
                      <dt>{nome}</dt>
                      <dd>{valor}</dd>
                    </div>
                  ))}
              </dl>

              {(podeEditar || podeEditarItem) && (
                <div className="posto__acoes posto__cartao">
                  {podeEditar && (
                    <button type="button" onClick={() => setTela({ nome: 'escolher', trocaCom: item.id })} disabled={ocupado}>
                      <span>Trocar por outro item</span>
                      <ChevronRight size={16} aria-hidden="true" />
                    </button>
                  )}
                  {podeEditarItem && (
                    <button type="button" onClick={() => aoAlterarItem(item)} disabled={ocupado}>
                      <span>Alterar as informações</span>
                      <ChevronRight size={16} aria-hidden="true" />
                    </button>
                  )}
                  {podeEditar && (
                    <button
                      type="button"
                      className="is-perigo"
                      onClick={() => fazer(() => aoRetirar(item.id), () => setTela({ nome: 'lista' }))}
                      disabled={ocupado}
                    >
                      <span>Retirar daqui</span>
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {tela.nome === 'escolher' && (
            <>
              <label className="posto__busca">
                <Search size={16} aria-hidden="true" />
                <input
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar por TAG, marca ou tipo"
                  aria-label="Buscar item do inventário"
                  autoFocus
                />
              </label>
              {podeEditarItem && (
                <button type="button" className="posto__mais" onClick={() => aoNovoItem(tela.trocaCom)}>
                  <Plus size={16} aria-hidden="true" />
                  Cadastrar um item novo aqui
                </button>
              )}
              {candidatos.disponiveis.length + candidatos.outros.length === 0 ? (
                <p className="posto__vazio">
                  {busca ? 'Nada com essa busca.' : 'Nenhum item disponível: todos estão em uso em algum lugar da planta.'}
                </p>
              ) : (
                [
                  ['Disponíveis', candidatos.disponiveis],
                  ['Sem lugar na planta', candidatos.outros],
                ]
                  .filter(([, grupo]) => grupo.length)
                  .map(([nome, grupo]) => (
                    <section key={nome} className="posto__secao">
                      <h3>
                        {nome} <span>{grupo.length}</span>
                      </h3>
                      <ul className="posto__lista posto__cartao">
                        {grupo.map((i) => {
                          /* de onde ele sai (o armario), ou com quem esta / a manutencao */
                          const onde = ondeEsta(i)
                          const extra = onde
                            ? `Está em ${onde}`
                            : i.situacao !== 'disponivel'
                              ? [rotuloDaSituacao(i.situacao), quemUsaOEquipamento(i)].filter(Boolean).join(' · ')
                              : ''
                          return (
                            <li key={i.id}>
                              <button
                                type="button"
                                className="posto__linha"
                                disabled={ocupado}
                                onClick={() => fazer(() => aoPor(i.id, tela.trocaCom), () => setTela({ nome: 'lista' }))}
                              >
                                <span className="posto__icone" data-tipo={i.tipo}>
                                  <Aparelho tipo={i.tipo} tamanho={34} />
                                </span>
                                <span className="posto__textos">
                                  <strong>{tituloDoEquipamento(i)}</strong>
                                  <small>{subtitulo(i)}</small>
                                  {extra && <small>{extra}</small>}
                                </span>
                                <Plus size={16} className="posto__seta" aria-hidden="true" />
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    </section>
                  ))
              )}
            </>
          )}
        </div>
      </aside>
    </>
  )

  return createPortal(conteudo, document.body)
}

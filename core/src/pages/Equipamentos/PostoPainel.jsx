import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Armchair,
  Cable,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Keyboard,
  Laptop,
  Monitor,
  Mouse,
  Package,
  PcCase,
  Phone,
  Plus,
  Printer,
  Router,
  Search,
  Webcam,
  Wifi,
  X,
} from 'lucide-react'
import Avatar from '@/components/Avatar/Avatar'
import Seletor from '@/components/Seletor/Seletor'
import { nomeDoEquipamento, rotuloDaSituacao, rotuloDoTipo } from '@/domain/equipamentos'
import { dataBR } from '@/utils/formato'

/* o icone de cada tipo do inventario */
const ICONE = {
  notebook: Laptop,
  desktop: PcCase,
  monitor: Monitor,
  mouse: Mouse,
  teclado: Keyboard,
  headset: Headphones,
  webcam: Webcam,
  dock: Cable,
  roteador: Router,
  impressora: Printer,
  telefone: Phone,
  outro: Package,
}

export function IconeDoItem({ tipo, tamanho = 18 }) {
  const Icone = ICONE[tipo] ?? Package
  return <Icone size={tamanho} strokeWidth={1.8} aria-hidden="true" />
}

const semAcento = (t) =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/* "Notebook · Patrimônio LWN-0142" */
const subtitulo = (item) => [rotuloDoTipo(item.tipo), item.patrimonio && `Patrimônio ${item.patrimonio}`].filter(Boolean).join(' · ')

/**
 * O POSTO aberto, como o Buscar do iPhone: o cartao com a lista dos itens
 * que estao ali (o icone redondo, o nome e a setinha); tocar num item abre
 * as informacoes dele, com Trocar, Alterar e Retirar. Em cima, quem senta
 * ali (a cadeira) — escolhido na lista da equipe.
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
  rotulo,
  podeEditar,
  podeEditarItem,
  ondeEsta,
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

  const pessoas = useMemo(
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

  const candidatos = useMemo(() => {
    if (tela.nome !== 'escolher') return []
    const aqui = new Set(itens.map((i) => i.id))
    const alvo = semAcento(busca.trim())
    return todos
      .filter((i) => i.situacao !== 'baixado' && !aqui.has(i.id))
      .filter(
        (i) =>
          !alvo ||
          semAcento([i.marca, i.modelo, i.patrimonio, i.numeroSerie, rotuloDoTipo(i.tipo), i.responsavelNome].filter(Boolean).join(' ')).includes(alvo),
      )
      .sort((a, b) => Number(Boolean(a.plantaPosto)) - Number(Boolean(b.plantaPosto)) || nomeDoEquipamento(a).localeCompare(nomeDoEquipamento(b), 'pt-BR'))
  }, [tela.nome, itens, todos, busca])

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
  const usuarioId = ehCadeira ? posto.posto?.usuarioId ?? '' : ''
  const pessoa = usuarioId ? equipe.find((p) => String(p.id) === String(usuarioId)) : null
  const item = tela.nome === 'item' ? itens.find((i) => i.id === tela.id) ?? todos.find((i) => i.id === tela.id) : null

  const titulo =
    tela.nome === 'item' && item
      ? nomeDoEquipamento(item)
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
              {ehCadeira ? <Armchair size={18} strokeWidth={1.8} /> : <Wifi size={18} strokeWidth={1.8} />}
            </span>
          )}
          <div className="posto__titulos">
            <h2>{titulo}</h2>
            <p>
              {sala.nome} · {ehCadeira ? 'Posto' : 'Posto avulso'}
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
                  <Avatar nome={pessoa?.nome ?? posto.posto?.apelido ?? '?'} foto={pessoa?.foto} tamanho={36} />
                  <div className="posto__quemtexto">
                    <span className="posto__rotulo">Quem senta aqui</span>
                    {podeEditar ? (
                      <Seletor
                        /* sem pessoa, o seletor mostra o nome do PDF ("Luis (escolha a pessoa)") */
                        valor={usuarioId || null}
                        aoMudar={(valor) => fazer(() => aoMudarPessoa(valor || null))}
                        opcoes={pessoas}
                        vazio={posto.posto?.apelido ? `${posto.posto.apelido} (escolha a pessoa)` : 'Ninguém'}
                        desabilitado={ocupado}
                        largo
                        aria-label="Quem senta aqui"
                      />
                    ) : (
                      <strong>{pessoa?.nome ?? posto.posto?.apelido ?? 'Ninguém'}</strong>
                    )}
                  </div>
                </section>
              )}

              <section className="posto__secao">
                <h3>
                  Itens <span>{itens.length}</span>
                </h3>
                {itens.length === 0 ? (
                  <p className="posto__vazio">Nenhum item do inventário neste posto.</p>
                ) : (
                  <ul className="posto__lista posto__cartao">
                    {itens.map((i) => (
                      <li key={i.id}>
                        <button type="button" className="posto__linha" onClick={() => setTela({ nome: 'item', id: i.id })}>
                          <span className="posto__icone" data-tipo={i.tipo}>
                            <IconeDoItem tipo={i.tipo} />
                          </span>
                          <span className="posto__textos">
                            <strong>{nomeDoEquipamento(i)}</strong>
                            <small>{subtitulo(i)}</small>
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
                  <IconeDoItem tipo={item.tipo} tamanho={28} />
                </span>
                <strong>{nomeDoEquipamento(item)}</strong>
                <span className="posto__situacao" data-situacao={item.situacao}>
                  {rotuloDaSituacao(item.situacao)}
                </span>
              </section>

              <dl className="posto__cartao posto__dados">
                {[
                  ['Tipo', rotuloDoTipo(item.tipo)],
                  ['Patrimônio', item.patrimonio],
                  ['Nº de série', item.numeroSerie],
                  ['Processador', item.processador],
                  ['Memória', item.memoria],
                  ['Armazenamento', item.armazenamento],
                  ['Sistema', item.sistema],
                  ['Com quem está', item.responsavelNome],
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
                <div className="posto__acoes">
                  {podeEditar && (
                    <button type="button" onClick={() => setTela({ nome: 'escolher', trocaCom: item.id })} disabled={ocupado}>
                      Trocar
                    </button>
                  )}
                  {podeEditarItem && (
                    <button type="button" onClick={() => aoAlterarItem(item)} disabled={ocupado}>
                      Alterar
                    </button>
                  )}
                  {podeEditar && (
                    <button
                      type="button"
                      className="is-perigo"
                      onClick={() => fazer(() => aoRetirar(item.id), () => setTela({ nome: 'lista' }))}
                      disabled={ocupado}
                    >
                      Retirar do posto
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
                  placeholder="Buscar por modelo, patrimônio ou tipo"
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
              {candidatos.length === 0 ? (
                <p className="posto__vazio">{busca ? 'Nada com essa busca.' : 'Não há outro item no inventário.'}</p>
              ) : (
                <ul className="posto__lista posto__cartao">
                  {candidatos.map((i) => {
                    const onde = ondeEsta(i)
                    return (
                      <li key={i.id}>
                        <button
                          type="button"
                          className="posto__linha"
                          disabled={ocupado}
                          onClick={() => fazer(() => aoPor(i.id, tela.trocaCom), () => setTela({ nome: 'lista' }))}
                        >
                          <span className="posto__icone" data-tipo={i.tipo}>
                            <IconeDoItem tipo={i.tipo} />
                          </span>
                          <span className="posto__textos">
                            <strong>{nomeDoEquipamento(i)}</strong>
                            <small>
                              {subtitulo(i)}
                              {' · '}
                              <em className={onde ? 'posto__ocupado' : 'posto__livre'}>{onde ? `em ${onde}` : 'sem posto'}</em>
                            </small>
                          </span>
                          <Plus size={16} className="posto__seta" aria-hidden="true" />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </>
          )}
        </div>
      </aside>
    </>
  )

  return createPortal(conteudo, document.body)
}

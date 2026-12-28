import { useMemo, useState } from 'react'
import { ArrowLeftRight, CircleCheck, CircleX, Download, History, OctagonAlert, Pencil, Plus, TriangleAlert } from 'lucide-react'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import { CampoArea, CampoPastilhas, CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import { Busca, Cartoes, Erro, Selo, emOpcoes, useCarregar, useEnvio, usePessoas } from '@/components/Quadro/Quadro'
import { useDados } from '@/context/DadosContext'
import { simples } from '@/domain/demandas'
import {
  HISTORICO_MINIMO_DIAS,
  HISTORICO_MINIMO_SAIDAS,
  LIMITES_INSUMO,
  PEDEM_JUSTIFICATIVA,
  SITUACOES_ESTOQUE,
  TIPOS_MOVIMENTO,
  comUnidade,
  situacaoDoEstoque,
} from '@/domain/insumos'
import { carregarEstoque, excluirItem, registrarMovimento, salvarItem } from '@/services/insumosService'
import { dataBR, hojeISO } from '@/utils/formato'
import { baixarPlanilha } from '@/utils/planilha'
import { useOpcoesDeObra } from './obras'

/* ============================================================
   O ESTOQUE DE INSUMOS (atualizacao 94): cada item com o saldo, o consumo e
   a previsao. As contas sao de src/domain/insumos.js, feitas na API.
   ============================================================ */

const ICONES = { esgotado: CircleX, critico: OctagonAlert, atencao: TriangleAlert, normal: CircleCheck }
const URGENCIA = new Map(SITUACOES_ESTOQUE.map((s, n) => [s.id, n]))

const SEM_HISTORICO = `Sem histórico: a média e a previsão aparecem depois de ${HISTORICO_MINIMO_DIAS} dias de movimento e ${HISTORICO_MINIMO_SAIDAS} saídas.`

const media = (i) => (i.temHistorico ? `${i.mediaMensal.toLocaleString('pt-BR')} por mês` : 'Sem histórico')
const previsao = (i) =>
  i.estoque <= 0 ? 'Acabou' : !i.temHistorico ? 'Sem histórico' : i.diasRestantes > 365 ? 'Mais de um ano' : dataBR(i.acabaEm)

export default function Estoque({ aoVerHistorico }) {
  const { dados: itens, erro, ler } = useCarregar(carregarEstoque)
  const [busca, setBusca] = useState('')
  const [situacao, setSituacao] = useState('')
  const [categoria, setCategoria] = useState('')
  const [editando, setEditando] = useState(null)
  const [movendo, setMovendo] = useState(null)
  const planilha = useEnvio()

  const categorias = useMemo(
    () => [...new Set((itens ?? []).map((i) => i.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [itens],
  )
  const filtrados = useMemo(() => {
    const termos = simples(busca).split(/\s+/).filter(Boolean)
    return (itens ?? []).filter(
      (i) => (!categoria || i.categoria === categoria) && termos.every((t) => simples(`${i.nome} ${i.categoria}`).includes(t)),
    )
  }, [itens, busca, categoria])
  const ativos = filtrados.filter((i) => i.ativo)
  /* o mais urgente primeiro; os desativados so aparecem sem filtro, no fim */
  const visiveis = filtrados
    .filter((i) => !situacao || (i.ativo && i.situacao === situacao))
    .toSorted((a, b) => b.ativo - a.ativo || URGENCIA.get(a.situacao) - URGENCIA.get(b.situacao))

  useAcoesDoMais([
    { id: 'insumo-item', rotulo: 'Novo item do estoque', aoClicar: () => setEditando({}) },
    itens?.length > 0 && { id: 'insumo-movimento', rotulo: 'Registrar entrada ou saída', aoClicar: () => setMovendo({}) },
  ])

  const exportar = () =>
    planilha.enviar(() =>
      baixarPlanilha(
        [
          {
            nome: 'Estoque',
            titulo: 'Estoque de insumos',
            info: [`Posição em ${dataBR(hojeISO())}`],
            tabela: true,
            colunas: [
              { titulo: 'Item', tipo: 'texto', largura: 34 },
              { titulo: 'Categoria', tipo: 'texto', largura: 20 },
              { titulo: 'Unidade', tipo: 'texto', largura: 12 },
              { titulo: 'Situação', tipo: 'texto', largura: 12 },
              { titulo: 'Em estoque', tipo: 'inteiro', largura: 12 },
              { titulo: 'Mínimo', tipo: 'inteiro', largura: 10 },
              { titulo: 'Pedido e não entregue', tipo: 'inteiro', largura: 14 },
              { titulo: 'Total adquirido', tipo: 'inteiro', largura: 14 },
              { titulo: 'Total consumido', tipo: 'inteiro', largura: 14 },
              { titulo: 'Perdas e descartes', tipo: 'inteiro', largura: 14 },
              { titulo: 'Consumo médio mensal', tipo: 'decimal', largura: 14 },
              { titulo: 'Última reposição', tipo: 'data', largura: 14 },
              { titulo: 'Previsão de término', tipo: 'texto', largura: 18 },
              { titulo: 'Quantidade a repor', tipo: 'inteiro', largura: 14 },
            ],
            linhas: visiveis.map((i) => [
              i.nome, i.categoria, i.unidade, i.ativo ? situacaoDoEstoque(i.situacao).rotulo : 'Desativado', i.estoque, i.minimo, i.aEntregar,
              i.adquirido, i.consumido, i.perdido, i.mediaMensal, i.ultimaEntrada, previsao(i), i.sugestao,
            ]),
          },
        ],
        `estoque-insumos-${hojeISO()}`,
      ),
    )

  if (!itens) return erro ? <Erro>{erro}</Erro> : <p className="dvazio">Carregando...</p>

  return (
    <>
      <Erro>{erro || planilha.erro}</Erro>
      <div className="quadro__acoes insumos__acoes">
        <button type="button" className="acao acao--padrao" onClick={() => setMovendo({})} disabled={itens.length === 0}>
          <ArrowLeftRight size={16} aria-hidden="true" />
          Registrar movimento
        </button>
        <button type="button" className="acao acao--fraca" onClick={() => setEditando({})}>
          <Plus size={16} aria-hidden="true" />
          Novo item
        </button>
        <button type="button" className="acao acao--fraca" onClick={exportar} disabled={planilha.enviando || visiveis.length === 0}>
          <Download size={16} aria-hidden="true" />
          Exportar
        </button>
      </div>
      <Cartoes
        itens={SITUACOES_ESTOQUE.map((s) => ({ ...s, Icone: ICONES[s.id], total: ativos.filter((i) => i.situacao === s.id).length }))}
        atual={situacao}
        aoEscolher={setSituacao}
      />
      <div className="quadro__filtros">
        <Busca valor={busca} aoMudar={setBusca} rotulo="Pesquisar item..." />
        {categorias.length > 0 && (
          <CampoSelecao
            aria-label="Categoria"
            vazio="Todas as categorias"
            opcoes={[{ valor: '', rotulo: 'Todas as categorias' }, ...categorias.map((c) => ({ valor: c, rotulo: c }))]}
            value={categoria}
            onChange={(e) => setCategoria(e.target.value)}
          />
        )}
      </div>
      {visiveis.length === 0 ? (
        <p className="dvazio">
          {itens.length ? 'Nenhum item com esses filtros.' : 'Nenhum item no estoque ainda. Use "Novo item" e diga quanto há hoje.'}
        </p>
      ) : (
        <>
        {visiveis.some((i) => i.ativo && !i.temHistorico) && <p className="quadro-form__aviso">{SEM_HISTORICO}</p>}
        <ul className="quadro__grade insumos__grade">
          {visiveis.map((i) => (
            <li key={i.id}>
              <Item
                item={i}
                aoEditar={() => setEditando(i)}
                aoMover={() => setMovendo(i)}
                aoVerHistorico={() => aoVerHistorico(i.id)}
              />
            </li>
          ))}
        </ul>
        </>
      )}
      {editando && <ModalItem item={editando.id ? editando : null} categorias={categorias} aoMudar={ler} aoFechar={() => setEditando(null)} />}
      {movendo && (
        <ModalMovimento itens={itens.filter((i) => i.ativo)} inicial={movendo.id ?? ''} aoMudar={ler} aoFechar={() => setMovendo(null)} />
      )}
    </>
  )
}

function Item({ item: i, aoEditar, aoMover, aoVerHistorico }) {
  const s = situacaoDoEstoque(i.situacao)
  const numeros = [
    ['Mínimo', i.minimo],
    ['Pedido e não entregue', i.aEntregar],
    ['Consumo médio', media(i)],
    ['Deve acabar em', previsao(i)],
    ['Última reposição', i.ultimaEntrada ? dataBR(i.ultimaEntrada) : 'Nenhuma'],
    ['Total adquirido', i.adquirido],
    ['Total consumido', i.consumido],
    ['Perdas e descartes', i.perdido],
  ]
  return (
    <article className="cartaoq" data-inativo={!i.ativo || undefined}>
      <div className="cartaoq__topo">
        <div>
          <strong className="cartaoq__titulo">{i.nome}</strong>
          {i.categoria && <div className="cartaoq__meta">{i.categoria}</div>}
        </div>
        <Selo tom={i.ativo ? s.tom : 'cinza'}>{i.ativo ? s.rotulo : 'Desativado'}</Selo>
      </div>
      <p className="insumos__saldo">
        <strong>{i.estoque.toLocaleString('pt-BR')}</strong> {comUnidade(i.estoque, i.unidade).replace(/^\S+ /, '')} em estoque
      </p>
      {i.ativo && i.situacao !== 'normal' && (
        <p className="insumos__repor quadro-tom" data-tom={s.tom}>
          {s.texto}{' '}
          {i.sugestao > 0
            ? `Sugestão: repor ${comUnidade(i.sugestao, i.unidade)}.`
            : i.sugestao === null && 'Ainda sem histórico para sugerir a quantidade.'}
        </p>
      )}
      <dl className="insumos__numeros">
        {numeros.map(([rotulo, valor]) => (
          <div key={rotulo}>
            <dt>{rotulo}</dt>
            <dd data-vazio={valor === 'Sem histórico' || valor === 'Nenhuma' || undefined}>
              {typeof valor === 'number' ? valor.toLocaleString('pt-BR') : valor}
            </dd>
          </div>
        ))}
      </dl>
      <div className="cartaoq__rodape">
        {i.ativo && (
          <button type="button" className="acao acao--fraca" onClick={aoMover}>
            <ArrowLeftRight size={15} aria-hidden="true" />
            Movimentar
          </button>
        )}
        <button type="button" className="acao acao--fraca" onClick={aoVerHistorico}>
          <History size={15} aria-hidden="true" />
          Histórico
        </button>
        <button type="button" className="acao acao--fraca" onClick={aoEditar}>
          <Pencil size={15} aria-hidden="true" />
          Editar
        </button>
      </div>
    </article>
  )
}

/* so os numeros, com o tamanho que a API aceita */
const soNumeros = (valor, casas) => valor.replace(/\D/g, '').slice(0, casas)

function ModalItem({ item, categorias, aoMudar, aoFechar }) {
  const [form, setForm] = useState(() => ({
    nome: '', unidade: 'unidade', categoria: '', ativo: true, inicial: '',
    ...item,
    minimo: String(item?.minimo ?? ''),
    reposicaoDias: String(item?.reposicaoDias ?? 7),
  }))
  const [excluindo, setExcluindo] = useState(false)
  const { enviando, erro, enviar } = useEnvio()
  const mudar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }))
  const numero = (campo, casas) => (e) => setForm((f) => ({ ...f, [campo]: soNumeros(e.target.value, casas) }))

  const salvar = (e) => {
    e.preventDefault()
    enviar(async () => {
      const { nome, unidade, categoria, minimo, reposicaoDias, ativo, inicial } = form
      await salvarItem(item?.id, { nome, unidade, categoria, minimo, reposicaoDias, ...(item ? { ativo } : { inicial }) })
      await aoMudar()
      aoFechar()
    })
  }

  return (
    <Modal aberto aoFechar={aoFechar} titulo={item ? 'Editar item' : 'Novo item do estoque'} largura={600}>
      <form className="quadro-form" onSubmit={salvar} noValidate autoComplete="off">
        <CampoTexto rotulo="Item" value={form.nome} onChange={mudar('nome')} maxLength={LIMITES_INSUMO.nome} placeholder="Papel A4, luva nitrílica M..." />
        <div className="quadro-form__dupla">
          <CampoTexto rotulo="Unidade" value={form.unidade} onChange={mudar('unidade')} maxLength={LIMITES_INSUMO.unidade} list="insumos-unidades" />
          <CampoTexto rotulo="Categoria (opcional)" value={form.categoria} onChange={mudar('categoria')} maxLength={LIMITES_INSUMO.categoria} list="insumos-categorias" placeholder="Escritório, EPI, limpeza..." />
          <CampoTexto rotulo="Estoque mínimo" inputMode="numeric" value={form.minimo} onChange={numero('minimo', 6)} placeholder="0" dica="Chegando aqui, o item fica crítico." />
          <CampoTexto rotulo="Dias que a reposição leva" inputMode="numeric" value={form.reposicaoDias} onChange={numero('reposicaoDias', 3)} dica="O aviso sai antes, para dar tempo de comprar." />
          {!item && <CampoTexto rotulo="Quanto há hoje" inputMode="numeric" value={form.inicial} onChange={numero('inicial', 6)} placeholder="0" />}
        </div>
        <datalist id="insumos-unidades">
          {['unidade', 'caixa', 'pacote', 'resma', 'par', 'rolo', 'galão', 'litro', 'metro', 'kg'].map((u) => (
            <option key={u} value={u} />
          ))}
        </datalist>
        <datalist id="insumos-categorias">
          {categorias.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        {item && (
          <label className="dmarcar">
            <input type="checkbox" checked={form.ativo} onChange={(e) => setForm((f) => ({ ...f, ativo: e.target.checked }))} />
            Ativo (desmarcado, sai dos avisos e dos pedidos)
          </label>
        )}
        <Erro>{erro}</Erro>
        <footer className="quadro-form__rodape">
          {item && (
            <button type="button" className="acao acao--fraca quadro-form__esquerda" onClick={() => setExcluindo(true)}>
              Excluir
            </button>
          )}
          <Button type="submit" loading={enviando} disabled={!form.nome.trim()}>
            Salvar
          </Button>
        </footer>
      </form>
      <Confirma
        aberto={excluindo}
        nivel={1}
        titulo="Excluir o item"
        mensagem={`"${item?.nome}" sai do estoque. Só dá para excluir o item que nunca teve movimento; os outros, desative.`}
        rotuloConfirmar="Excluir"
        aoConfirmar={() =>
          enviar(async () => {
            await excluirItem(item.id)
            await aoMudar()
            aoFechar()
          })
        }
        aoFechar={() => setExcluindo(false)}
      />
    </Modal>
  )
}

function ModalMovimento({ itens, inicial, aoMudar, aoFechar }) {
  const { cargos } = useDados()
  const pessoas = usePessoas()
  const obras = useOpcoesDeObra()
  const [form, setForm] = useState({ itemId: inicial, tipo: 'entrada', quantidade: '', dia: hojeISO(), pessoaId: '', setor: '', obraId: '', justificativa: '' })
  const { enviando, erro, enviar } = useEnvio()
  const mudar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e?.target ? e.target.value : (e ?? '') }))
  const item = itens.find((i) => i.id === form.itemId)
  const ajuste = form.tipo === 'ajuste'
  const n = Number(form.quantidade)
  const depois = !item || form.quantidade === '' ? null : ajuste ? n : item.estoque + (form.tipo === 'entrada' ? n : -n)
  const pedeMotivo = PEDEM_JUSTIFICATIVA.includes(form.tipo)

  const salvar = (e) => {
    e.preventDefault()
    enviar(async () => {
      await registrarMovimento(form)
      await aoMudar()
      aoFechar()
    })
  }

  return (
    <Modal aberto aoFechar={aoFechar} titulo="Registrar movimento" largura={600}>
      <form className="quadro-form" onSubmit={salvar} noValidate>
        <CampoPastilhas rotulo="Tipo" opcoes={emOpcoes(TIPOS_MOVIMENTO)} valor={form.tipo} aoMudar={mudar('tipo')} />
        <CampoSelecao
          rotulo="Item"
          vazio="Escolha o item"
          opcoes={itens.map((i) => ({ valor: i.id, rotulo: `${i.nome} (há ${i.estoque})` }))}
          busca="Procurar item"
          value={form.itemId}
          onChange={mudar('itemId')}
        />
        <div className="quadro-form__dupla">
          <CampoTexto
            rotulo={ajuste ? 'Quanto há de verdade' : 'Quantidade'}
            inputMode="numeric"
            value={form.quantidade}
            onChange={(e) => mudar('quantidade')(soNumeros(e.target.value, 6))}
            dica={depois === null ? undefined : depois < 0 ? `Só há ${comUnidade(item.estoque, item.unidade)}.` : `O estoque fica com ${comUnidade(depois, item.unidade)}.`}
          />
          {!ajuste && <CampoData rotulo="Dia" valor={form.dia} aoMudar={mudar('dia')} max={hojeISO()} />}
        </div>
        {form.tipo === 'saida' && (
          <>
            <div className="quadro-form__dupla">
              <CampoSelecao
                rotulo="Quem recebeu (opcional)"
                vazio="Ninguém em especial"
                opcoes={[{ valor: '', rotulo: 'Ninguém em especial' }, ...pessoas]}
                busca="Procurar colaborador"
                value={form.pessoaId}
                onChange={mudar('pessoaId')}
              />
              {form.pessoaId ? (
                <p className="quadro-form__aviso insumos__setor">O setor é o da pessoa.</p>
              ) : (
                <CampoSelecao
                  rotulo="Setor (opcional)"
                  vazio="Nenhum"
                  opcoes={[{ valor: '', rotulo: 'Nenhum' }, ...cargos.filter((c) => !c.painelTv).map((c) => ({ valor: c.nome, rotulo: c.nome }))]}
                  value={form.setor}
                  onChange={mudar('setor')}
                />
              )}
            </div>
            <CampoSelecao
              rotulo="Obra (opcional)"
              vazio="Nenhuma"
              opcoes={[{ valor: '', rotulo: 'Nenhuma' }, ...obras]}
              busca="Procurar obra"
              value={form.obraId}
              onChange={mudar('obraId')}
            />
          </>
        )}
        <CampoArea
          rotulo={pedeMotivo ? 'Justificativa' : 'Observação (opcional)'}
          value={form.justificativa}
          onChange={mudar('justificativa')}
          maxLength={LIMITES_INSUMO.texto}
          linhas={2}
          placeholder={ajuste ? 'Contagem do estoque' : form.tipo === 'entrada' ? 'Compra, nota fiscal 1234' : ''}
        />
        <p className="quadro-form__aviso">
          O movimento não se apaga depois. Um engano se corrige com um ajuste.
          {form.tipo === 'saida' && ' A entrega de um pedido se confirma em Pedidos, para não sair duas vezes.'}
        </p>
        <Erro>{erro}</Erro>
        <footer className="quadro-form__rodape">
          <Button type="submit" loading={enviando} disabled={!item || form.quantidade === '' || depois < 0 || (pedeMotivo && !form.justificativa.trim())}>
            Registrar
          </Button>
        </footer>
      </form>
    </Modal>
  )
}

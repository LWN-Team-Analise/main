import { useCallback, useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { CampoSelecao } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import { Erro, Tela, useCarregar, useEnvio } from '@/components/Quadro/Quadro'
import { useDados } from '@/context/DadosContext'
import { TELAS_EXCELENCIA } from '@/domain/excelencia'
import { MODULOS, atrasado, encerrado, permissaoDeVer, situacaoDe, somarDiasISO } from '@/domain/registrosExcelencia'
import { carregarTela } from '@/services/excelenciaService'
import { dataBR, hojeISO, reais } from '@/utils/formato'
import { baixarPlanilha } from '@/utils/planilha'
import { ComTirar } from './pecas/Formulario'
import { Vazio } from './pecas/TelaDeRegistros'
import { plural, useEmTexto } from './pecas/valores'
import './Excelencia.css'

/* ============================================================
   Relatorios: qualquer tela de registros da Excelencia, no periodo e na
   situacao escolhidos, com previa e em Excel. So as telas que a pessoa ve.
   ============================================================ */

const nomeDe = (id) => TELAS_EXCELENCIA.find((t) => t.id === id)?.rotulo ?? id
const SITUACOES = [
  { valor: '', rotulo: 'Todas' },
  { valor: 'abertos', rotulo: 'Só o que está aberto' },
  { valor: 'encerrados', rotulo: 'Só o que terminou' },
  { valor: 'atrasados', rotulo: 'Só o que está atrasado' },
]
/* o criadoEm e um carimbo; o dia e o daqui */
const diaDe = (carimbo) => new Date(carimbo).toLocaleDateString('en-CA')
const NA_PREVIA = 10

export default function Relatorios() {
  const { pode } = useDados()
  const telas = MODULOS.filter((m) => pode(permissaoDeVer(m.id)))
  const [tela, setTela] = useState('')
  const id = tela || telas[0]?.id
  return (
    <Tela titulo="Relatórios" lead="Escolha a tela e o período, confira e baixe em Excel">
      {telas.length === 0 ? (
        <Vazio>Você ainda não vê nenhuma das telas que geram relatório.</Vazio>
      ) : (
        <Relatorio
          key={id}
          id={id}
          escolha={<CampoSelecao rotulo="Relatório de" opcoes={telas.map((m) => ({ valor: m.id, rotulo: nomeDe(m.id) }))} busca="Procurar tela" value={id} onChange={(e) => setTela(e.target.value)} />}
        />
      )}
    </Tela>
  )
}

function Relatorio({ id, escolha }) {
  const modulo = MODULOS.find((m) => m.id === id)
  const { dados, erro } = useCarregar(useCallback(() => carregarTela(id), [id]))
  const [filtro, setFiltro] = useState({ de: somarDiasISO(hojeISO(), -90), ate: hojeISO(), situacao: '' })
  const planilha = useEnvio()
  const emTexto = useEmTexto(dados?.opcoes)
  const mudar = (campo) => (v) => setFiltro((f) => ({ ...f, [campo]: v?.target ? v.target.value : (v ?? '') }))

  const lista = useMemo(
    () =>
      (dados?.registros ?? []).filter((r) => {
        const dia = diaDe(r.criadoEm)
        if ((filtro.de && dia < filtro.de) || (filtro.ate && dia > filtro.ate)) return false
        if (filtro.situacao === 'abertos') return !encerrado(r)
        if (filtro.situacao === 'encerrados') return encerrado(r)
        return filtro.situacao !== 'atrasados' || atrasado(r, dados.hoje)
      }),
    [dados, filtro],
  )

  const colunas = useMemo(
    () => [
      { titulo: modulo.titulo.rotulo, largura: 42, valor: (r) => r.titulo },
      { titulo: 'Situação', largura: 20, valor: (r) => situacaoDe(r).rotulo },
      ...(modulo.cliente ? [{ titulo: 'Cliente', largura: 26, valor: (r) => r.cliente ?? '' }] : []),
      ...(modulo.obra ? [{ titulo: 'Obra', largura: 26, valor: (r) => r.obra ?? '' }] : []),
      ...(modulo.responsavel ? [{ titulo: modulo.responsavel.rotulo, largura: 24, valor: (r) => r.responsavel ?? '' }] : []),
      ...(modulo.prazo
        ? [
            { titulo: modulo.prazo.rotulo, tipo: 'data', largura: 16, valor: (r) => r.prazo || null },
            { titulo: 'Atrasado', largura: 11, valor: (r) => (atrasado(r, dados?.hoje ?? '') ? 'Sim' : 'Não') },
          ]
        : []),
      ...modulo.campos.map((c) => {
        const cru = (r) => r.dados[c.id]
        if (c.tipo === 'data') return { titulo: c.rotulo, tipo: 'data', largura: 16, valor: (r) => cru(r) || null }
        if (c.tipo === 'dinheiro') return { titulo: c.rotulo, tipo: 'reais', largura: 17, soma: true, valor: (r) => (typeof cru(r) === 'number' ? cru(r) / 100 : null) }
        if (c.tipo === 'numero') return { titulo: c.rotulo, tipo: 'decimal', largura: 14, valor: (r) => cru(r) ?? null }
        if (c.tipo === 'inteiro') return { titulo: c.rotulo, tipo: 'inteiro', largura: 14, valor: (r) => cru(r) ?? null }
        return { titulo: c.rotulo, largura: ['area', 'etapas'].includes(c.tipo) ? 48 : 22, valor: (r) => emTexto(c, r) }
      }),
      ...(modulo.valores === 'gasto' ? [{ titulo: 'Gasto', tipo: 'reais', largura: 17, soma: true, valor: (r) => r.valores.reduce((t, v) => t + v.valor, 0) }] : []),
      ...(modulo.valores && modulo.valores !== 'gasto'
        ? [
            { titulo: 'Última medição', tipo: 'decimal', largura: 16, valor: (r) => r.valores.at(-1)?.valor ?? null },
            { titulo: 'Medido em', tipo: 'data', largura: 14, valor: (r) => r.valores.at(-1)?.dia ?? null },
          ]
        : []),
      { titulo: 'Criado em', tipo: 'data', largura: 13, valor: (r) => diaDe(r.criadoEm) },
      { titulo: 'Criado por', largura: 24, valor: (r) => r.criadoPor ?? '' },
    ],
    [modulo, emTexto, dados],
  )

  const periodo = filtro.de && filtro.ate ? `${dataBR(filtro.de)} a ${dataBR(filtro.ate)}` : filtro.de ? `Desde ${dataBR(filtro.de)}` : filtro.ate ? `Até ${dataBR(filtro.ate)}` : 'Tudo'
  const baixar = () =>
    planilha.enviar(() => {
      const info = [
        ['Período (criado em)', periodo],
        ['Situação', SITUACOES.find((s) => s.valor === filtro.situacao).rotulo],
      ]
      const medidas = lista.flatMap((r) => r.valores.map((v) => [r.titulo, v.dia, v.valor, v.descricao ?? '', v.por ?? '']))
      return baixarPlanilha(
        [
          {
            nome: nomeDe(id).slice(0, 31),
            titulo: nomeDe(id),
            info,
            colunas: colunas.map(({ titulo, tipo = 'texto', largura, soma }) => ({ titulo, tipo, largura, soma })),
            linhas: lista.map((r) => colunas.map((c) => c.valor(r))),
            ...(colunas.some((c) => c.soma) ? { total: 'Total' } : {}),
          },
          ...(medidas.length
            ? [
                {
                  nome: modulo.valores === 'gasto' ? 'Gastos' : 'Medições',
                  colunas: [
                    { titulo: modulo.titulo.rotulo, tipo: 'texto', largura: 42 },
                    { titulo: 'Data', tipo: 'data', largura: 13 },
                    { titulo: 'Valor', tipo: modulo.valores === 'gasto' ? 'reais' : 'decimal', largura: 16 },
                    { titulo: modulo.valores === 'gasto' ? 'Com o quê' : 'Observação', tipo: 'texto', largura: 40 },
                    { titulo: 'Lançado por', tipo: 'texto', largura: 24 },
                  ],
                  linhas: medidas,
                },
              ]
            : []),
        ],
        `${id}-${hojeISO()}.xlsx`,
      )
    })

  const mostrar = (c, r) => {
    const v = c.valor(r)
    if (v === null || v === undefined || v === '') return '–'
    if (c.tipo === 'data') return dataBR(v)
    if (c.tipo === 'reais') return reais(v)
    return typeof v === 'number' ? v.toLocaleString('pt-BR') : v
  }

  return (
    <>
      <section className="dcaixa">
        <div className="exc-grade">
          {escolha}
          <CampoSelecao rotulo="Situação" opcoes={modulo.prazo ? SITUACOES : SITUACOES.slice(0, 3)} value={filtro.situacao} onChange={mudar('situacao')} />
          <div>
            <ComTirar valor={filtro.de} aoTirar={() => mudar('de')('')} rotulo="Desde o começo">
              <CampoData rotulo="Criado de" valor={filtro.de} aoMudar={mudar('de')} max={filtro.ate || undefined} vazio="Desde o começo" />
            </ComTirar>
          </div>
          <div>
            <CampoData rotulo="Até" valor={filtro.ate} aoMudar={mudar('ate')} min={filtro.de || undefined} vazio="Hoje" />
          </div>
        </div>
      </section>
      <Erro>{erro || planilha.erro}</Erro>
      {!dados ? (
        !erro && <p className="dvazio">Carregando...</p>
      ) : lista.length === 0 ? (
        <Vazio>Nada nesse período.</Vazio>
      ) : (
        <>
          <div className="exc-linhas__topo">
            <span>{plural(lista.length, 'registro', 'registros')}{lista.length > NA_PREVIA && ` (a prévia mostra os ${NA_PREVIA} primeiros)`}</span>
            <button type="button" className="acao acao--padrao" disabled={planilha.enviando} onClick={baixar}>
              <Download size={16} aria-hidden="true" />
              Baixar em Excel
            </button>
          </div>
          <div className="exc-previa" tabIndex={0} role="region" aria-label="Prévia do relatório">
            <table>
              <thead>
                <tr>
                  {colunas.map((c) => (
                    <th key={c.titulo} scope="col">
                      {c.titulo}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lista.slice(0, NA_PREVIA).map((r) => (
                  <tr key={r.id}>
                    {colunas.map((c) => (
                      <td key={c.titulo}>{mostrar(c, r)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  )
}

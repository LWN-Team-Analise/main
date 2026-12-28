import { useEffect, useState } from 'react'
import { ListFilter, X } from 'lucide-react'
import { CampoDinheiro } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import Seletor, { SeletorMulti } from '@/components/Seletor/Seletor'
import { SITUACOES_DO_ENVIO } from '@/domain/despesas'
import * as despesasApi from '@/services/despesasService'
import { dataBR, reais } from '@/utils/formato'

/**
 * Os filtros avancados de Envios gerais (o painel que abre em "Filtros").
 *
 * Tudo mora no ENDERECO, com os mesmos nomes que a API usa:
 *
 *   ?pessoas=4,9  ?setores=2  ?clientes=7  ?obras=31
 *   ?de=AAAA-MM-DD  ?ate=AAAA-MM-DD  ?min=10.50  ?max=200  ?situacao=...
 *
 * Assim o recorte acompanha a pessoa: o clique num colaborador leva os
 * mesmos filtros para a tela dele, o "voltar" volta neles, e o link
 * copiado abre igual. Quem filtra e a API — os totais ja vem do recorte.
 */

const LISTAS = ['pessoas', 'setores', 'clientes', 'obras']
const SOLTOS = ['de', 'ate', 'min', 'max', 'situacao']

/** Todos os nomes, para copiar ou limpar de uma vez. */
export const CHAVES_DOS_FILTROS = [...LISTAS, ...SOLTOS]

/** O endereco -> { pessoas: ['4'], setores: [], de: '', ... } */
export function lerFiltros(busca) {
  const filtros = {}
  LISTAS.forEach((chave) => {
    filtros[chave] = (busca.get(chave) ?? '').split(',').filter((v) => /^\d+$/.test(v))
  })
  SOLTOS.forEach((chave) => {
    filtros[chave] = busca.get(chave) ?? ''
  })
  return filtros
}

/** O que vai para a API em `avancados`; as pessoas vao em `usuarios`. */
export function paraApi({ setores, clientes, obras, de, ate, min, max, situacao }) {
  return { setores, clientes, obras, de, ate, min, max, situacao }
}

/** Os filtros que estao valendo, um por pastilha: [{ chaves, rotulo }]. */
export function descreverFiltros(filtros, opcoes) {
  const nomes = (chave, um, varios) => {
    const ids = filtros[chave]
    if (ids.length === 0) return null
    const achado = opcoes?.[chave]?.find((o) => o.id === ids[0])?.nome
    return { chaves: [chave], rotulo: ids.length === 1 ? `${um}: ${achado ?? '...'}` : `${ids.length} ${varios}` }
  }
  const { de, ate, min, max, situacao } = filtros
  const entre = (a, b, escrever, rotulo) => {
    if (a && b) return `${rotulo} de ${escrever(a)} a ${escrever(b)}`
    if (a) return `${rotulo} a partir de ${escrever(a)}`
    return b ? `${rotulo} até ${escrever(b)}` : ''
  }
  const datas = entre(de, ate, dataBR, 'Período')
  const valores = entre(min, max, reais, 'Valor')
  return [
    nomes('pessoas', 'Colaborador', 'colaboradores'),
    nomes('setores', 'Departamento', 'departamentos'),
    datas && { chaves: ['de', 'ate'], rotulo: datas },
    valores && { chaves: ['min', 'max'], rotulo: valores },
    situacao && {
      chaves: ['situacao'],
      rotulo: SITUACOES_DO_ENVIO.find((s) => s.valor === situacao)?.rotulo ?? situacao,
    },
    nomes('clientes', 'Cliente', 'clientes'),
    nomes('obras', 'Obra', 'obras'),
  ].filter(Boolean)
}

/** As opcoes (pessoas, setores, clientes e obras com envio), uma vez so. */
export function useOpcoesDosFiltros(ligado = true) {
  const [opcoes, setOpcoes] = useState(null)
  useEffect(() => {
    if (!ligado) return undefined
    let vivo = true
    despesasApi
      .carregarOpcoesDosFiltros()
      .then((o) => vivo && setOpcoes(o))
      .catch(() => vivo && setOpcoes({ pessoas: [], setores: [], clientes: [], obras: [] }))
    return () => {
      vivo = false
    }
  }, [ligado])
  return opcoes
}

/** As pastilhas do que esta valendo, cada uma com o seu "x". */
export function FiltrosLigados({ filtros, opcoes, aoTirar, aoLimpar }) {
  const ligados = descreverFiltros(filtros, opcoes)
  if (ligados.length === 0) return null
  return (
    <div className="filtrosligados" role="group" aria-label="Filtros aplicados">
      {ligados.map((f) => (
        <button key={f.chaves[0]} type="button" className="filtrosligados__um" onClick={() => aoTirar(f.chaves)}>
          {f.rotulo}
          <X size={13} aria-hidden="true" />
          <span className="sr-only">Tirar este filtro</span>
        </button>
      ))}
      <button type="button" className="filtrosligados__limpar" onClick={aoLimpar}>
        Limpar filtros
      </button>
    </div>
  )
}

export function BotaoFiltros({ aberto, quantos, aoClicar }) {
  return (
    <button
      type="button"
      className={`acao acao--fraca filtrosbotao ${aberto ? 'is-aberto' : ''}`.trim()}
      aria-expanded={aberto}
      aria-controls="filtros-envios"
      onClick={aoClicar}
    >
      <ListFilter size={17} aria-hidden="true" />
      Filtros
      {quantos > 0 && <b>{quantos}</b>}
    </button>
  )
}

const emOpcoes = (lista) => (lista ?? []).map((o) => ({ valor: o.id, rotulo: o.nome, cor: o.cor ?? undefined }))
const emCentavos = (valor) => (valor ? Math.round(Number(valor) * 100) : null)

export default function PainelFiltros({ filtros, opcoes, aoMudar }) {
  /* a obra depende do cliente escolhido: com um cliente, so as obras dele */
  const obras = (opcoes?.obras ?? []).filter(
    (o) => filtros.clientes.length === 0 || filtros.clientes.includes(o.clienteId) || filtros.obras.includes(o.id),
  )
  return (
    <div className="painelfiltros" id="filtros-envios">
      <Campo rotulo="Colaborador">
        <SeletorMulti
          largo
          valores={filtros.pessoas}
          aoMudar={(v) => aoMudar({ pessoas: v })}
          opcoes={emOpcoes(opcoes?.pessoas)}
          vazio="Todos"
          busca="Procurar pessoa..."
          aria-label="Colaborador"
        />
      </Campo>
      <Campo rotulo="Departamento">
        <SeletorMulti
          largo
          valores={filtros.setores}
          aoMudar={(v) => aoMudar({ setores: v })}
          opcoes={emOpcoes(opcoes?.setores)}
          vazio="Todos"
          aria-label="Departamento"
        />
      </Campo>
      <CampoData
        rotulo="De"
        valor={filtros.de}
        max={filtros.ate || undefined}
        aoMudar={(v) => aoMudar({ de: v })}
        vazio="Início"
      />
      <CampoData
        rotulo="Até"
        valor={filtros.ate}
        min={filtros.de || undefined}
        aoMudar={(v) => aoMudar({ ate: v })}
        vazio="Fim"
      />
      <Valor rotulo="Valor mínimo" valor={filtros.min} aoMudar={(v) => aoMudar({ min: v })} />
      <Valor rotulo="Valor máximo" valor={filtros.max} aoMudar={(v) => aoMudar({ max: v })} />
      <Campo rotulo="Situação do lançamento">
        <Seletor
          largo
          valor={filtros.situacao}
          aoMudar={(v) => aoMudar({ situacao: v })}
          opcoes={[{ valor: '', rotulo: 'Todas' }, ...SITUACOES_DO_ENVIO]}
          aria-label="Situação do lançamento"
        />
      </Campo>
      <Campo rotulo="Cliente">
        <SeletorMulti
          largo
          valores={filtros.clientes}
          aoMudar={(v) => aoMudar({ clientes: v })}
          opcoes={emOpcoes(opcoes?.clientes)}
          vazio="Todos"
          busca="Procurar cliente..."
          aria-label="Cliente"
        />
      </Campo>
      <Campo rotulo="Obra">
        <SeletorMulti
          largo
          valores={filtros.obras}
          aoMudar={(v) => aoMudar({ obras: v })}
          opcoes={emOpcoes(obras)}
          vazio="Todas"
          busca="Procurar obra..."
          aria-label="Obra"
        />
      </Campo>
    </div>
  )
}

function Campo({ rotulo, children }) {
  return (
    <div className="campo">
      <span className="campo__rotulo">{rotulo}</span>
      {children}
    </div>
  )
}

/** O valor so vale meio segundo depois da ultima tecla: "R$ 1.500,00"
    digitado de uma vez e um pedido a API, e nao seis. */
function Valor({ rotulo, valor, aoMudar }) {
  const [centavos, setCentavos] = useState(() => emCentavos(valor))
  const [mexeu, setMexeu] = useState(false)

  /* mudou por fora ("Limpar filtros", o voltar): o campo acompanha */
  useEffect(() => {
    setCentavos(emCentavos(valor))
    setMexeu(false)
  }, [valor])

  useEffect(() => {
    if (!mexeu || centavos === emCentavos(valor)) return undefined
    const espera = setTimeout(() => aoMudar(centavos ? (centavos / 100).toFixed(2) : ''), 500)
    return () => clearTimeout(espera)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centavos, mexeu])

  return (
    <CampoDinheiro
      rotulo={rotulo}
      centavos={centavos}
      aoMudar={(c) => {
        setCentavos(c)
        setMexeu(true)
      }}
    />
  )
}

import { useMemo } from 'react'
import { useDados } from '@/context/DadosContext'
import { conformidade, marcadas } from '@/domain/registrosExcelencia'
import { dataBR, reais } from '@/utils/formato'

/* ============================================================
   O valor de um campo escrito para gente ler: no detalhe, nos cartoes e na
   planilha dos relatorios.
   ============================================================ */

/** `emTexto(campo, registro)`, com os nomes de setor, pessoa e registro resolvidos. */
export function useEmTexto(opcoes = {}) {
  const { cargoPorChave, pessoaPorId } = useDados()
  return useMemo(() => {
    const nomes = Object.fromEntries(Object.values(opcoes).flat().map((x) => [x.id, x.titulo]))
    return (campo, r) => {
      const v = r.dados[campo.id]
      if (v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) return ''
      switch (campo.tipo) {
        case 'opcao':
        case 'pastilhas':
          return campo.opcoes.find((o) => o.id === v)?.rotulo ?? String(v)
        case 'data':
          return dataBR(v)
        case 'dinheiro':
          return reais(v / 100)
        case 'numero':
        case 'inteiro':
          return Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 })
        case 'setor':
          return cargoPorChave(v)?.nome ?? v
        case 'pessoas':
          return v.map((p) => pessoaPorId(p)?.nome ?? 'Pessoa removida').join(', ')
        case 'registro':
          return nomes[v] ?? 'Item excluído'
        case 'etapas':
          return v.map((e, i) => `${i + 1}. ${e.texto}${e.quem ? ` (${e.quem})` : ''}`).join('\n')
        case 'marcas':
          return `${marcadas(v)} de ${v.length} feitas`
        case 'verificacao': {
          const c = conformidade(v)
          return c.porcento === null ? `${c.total} itens, nenhum verificado` : `${c.porcento}% conforme, ${c.vistos} de ${c.total} verificados`
        }
        default:
          return String(v)
      }
    }
  }, [opcoes, cargoPorChave, pessoaPorId])
}

/** Os setores para um CampoSelecao. */
export function useSetores() {
  const { cargos } = useDados()
  return useMemo(
    () => cargos.filter((c) => !c.painelTv).map((c) => ({ valor: c.chave, rotulo: c.nome })).sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR')),
    [cargos],
  )
}

/** 1 item, 2 itens. */
export const plural = (n, um, varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`

import { useMemo } from 'react'
import { useDados } from '@/context/DadosContext'

/** As obras em andamento, "Cliente - Proposta", para um CampoSelecao. */
export function useOpcoesDeObra() {
  const { obras, clientePorId, concluida } = useDados()
  return useMemo(
    () =>
      obras
        .filter((o) => !concluida(o))
        .map((o) => ({
          valor: String(o.id),
          rotulo: [clientePorId(o.clienteId)?.nome, o.proposta].filter(Boolean).join(' - ') || 'Obra',
        }))
        .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR')),
    [obras, clientePorId, concluida],
  )
}

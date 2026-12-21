/* O que as telas sem internet precisam, ja montado: as obras com a fila somada
   e as mesmas consultas que o DadosContext do site oferece. */
import { useMemo } from 'react'
import { corSuave } from '../../../core/src/utils/cor'
import { hojeISO } from '../../../core/src/utils/formato'
import { useTema } from '../tema'
import { minhaFila, useLoja } from './loja'
import { chaveDaImagem, roteiroDaObra, somarFila } from './regras'

export function useObras() {
  const loja = useLoja()
  const { escuro } = useTema()
  const { carga, fila, usuario, imagens } = loja

  return useMemo(() => {
    if (!carga || !usuario) return null
    const obras = somarFila(carga.obras, minhaFila({ fila, usuario }), usuario)
    const cargo = new Map(carga.cargos.map((k) => [k.chave, k]))
    const pessoa = new Map(
      carga.pessoas.map((p) => [String(p.id), { id: String(p.id), nome: p.nome, foto: imagens[chaveDaImagem('pessoa', p)] || null }]),
    )
    if (!pessoa.has(usuario.id)) pessoa.set(usuario.id, { id: usuario.id, nome: usuario.name, foto: null })
    const cliente = new Map(
      carga.clientes.map((k) => [String(k.id), { ...k, logo: imagens[chaveDaImagem('cliente', k)] || null }]),
    )
    return {
      obras,
      usuario,
      carga,
      hoje: hojeISO(),
      roteiro: (obra) => roteiroDaObra(carga, obra),
      cargoPorChave: (chave) => cargo.get(chave) ?? null,
      nomeDoCargo: (chave) => cargo.get(chave)?.nome ?? chave,
      corDoCargo: (chave) => corSuave(cargo.get(chave)?.cor ?? '#6b7280', escuro),
      pessoaPorId: (id) => pessoa.get(String(id)) ?? null,
      clientePorId: (id) => cliente.get(String(id)) ?? null,
    }
  }, [carga, fila, usuario, imagens, escuro])
}

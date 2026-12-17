import { useEffect, useId, useRef, useState } from 'react'

/* ------------------------------------------------------------
   O que cada tela poe no botao "+" do canto

   Toda tela que tem um "Nova alguma coisa" (Nova solicitação, Novo
   cliente, Novo negócio...) oferece a mesma acao no "+": quem rolou a
   pagina nao precisa voltar ao alto. A acao existe so enquanto a tela (ou a
   aba dela) esta aberta, e quem nao pode usar o botao nao a ve: cada tela
   passa aqui a mesma condicao do botao dela.

     useAcoesDoMais([
       podeCriar && { id: 'cliente', rotulo: 'Novo cliente', aoClicar: abrirNovo },
     ])
   ------------------------------------------------------------ */

const porTela = new Map()
const ouvintes = new Set()
const todas = () => [...porTela.values()].flat()
const avisar = () => {
  const lista = todas()
  ouvintes.forEach((ouvir) => ouvir(lista))
}

/** `acoes`: [{ id, rotulo, aoClicar, Glifo? }]; a que nao vale agora vem falsa. */
export function useAcoesDoMais(acoes) {
  const dono = useId()
  const valem = acoes.filter(Boolean)
  /* o clique usa sempre a funcao da ultima vez que a tela se desenhou */
  const atuais = useRef(valem)
  useEffect(() => {
    atuais.current = valem
  })
  const assinatura = valem.map((a) => `${a.id}=${a.rotulo}`).join('|')
  useEffect(() => {
    porTela.set(
      dono,
      atuais.current.map(({ id, rotulo, Glifo }) => ({
        id,
        rotulo,
        Glifo,
        aoClicar: () => atuais.current.find((a) => a.id === id)?.aoClicar(),
      })),
    )
    avisar()
    return () => {
      porTela.delete(dono)
      avisar()
    }
  }, [dono, assinatura])
}

/** As acoes das telas abertas agora, para o botao. */
export function useAcoesDaTela() {
  const [lista, setLista] = useState(todas)
  useEffect(() => {
    ouvintes.add(setLista)
    setLista(todas())
    return () => {
      ouvintes.delete(setLista)
    }
  }, [])
  return lista
}

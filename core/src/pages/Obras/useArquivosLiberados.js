import { useEffect, useState } from 'react'
import { liberarArquivos } from '@/services/dadosService'
import { ehLink, linkValido, servicoDoLink } from '@/domain/anexos'

/* o SharePoint demorou demais: o link abre assim mesmo */
const ESPERA_MAXIMA = 12000

const noSharePoint = (anexo) => ehLink(anexo) && servicoDoLink(anexo.link) === 'SharePoint'

/**
 * Os documentos da obra moram no SharePoint, que so abre para quem ele
 * conhece. Ao abrir o pop-up (`aberto`), o servidor libera os arquivos para
 * a pessoa logada, de qualquer setor e mesmo fora da obra; ate ele
 * responder, o botao de abrir espera.
 *
 * `liberando(anexo)`: ainda esperando. `endereco(anexo)`: para onde o botao
 * leva — o link, ou o de baixar quando o SharePoint recusou a pessoa.
 */
export function useArquivosLiberados(obra, aberto) {
  const obraId = obra?.id
  const tem = (obra?.anexos ?? []).some(noSharePoint)
  const [resposta, setResposta] = useState(null)

  useEffect(() => {
    if (!aberto || !tem || !obraId) return undefined
    let vale = true
    const responder = (r) => vale && setResposta({ obraId, enderecos: r?.enderecos ?? {} })
    const relogio = setTimeout(() => responder(null), ESPERA_MAXIMA)
    liberarArquivos(obraId)
      .then(responder, () => responder(null))
      .finally(() => clearTimeout(relogio))
    return () => {
      vale = false
      clearTimeout(relogio)
      setResposta(null)
    }
  }, [aberto, tem, obraId])

  const pronta = resposta?.obraId === obraId ? resposta : null
  return {
    liberando: (anexo) => noSharePoint(anexo) && !pronta,
    endereco: (anexo) => pronta?.enderecos[anexo.id] ?? linkValido(anexo.link),
  }
}

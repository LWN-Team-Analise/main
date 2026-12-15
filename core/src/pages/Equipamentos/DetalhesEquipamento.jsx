import { Pencil, Trash2 } from 'lucide-react'
import Avatar from '@/components/Avatar/Avatar'
import Modal from '@/components/Modal/Modal'
import { marcaDoEquipamento, rotuloDaSituacao, tipoDoEquipamento } from '@/domain/equipamentos'
import { dataBR, hojeISO } from '@/utils/formato'

const preenchido = (valor) => valor != null && valor !== false && !(typeof valor === 'string' && !valor.trim())

/**
 * O POP-UP DO ITEM, aberto pelo clique no card do Inventario: tudo o que
 * esta cadastrado sobre ele. So aparece o que foi preenchido. Em cima, a
 * situacao e quem usa (na cor do setor, como o card); embaixo, a
 * esquerda, editar e apagar em icones — para quem pode editar.
 *
 *   uso   = { nome, foto } de quem esta com o item (ou null)
 *   setor = o nome do setor de quem usa; cor = a cor dele, ja do tema
 *   sala  = a sala da planta onde o item esta
 */
export default function DetalhesEquipamento({ item, uso, setor, cor, sala, edita, aoEditar, aoApagar, aoFechar }) {
  const e = item
  const marca = e ? marcaDoEquipamento(e) : ''
  const tag = String(e?.patrimonio ?? '').trim()
  const nome = e ? [tipoDoEquipamento(e), marca].filter(Boolean).join(' ') : ''
  const vencida = Boolean(e?.garantiaAte) && e.garantiaAte < hojeISO()

  const linhas = e
    ? [
        ['Tipo', tipoDoEquipamento(e)],
        ['Marca', e.marca],
        ['Modelo', e.modelo],
        ['Número de série', e.numeroSerie],
        ['Local', e.local],
        ['Na planta', sala],
        ['Processador', e.processador],
        ['Memória', e.memoria],
        ['Armazenamento', e.armazenamento],
        ['Sistema', e.sistema],
        ['Data da compra', e.aquisicao ? dataBR(e.aquisicao) : ''],
        [
          'Garantia até',
          e.garantiaAte ? (
            <span className={vencida ? 'equipver__vencida' : undefined}>
              {dataBR(e.garantiaAte)}
              {vencida ? ' (vencida)' : ''}
            </span>
          ) : (
            ''
          ),
        ],
        ['Observação', e.observacao, true],
      ].filter(([, valor]) => preenchido(valor))
    : []

  return (
    <Modal aberto={Boolean(e)} aoFechar={aoFechar} titulo={nome} subtitulo={tag || 'Sem TAG'} largura={540}>
      {e && (
        <div className="equipver" style={cor ? { '--setor-cor': cor } : undefined}>
          <div className={`equipver__topo ${cor ? 'equipver__topo--setor' : ''}`.trim()}>
            {uso ? (
              <span className="equipver__quem">
                <Avatar nome={uso.nome} foto={uso.foto} tamanho={36} titulo="" />
                <span className="equipver__pessoa">
                  <strong>{uso.nome}</strong>
                  {setor && <small>{setor}</small>}
                </span>
              </span>
            ) : (
              <span className="equipver__ninguem">Com ninguém</span>
            )}
            <span className="equipcard__situacao" data-situacao={e.situacao}>
              {rotuloDaSituacao(e.situacao)}
            </span>
          </div>

          <dl className="equipver__dados">
            {linhas.map(([rotulo, valor, largo]) => (
              <div key={rotulo} className={largo ? 'equipver__largo' : undefined}>
                <dt>{rotulo}</dt>
                <dd>{valor}</dd>
              </div>
            ))}
          </dl>

          {edita && (
            <div className="equipver__rodape">
              <button
                type="button"
                className="equipver__icone"
                onClick={aoEditar}
                aria-label={`Editar ${nome}${tag ? ` (${tag})` : ''}`}
                title="Editar"
              >
                <Pencil size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="equipver__icone equipver__icone--apagar"
                onClick={aoApagar}
                aria-label={`Apagar ${nome}${tag ? ` (${tag})` : ''}`}
                title="Apagar"
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}

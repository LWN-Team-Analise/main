import { useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Heart, Paperclip, Star, ThumbsUp, X } from 'lucide-react'
import { LIMITES, fraseDoLimite } from '../../domain/formularioEquipe'
import { comLinks, tamanhoDoArquivo } from './texto'
import './FormularioEquipe.css'

/* ============================================================
   Uma pergunta do formulario da equipe, do jeito que quem responde ve
   (atualizacao 75). Usada na pagina do link (/core/pesquisa/<token>), na
   pre-visualizacao e nos cartoes do editor — la, travada.

   O valor de cada tipo esta descrito em domain/formularioEquipe.js.

   Importa por caminho relativo: a pagina publica nao carrega o sistema.
   ============================================================ */

const DESENHO = { estrela: Star, coracao: Heart, joinha: ThumbsUp }

/* a ordem sorteada fica a mesma enquanto a pagina esta aberta */
function embaralhada(lista) {
  const nova = [...lista]
  for (let i = nova.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[nova[i], nova[j]] = [nova[j], nova[i]]
  }
  return nova
}

function Opcoes({ p, valor, aoMudar, travada, rotuloId }) {
  const marcadas = valor?.marcadas ?? []
  const outra = valor?.outra ?? ''
  const campoOutra = useRef(null)
  const ids = p.opcoes.map((o) => o.id).join()
  const ordem = useMemo(
    () => (p.embaralhar && !travada ? embaralhada(p.opcoes) : p.opcoes),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ids, p.embaralhar, travada, travada ? p.opcoes : null],
  )

  const por = (novas, texto = outra) => aoMudar(novas.length > 0 ? { marcadas: novas, outra: texto } : null)
  const alternar = (id) => {
    const tem = marcadas.includes(id)
    if (p.multipla) por(tem ? marcadas.filter((x) => x !== id) : [...marcadas, id])
    else por([id])
    if (id === 'outra' && !tem) setTimeout(() => campoOutra.current?.focus(), 0)
  }
  /* como no Forms: clicar de novo na escolhida desmarca, se a pergunta
     pode ficar em branco */
  const desmarcar = (id) => {
    if (!p.multipla && !p.obrigatoria && marcadas.includes(id)) por([])
  }

  const cheia = p.limite && p.limite.modo !== 'minimo' && marcadas.length >= p.limite.n

  const daOutra = (
    <input
      ref={campoOutra}
      className="fq__campo fq__outra"
      value={outra}
      placeholder="Escreva aqui"
      aria-label="Outra opção"
      maxLength={LIMITES.opcao}
      disabled={travada}
      onChange={(e) => por(marcadas.includes('outra') ? marcadas : p.multipla ? [...marcadas, 'outra'] : ['outra'], e.target.value)}
    />
  )

  if (p.suspensa) {
    return (
      <>
        <select
          className="fq__campo fq__lista"
          value={marcadas[0] ?? ''}
          aria-labelledby={rotuloId}
          disabled={travada}
          onChange={(e) => por(e.target.value ? [e.target.value] : [])}
        >
          <option value="">Selecione</option>
          {ordem.map((o) => (
            <option key={o.id} value={o.id}>
              {o.texto || 'Opção sem texto'}
            </option>
          ))}
          {p.outra && <option value="outra">Outra</option>}
        </select>
        {marcadas[0] === 'outra' && daOutra}
      </>
    )
  }

  const linha = (id, conteudo) => (
    <div key={id} className={`fq__opcao ${marcadas.includes(id) ? 'is-escolhida' : ''}`.trim()}>
      <label>
        <input
          type={p.multipla ? 'checkbox' : 'radio'}
          name={`fq-${p.id}`}
          checked={marcadas.includes(id)}
          disabled={travada || (p.multipla && cheia && !marcadas.includes(id))}
          onChange={() => alternar(id)}
          onClick={() => desmarcar(id)}
        />
        <span>{conteudo}</span>
      </label>
      {id === 'outra' && daOutra}
    </div>
  )

  return (
    <>
      {p.limite && <p className="fq__dica">{fraseDoLimite(p.limite)}</p>}
      <div className="fq__opcoes" role={p.multipla ? 'group' : 'radiogroup'} aria-labelledby={rotuloId}>
        {ordem.map((o) => linha(o.id, o.texto || <em>Opção sem texto</em>))}
        {p.outra && linha('outra', 'Outra')}
      </div>
    </>
  )
}

function Texto({ p, valor, aoMudar, travada, rotuloId }) {
  const comum = {
    className: 'fq__campo',
    value: valor ?? '',
    disabled: travada,
    'aria-labelledby': rotuloId,
    onChange: (e) => aoMudar(e.target.value || null),
  }
  if (p.longo) {
    return <textarea {...comum} className="fq__campo fq__area" rows={4} maxLength={LIMITES.textoLongo} placeholder="Insira sua resposta" />
  }
  const doFormato = {
    livre: { type: 'text', placeholder: 'Insira sua resposta' },
    numero: { type: 'text', inputMode: 'decimal', placeholder: 'Escreva um número' },
    email: { type: 'email', inputMode: 'email', placeholder: 'nome@empresa.com.br' },
  }[p.formato]
  return <input {...comum} {...doFormato} maxLength={LIMITES.textoCurto} />
}

export function Nota({ p, valor, aoMudar, travada, rotuloId }) {
  const [sobre, setSobre] = useState(null)
  const [de, ate] = p.tipo === 'nps' ? [0, 10] : [p.de, p.ate]
  const notas = Array.from({ length: ate - de + 1 }, (_, i) => de + i)
  const Icone = p.tipo === 'nota' ? DESENHO[p.simbolo] : null
  const ateAqui = sobre ?? valor

  return (
    <div className="fq__nota-caixa">
      <div
        className={`fq__notas ${Icone ? 'fq__notas--simbolo' : ''}`.trim()}
        role="radiogroup"
        aria-labelledby={rotuloId}
        onPointerLeave={() => setSobre(null)}
      >
        {notas.map((n) => (
          <label
            key={n}
            className={`fq__nota ${valor === n ? 'is-escolhida' : ''} ${Icone && ateAqui !== null && n <= ateAqui ? 'is-cheia' : ''}`.trim()}
            onPointerEnter={() => !travada && Icone && setSobre(n)}
          >
            <input
              type="radio"
              name={`fq-${p.id}`}
              className="fq__so-leitor"
              checked={valor === n}
              disabled={travada}
              onChange={() => aoMudar(n)}
              onClick={() => valor === n && !p.obrigatoria && aoMudar(null)}
              aria-label={`${n} de ${ate}`}
            />
            {Icone ? <Icone size={30} strokeWidth={1.6} aria-hidden="true" /> : <span aria-hidden="true">{n}</span>}
          </label>
        ))}
      </div>
      {(p.rotuloDe || p.rotuloAte) && (
        <div className="fq__nota-pontas">
          <span>{p.rotuloDe}</span>
          <span>{p.rotuloAte}</span>
        </div>
      )}
    </div>
  )
}

/* Poe em ordem tocando: a primeira tocada vira a 1ª. As setas trocam de
   lugar as que ja tem numero. Serve igual no dedo, no mouse e no teclado. */
function Ranking({ p, valor, aoMudar, travada }) {
  const ordem = (valor ?? []).filter((id) => p.opcoes.some((o) => o.id === id))
  const faltam = p.opcoes.filter((o) => !ordem.includes(o.id))
  const por = (nova) => aoMudar(nova.length > 0 ? nova : null)
  const tocar = (id) => {
    const nova = [...ordem, id]
    /* faltando so uma, ela e a ultima */
    const resto = p.opcoes.filter((o) => !nova.includes(o.id))
    por(resto.length === 1 ? [...nova, resto[0].id] : nova)
  }
  const mover = (i, passo) => {
    const nova = [...ordem]
    ;[nova[i], nova[i + passo]] = [nova[i + passo], nova[i]]
    por(nova)
  }
  const textoDe = (id) => p.opcoes.find((o) => o.id === id)?.texto || 'Opção sem texto'

  return (
    <div className="fq__ranking">
      <p className="fq__dica">
        {faltam.length > 0 ? 'Toque nas opções na ordem, da primeira para a última.' : 'Use as setas para trocar a ordem.'}
      </p>
      <ol>
        {ordem.map((id, i) => (
          <li key={id} className="fq__posto is-escolhida">
            <span className="fq__posto-n">{i + 1}</span>
            <span className="fq__posto-texto">{textoDe(id)}</span>
            <button type="button" disabled={travada || i === 0} onClick={() => mover(i, -1)} aria-label={`Subir ${textoDe(id)}`}>
              <ArrowUp size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={travada || i === ordem.length - 1}
              onClick={() => mover(i, 1)}
              aria-label={`Descer ${textoDe(id)}`}
            >
              <ArrowDown size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
        {faltam.map((o) => (
          <li key={o.id}>
            <button type="button" className="fq__posto fq__posto--falta" disabled={travada} onClick={() => tocar(o.id)}>
              <span className="fq__posto-n" aria-hidden="true" />
              <span className="fq__posto-texto">{o.texto || 'Opção sem texto'}</span>
            </button>
          </li>
        ))}
      </ol>
      {ordem.length > 0 && !travada && (
        <button type="button" className="fq__limpar" onClick={() => aoMudar(null)}>
          Recomeçar a ordem
        </button>
      )}
    </div>
  )
}

function Likert({ p, valor, aoMudar, travada, rotuloId }) {
  const marcar = (linha, coluna) => aoMudar({ ...valor, [linha]: coluna })
  return (
    <table className="fq__likert" aria-labelledby={rotuloId}>
      <thead>
        <tr>
          <td />
          {p.colunas.map((c) => (
            <th key={c.id} scope="col">
              {c.texto}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {p.linhas.map((l) => (
          <tr key={l.id}>
            <th scope="row">{l.texto}</th>
            {p.colunas.map((c) => (
              <td key={c.id} className={valor?.[l.id] === c.id ? 'is-escolhida' : ''}>
                <label>
                  <input
                    type="radio"
                    name={`fq-${p.id}-${l.id}`}
                    checked={valor?.[l.id] === c.id}
                    disabled={travada}
                    onChange={() => marcar(l.id, c.id)}
                    aria-label={`${l.texto}: ${c.texto}`}
                  />
                  <span aria-hidden="true">{c.texto}</span>
                </label>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Arquivo({ p, valor, aoMudar, travada, arquivos, enviarArquivo, tirarArquivo }) {
  const entrada = useRef(null)
  const [indo, setIndo] = useState(false)
  const [erro, setErro] = useState('')
  const ids = valor ?? []

  const escolher = async (evento) => {
    const escolhidos = [...evento.target.files].slice(0, p.quantos - ids.length)
    evento.target.value = ''
    if (escolhidos.some((a) => a.size > LIMITES.bytesDoArquivo)) {
      setErro('O arquivo passa de 10 MB.')
      return
    }
    setErro('')
    setIndo(true)
    const novos = []
    try {
      for (const arquivo of escolhidos) novos.push(await enviarArquivo(p.id, arquivo))
    } catch (e) {
      setErro(e.message)
    } finally {
      setIndo(false)
      if (novos.length > 0) aoMudar([...ids, ...novos])
    }
  }

  const tirar = (id) => {
    tirarArquivo?.(id)
    aoMudar(ids.length > 1 ? ids.filter((x) => x !== id) : null)
  }

  return (
    <div className="fq__arquivos">
      {ids.map((id) => (
        <span key={id} className="fq__arquivo">
          <Paperclip size={15} aria-hidden="true" />
          <span>{arquivos?.get(id)?.nome ?? 'Arquivo'}</span>
          <em>{tamanhoDoArquivo(arquivos?.get(id)?.tamanho)}</em>
          <button type="button" onClick={() => tirar(id)} aria-label={`Tirar ${arquivos?.get(id)?.nome ?? 'arquivo'}`}>
            <X size={15} aria-hidden="true" />
          </button>
        </span>
      ))}
      {ids.length < p.quantos && (
        <button type="button" className="fq__anexar" disabled={travada || indo} onClick={() => entrada.current?.click()}>
          <Paperclip size={16} aria-hidden="true" />
          {indo ? 'Enviando...' : ids.length > 0 ? 'Anexar outro' : 'Anexar arquivo'}
        </button>
      )}
      <p className="fq__dica">
        Até {p.quantos} arquivo{p.quantos === 1 ? '' : 's'} de 10 MB: PDF, imagem, Word, Excel, PowerPoint, áudio, vídeo ou ZIP.
      </p>
      {erro && (
        <p className="fq__erro" role="alert">
          {erro}
        </p>
      )}
      <input ref={entrada} type="file" hidden multiple={p.quantos > 1} onChange={escolher} />
    </div>
  )
}

function DataDaResposta({ valor, aoMudar, travada, rotuloId }) {
  return (
    <input
      type="date"
      className="fq__campo fq__data"
      value={valor ?? ''}
      disabled={travada}
      aria-labelledby={rotuloId}
      onChange={(e) => aoMudar(e.target.value || null)}
    />
  )
}

const CORPO = {
  opcao: Opcoes,
  texto: Texto,
  nota: Nota,
  nps: Nota,
  data: DataDaResposta,
  ranking: Ranking,
  likert: Likert,
  arquivo: Arquivo,
}

/**
 * `numero`: o que aparece na frente. `travada`: so para ver (o editor).
 * `resto` vai para o corpo do tipo (os arquivos enviados e como enviar).
 */
export default function Pergunta({ pergunta: p, numero, valor = null, aoMudar = () => {}, erro = '', travada = false, ...resto }) {
  const Corpo = CORPO[p.tipo]
  const rotuloId = `fq-t-${p.id}`
  return (
    <div className={`fq__pergunta ${erro ? 'has-erro' : ''}`.trim()} id={`fq-p-${p.id}`}>
      <h3 className="fq__enunciado" id={rotuloId}>
        <span className="fq__numero">{numero}.</span>
        <span>
          {p.titulo || <em>Pergunta sem texto</em>}
          {p.obrigatoria && (
            <span className="fq__obrigatoria" title="Obrigatória">
              {' '}
              *
            </span>
          )}
        </span>
      </h3>
      {p.descricao && <p className="fq__descricao">{comLinks(p.descricao)}</p>}
      {p.imagem && <img className="fq__imagem" src={p.imagem} alt="" />}
      <div className="fq__corpo">
        <Corpo p={p} valor={valor} aoMudar={aoMudar} travada={travada} rotuloId={rotuloId} {...resto} />
      </div>
      {erro && (
        <p className="fq__erro" role="alert">
          {erro}
        </p>
      )}
    </div>
  )
}

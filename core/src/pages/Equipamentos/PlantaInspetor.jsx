import { useState } from 'react'
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Armchair,
  BringToFront,
  Circle,
  Copy,
  Cylinder,
  FlipHorizontal2,
  Frame,
  Hexagon,
  MapPin,
  Minus,
  Monitor,
  Plus,
  RectangleHorizontal,
  RotateCcw,
  RotateCw,
  Ruler,
  SendToBack,
  Square,
  Trash2,
} from 'lucide-react'
import Seletor from '@/components/Seletor/Seletor'
import {
  CORES_MESA,
  CORES_PILAR,
  FORMAS,
  LADOS_MAX,
  LADOS_MIN,
  MESAS_MAX,
  ROTULO_ELEMENTO,
  ROTULO_FORMA,
  SALA_MAXIMA,
  SALA_MINIMA,
  ajustarTamanho,
  clarear,
  comForma,
  comQuantidade,
  comVariante,
  partesDaMesa,
  regraDoTamanho,
  temTamanho,
  tipoDoElemento,
} from '@/domain/planta'

const limitarSala = (cm) => Math.min(SALA_MAXIMA, Math.max(SALA_MINIMA, Math.round(cm) || SALA_MINIMA))
const graus360 = (g) => (((Number(g) || 0) % 360) + 360) % 360

/** O desenho da forma (nos botoes e no menu da barra). */
export function IconeDaForma({ forma, tamanho = 16 }) {
  const Icone = { retangular: RectangleHorizontal, quadrada: Square, redonda: Circle, poligono: Hexagon }[forma] ?? Square
  return <Icone size={tamanho} strokeWidth={1.9} />
}

/** Os botoes de escolher um (como um seletor de abas). */
function Escolha({ rotulo, opcoes, valor, aoMudar }) {
  return (
    <div className="planta__campo">
      <span>{rotulo}</span>
      <div className="planta__escolha" role="group" aria-label={rotulo}>
        {opcoes.map((o) => (
          <button
            key={String(o.valor)}
            type="button"
            className={o.valor === valor ? 'is-atual' : ''}
            aria-pressed={o.valor === valor}
            aria-label={o.rotulo ? undefined : o.dica}
            title={o.dica}
            onClick={() => o.valor !== valor && aoMudar(o.valor)}
          >
            {o.icone}
            {o.rotulo && <span>{o.rotulo}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}

/* um botao redondo de cada mudanca de camada, com o atalho na dica */
const CAMADAS = [
  { acao: 'frente', rotulo: 'Trazer para a frente', atalho: 'Ctrl+Shift+↑', Icone: BringToFront },
  { acao: 'subir', rotulo: 'Subir uma camada', atalho: 'Ctrl+↑', Icone: ArrowUp },
  { acao: 'descer', rotulo: 'Descer uma camada', atalho: 'Ctrl+↓', Icone: ArrowDown },
  { acao: 'tras', rotulo: 'Mandar para trás', atalho: 'Ctrl+Shift+↓', Icone: SendToBack },
]

/** As camadas: o que fica por cima de que. */
function Camadas({ aoCamada }) {
  return (
    <div className="planta__campo">
      <span>Camada</span>
      <div className="planta__camadas" role="group" aria-label="Camada">
        {CAMADAS.map(({ acao, rotulo, atalho, Icone }) => (
          <button key={acao} type="button" className="planta__redondo" onClick={() => aoCamada(acao)} aria-label={rotulo} title={`${rotulo} (${atalho})`}>
            <Icone size={16} />
          </button>
        ))}
      </div>
    </div>
  )
}

/** O menos / numero / mais. */
function Contador({ rotulo, valor, min, max, aoMudar }) {
  return (
    <div className="planta__campo">
      <span>{rotulo}</span>
      <div className="planta__contador">
        <button type="button" onClick={() => aoMudar(valor - 1)} disabled={valor <= min} aria-label={`Menos: ${rotulo}`}>
          <Minus size={15} />
        </button>
        <strong aria-live="polite">{valor}</strong>
        <button type="button" onClick={() => aoMudar(valor + 1)} disabled={valor >= max} aria-label={`Mais: ${rotulo}`}>
          <Plus size={15} />
        </button>
      </div>
    </div>
  )
}

/**
 * A caixa de numero que deixa digitar a vontade: so muda o desenho quando
 * o numero e valido, e volta ao valor de verdade ao sair.
 */
function CampoNumero({ rotulo, valor, min = 2, max = SALA_MAXIMA, passo = 1, aoMudar, aoFocar }) {
  const [texto, setTexto] = useState(null)
  return (
    <label className="planta__campo">
      <span>{rotulo}</span>
      <input
        type="number"
        inputMode="decimal"
        step={passo}
        min={min}
        max={max}
        value={texto ?? String(valor)}
        onFocus={aoFocar}
        onChange={(e) => {
          setTexto(e.target.value)
          const n = Number(String(e.target.value).replace(',', '.'))
          if (e.target.value !== '' && Number.isFinite(n) && n >= min && n <= max) aoMudar(n)
        }}
        onBlur={() => setTexto(null)}
      />
    </label>
  )
}

/**
 * As cores fixas (a mesa sem setor, o movel, o chao da sala, o pilar).
 * `padrao`: o nome da primeira bolinha, a de nenhuma cor (valor '') — no
 * pilar, a cor da parede.
 */
function Cores({ rotulo, valor, aoMudar, cores = CORES_MESA, padrao = null }) {
  return (
    <div className="planta__campo">
      <span>{rotulo}</span>
      <div className="planta__cores" role="group" aria-label={rotulo}>
        {padrao && (
          <button
            type="button"
            className={`planta__cor-padrao ${!valor ? 'is-atual' : ''}`.trim()}
            aria-label={padrao}
            aria-pressed={!valor}
            title={padrao}
            onClick={() => aoMudar('')}
          />
        )}
        {cores.map((c) => (
          <button
            key={c.cor}
            type="button"
            className={valor === c.cor ? 'is-atual' : ''}
            style={{ background: c.cor }}
            aria-label={c.nome}
            aria-pressed={valor === c.cor}
            title={c.nome}
            onClick={() => aoMudar(c.cor)}
          />
        ))}
      </div>
    </div>
  )
}

/**
 * O painel da direita na edicao: a sala (sempre) e o elemento escolhido.
 * Com varios escolhidos (`varios`, quantos), so as camadas, duplicar e excluir.
 */
export default function Inspetor({
  sala,
  el,
  varios = 0,
  itens,
  marcar,
  aoMudarSala,
  aoMudar,
  aoMudarComPasso,
  aoGirar,
  aoDuplicar,
  aoExcluir,
  aoCamada,
  aoExcluirSala,
  aoPorCadeiras,
  aoEscolherPessoa,
  opcoesDePessoa,
  opcoesDeSetor,
  corDoSetor,
}) {
  const tipo = el ? tipoDoElemento(el) : null
  const comForma_ = el && (el.tipo === 'mesa' || tipo === 'pilar')
  const regra = el ? regraDoTamanho(el) : null

  /* a mesa: cada parte com o setor (a cor dele, clara) ou uma cor fixa */
  const opcoesDaParte = [
    ...opcoesDeSetor.map((o) => ({ valor: `s:${o.valor}`, rotulo: o.rotulo, cor: o.cor })),
    ...CORES_MESA.map((c) => ({ valor: `c:${c.cor}`, rotulo: `Sem setor · ${c.nome}`, cor: c.cor })),
  ]
  const mudarParte = (i, valor) => {
    const chave = String(valor).slice(2)
    const partes = partesDaMesa(el).map((p, j) => {
      if (j !== i) return p
      if (String(valor).startsWith('s:')) return { setor: chave, cor: clarear(corDoSetor(chave), 0.5) ?? p.cor }
      return { setor: '', cor: chave }
    })
    aoMudarComPasso({ partes, cor: partes[0].cor })
  }
  const partes = el?.tipo === 'mesa' ? partesDaMesa(el) : []
  const todasIguais = partes.every((p) => p.setor === partes[0]?.setor && p.cor === partes[0]?.cor)

  return (
    <aside className="planta__inspetor" aria-label="Sala e elemento escolhido">
      {/* a sala: sempre a vista, o tamanho em metros */}
      <section className="planta__cartao">
        <h3 className="planta__cartaotitulo">
          <Ruler size={15} /> Sala
        </h3>
        <label className="planta__campo">
          <span>Nome</span>
          <input value={sala.nome} maxLength={60} onFocus={marcar} onChange={(e) => aoMudarSala({ nome: e.target.value })} />
        </label>
        <div className="planta__tamanho">
          <CampoNumero
            rotulo="Largura (m)"
            valor={Math.round(sala.largura) / 100}
            min={SALA_MINIMA / 100}
            max={SALA_MAXIMA / 100}
            passo={0.1}
            aoFocar={marcar}
            aoMudar={(n) => aoMudarSala({ largura: limitarSala(n * 100) })}
          />
          <span className="planta__vezes" aria-hidden="true">
            ×
          </span>
          <CampoNumero
            rotulo="Altura (m)"
            valor={Math.round(sala.altura) / 100}
            min={SALA_MINIMA / 100}
            max={SALA_MAXIMA / 100}
            passo={0.1}
            aoFocar={marcar}
            aoMudar={(n) => aoMudarSala({ altura: limitarSala(n * 100) })}
          />
        </div>
      </section>

      {(el || varios > 1) && (
      <section className="planta__cartao">
        {!el ? (
          <>
            <h3 className="planta__cartaotitulo">{varios} elementos escolhidos</h3>
            <Camadas aoCamada={aoCamada} />
            <div className="planta__botoes">
              <button type="button" className="planta__botao" onClick={aoDuplicar} title="Duplicar ao lado (Ctrl+D)">
                <Copy size={15} /> Duplicar
              </button>
              <button type="button" className="planta__botao planta__botao--perigo" onClick={aoExcluir}>
                <Trash2 size={15} /> Excluir
              </button>
            </div>
          </>
        ) : (
          <>
            <h3 className="planta__cartaotitulo">
              {ROTULO_ELEMENTO[tipo]}
              {el.tipo === 'cadeira' && el.posto ? ' com assento' : ''}
            </h3>

            {/* o bloco vira sala ou pilar (e volta) */}
            {el.tipo === 'bloco' && (
              <Escolha
                rotulo="É um"
                valor={tipo}
                aoMudar={(v) => aoMudarComPasso(comVariante(el, v))}
                opcoes={[
                  { valor: 'bloco', rotulo: 'Bloco', icone: <Archive size={15} />, dica: 'Móvel: armário, estante, bancada' },
                  { valor: 'sala', rotulo: 'Sala', icone: <Frame size={15} />, dica: 'Cômodo: paredes e o nome no meio' },
                  { valor: 'pilar', rotulo: 'Pilar', icone: <Cylinder size={15} />, dica: 'Pilar da construção' },
                ]}
              />
            )}

            {/* o assento avulso vira equipamento independente (e volta) */}
            {el.tipo === 'posto' && (
              <Escolha
                rotulo="É um"
                valor={tipo}
                aoMudar={(v) =>
                  aoMudarComPasso(
                    v === 'equipamento'
                      ? { equipamento: true, usuarioId: null, nome: !el.nome || ['Posto', 'Assento'].includes(el.nome) ? 'Equipamento' : el.nome }
                      : { equipamento: false, nome: !el.nome || el.nome === 'Equipamento' ? 'Assento' : el.nome },
                  )
                }
                opcoes={[
                  { valor: 'posto', rotulo: 'Assento', icone: <MapPin size={15} />, dica: 'Lugar de alguém: os itens ficam em uso com a pessoa' },
                  { valor: 'equipamento', rotulo: 'Equipamento', icone: <Monitor size={15} />, dica: 'Ligado sem ninguém usando: os itens ficam em uso' },
                ]}
              />
            )}

            {(el.tipo === 'mesa' || el.tipo === 'texto' || tipo === 'bloco' || tipo === 'sala') && (
              <label className="planta__campo">
                <span>{tipo === 'sala' ? 'Nome da sala' : 'Escrito no desenho'}</span>
                <input
                  value={el.rotulo ?? ''}
                  maxLength={el.tipo === 'texto' ? 80 : 60}
                  placeholder={tipo === 'sala' ? 'Ex.: Banheiro' : tipo === 'bloco' ? 'Ex.: Armário, Inventário' : ''}
                  onFocus={marcar}
                  onChange={(e) => aoMudar({ rotulo: e.target.value })}
                />
              </label>
            )}
            {el.tipo === 'porta' && (
              <label className="planta__campo">
                <span>Nome da porta</span>
                <input value={el.rotulo ?? ''} maxLength={40} placeholder="Ex.: Porta 823, Entrada" onFocus={marcar} onChange={(e) => aoMudar({ rotulo: e.target.value })} />
              </label>
            )}
            {el.tipo === 'posto' && (
              <label className="planta__campo">
                <span>{el.equipamento ? 'Nome do equipamento' : 'Nome do assento'}</span>
                <input
                  value={el.nome ?? ''}
                  maxLength={60}
                  placeholder={el.equipamento ? 'Ex.: Servidor, PC da recepção' : 'Ex.: DECO (roteador)'}
                  onFocus={marcar}
                  onChange={(e) => aoMudar({ nome: e.target.value })}
                />
              </label>
            )}

            {/* a forma da mesa e do pilar */}
            {comForma_ && (
              <Escolha
                rotulo={`Forma · ${ROTULO_FORMA[el.forma ?? 'retangular']}`}
                valor={el.forma ?? 'retangular'}
                aoMudar={(f) => aoMudarComPasso(comForma(el, f))}
                opcoes={FORMAS.map((f) => ({ valor: f, icone: <IconeDaForma forma={f} />, dica: ROTULO_FORMA[f] }))}
              />
            )}
            {comForma_ && el.forma === 'poligono' && (
              <Contador rotulo="Pontas" valor={el.lados ?? 6} min={LADOS_MIN} max={LADOS_MAX} aoMudar={(n) => aoMudarComPasso({ lados: n })} />
            )}
            {el.tipo === 'mesa' && (el.forma === 'retangular' || el.forma === 'quadrada' || !el.forma) && (
              <Contador rotulo="Mesas juntas" valor={el.qtd ?? 1} min={1} max={MESAS_MAX} aoMudar={(n) => aoMudarComPasso(comQuantidade(el, n))} />
            )}

            {/* o setor de cada mesa (a divisoria), ou uma cor sem setor */}
            {el.tipo === 'mesa' && (
              <div className="planta__campo">
                <span>{partes.length > 1 ? 'Setor de cada mesa' : 'Setor da mesa'}</span>
                <div className="planta__partes">
                  {partes.map((p, i) => (
                    <div key={i} className="planta__parte">
                      {partes.length > 1 && <small>{i + 1}</small>}
                      <Seletor
                        valor={p.setor ? `s:${p.setor}` : `c:${p.cor}`}
                        aoMudar={(v) => mudarParte(i, v)}
                        opcoes={opcoesDaParte}
                        vazio="Escolha o setor"
                        largo
                        aria-label={partes.length > 1 ? `Setor da mesa ${i + 1}` : 'Setor da mesa'}
                      />
                    </div>
                  ))}
                </div>
                {partes.length > 1 && !todasIguais && (
                  <button type="button" className="planta__link" onClick={() => aoMudarComPasso({ partes: partes.map(() => ({ ...partes[0] })) })}>
                    Todas como a mesa 1
                  </button>
                )}
              </div>
            )}

            {(tipo === 'bloco' || tipo === 'sala') && (
              <Cores rotulo={tipo === 'sala' ? 'Cor do chão' : 'Cor'} valor={el.cor} aoMudar={(cor) => aoMudarComPasso({ cor })} />
            )}
            {tipo === 'pilar' && (
              <Cores
                rotulo="Cor"
                cores={CORES_PILAR}
                padrao="Cor da parede"
                valor={el.corPilar ?? ''}
                aoMudar={(corPilar) => aoMudarComPasso({ corPilar })}
              />
            )}
            {tipo === 'bloco' && (
              <>
                <label className="planta__check">
                  <input type="checkbox" checked={Boolean(el.guarda)} onChange={(e) => aoMudarComPasso({ guarda: e.target.checked })} />
                  <span>Guarda itens do inventário</span>
                </label>
                {!el.guarda && itens.length > 0 && (
                  <p className="planta__aviso planta__aviso--pequeno">
                    {itens.length === 1 ? 'O item guardado aqui sai' : `Os ${itens.length} itens guardados aqui saem`} da planta ao salvar.
                  </p>
                )}
              </>
            )}
            {el.tipo === 'bloco' && tipo !== 'bloco' && itens.length > 0 && (
              <p className="planta__aviso planta__aviso--pequeno">
                {itens.length === 1 ? 'O item guardado aqui sai' : `Os ${itens.length} itens guardados aqui saem`} da planta ao salvar.
              </p>
            )}

            {/* a porta: com a abertura (e para que lado) ou so a porta */}
            {el.tipo === 'porta' && (
              <>
                <Escolha
                  rotulo="Como aparece"
                  valor={el.estilo ?? 'abertura'}
                  aoMudar={(estilo) => aoMudarComPasso({ estilo })}
                  opcoes={[
                    { valor: 'abertura', rotulo: 'Com abertura', dica: 'A folha aberta e o arco' },
                    { valor: 'simples', rotulo: 'Só a porta', dica: 'A porta fechada na parede' },
                  ]}
                />
                {(el.estilo ?? 'abertura') === 'abertura' && (
                  <Escolha
                    rotulo="Abre para"
                    valor={el.espelho ? 'direita' : 'esquerda'}
                    aoMudar={(lado) => aoMudarComPasso({ espelho: lado === 'direita' })}
                    opcoes={[
                      { valor: 'esquerda', rotulo: 'Esquerda' },
                      { valor: 'direita', rotulo: 'Direita' },
                    ]}
                  />
                )}
              </>
            )}

            {/* quem senta e o setor (a cor) da cadeira */}
            {el.tipo === 'cadeira' && (
              <>
                <div className="planta__campo">
                  <span>Quem senta</span>
                  <Seletor
                    valor={el.usuarioId || null}
                    aoMudar={(v) => aoEscolherPessoa(v || null)}
                    opcoes={opcoesDePessoa}
                    vazio={el.apelido ? `${el.apelido} (escolha a pessoa)` : 'Ninguém'}
                    largo
                    aria-label="Quem senta"
                  />
                </div>
                <div className="planta__campo">
                  <span>Setor (a cor da cadeira)</span>
                  <Seletor
                    valor={el.setor || ''}
                    aoMudar={(v) => aoMudarComPasso({ setor: v || '', cor: v ? corDoSetor(v) ?? '' : '' })}
                    opcoes={[{ valor: '', rotulo: 'Sem setor' }, ...opcoesDeSetor]}
                    vazio="Sem setor"
                    largo
                    aria-label="Setor da cadeira"
                  />
                </div>
                <label className="planta__check">
                  <input
                    type="checkbox"
                    checked={Boolean(el.posto)}
                    onChange={(e) => aoMudarComPasso({ posto: e.target.checked ? { apelido: el.apelido ?? '', usuarioId: el.usuarioId ?? null } : null })}
                  />
                  <span>É um assento com equipamento</span>
                </label>
                {!el.posto && itens.length > 0 && (
                  <p className="planta__aviso planta__aviso--pequeno">
                    {itens.length === 1 ? 'O item deste assento sai' : `Os ${itens.length} itens deste assento saem`} da planta ao salvar.
                  </p>
                )}
              </>
            )}

            {/* o tamanho, dentro da regra da forma */}
            {temTamanho(el.tipo) &&
              (el.tipo === 'porta' || regra === 'quadrado' ? (
                <CampoNumero
                  rotulo={el.tipo === 'porta' ? 'Largura do vão (cm)' : 'Tamanho (cm)'}
                  valor={el.w}
                  aoFocar={marcar}
                  aoMudar={(n) => aoMudar(ajustarTamanho(el, { w: n }))}
                />
              ) : regra === 'fila' ? (
                <CampoNumero rotulo="Lado de cada mesa (cm)" valor={el.h} aoFocar={marcar} aoMudar={(n) => aoMudar(ajustarTamanho(el, { h: n }))} />
              ) : (
                <div className="planta__tamanho">
                  <CampoNumero
                    rotulo={(el.qtd ?? 1) > 1 ? 'Comprimento (cm)' : 'Largura (cm)'}
                    valor={el.w}
                    aoFocar={marcar}
                    aoMudar={(n) => aoMudar(ajustarTamanho(el, { w: n }))}
                  />
                  <span className="planta__vezes" aria-hidden="true">
                    ×
                  </span>
                  <CampoNumero
                    rotulo={(el.qtd ?? 1) > 1 ? 'Fundo (cm)' : 'Altura (cm)'}
                    valor={el.h}
                    aoFocar={marcar}
                    aoMudar={(n) => aoMudar(ajustarTamanho(el, { h: n }))}
                  />
                </div>
              ))}
            {el.tipo === 'texto' && (
              <CampoNumero rotulo="Tamanho da letra (cm)" valor={el.tam} min={4} max={300} aoFocar={marcar} aoMudar={(n) => aoMudar({ tam: n })} />
            )}

            {el.tipo !== 'posto' && (
              <div className="planta__giro">
                <CampoNumero rotulo="Giro (graus)" valor={el.rot ?? 0} min={-360} max={720} aoFocar={marcar} aoMudar={(n) => aoMudar({ rot: graus360(n) })} />
                <button type="button" className="planta__redondo" onClick={() => aoGirar(-90)} aria-label="Girar 90 graus para a esquerda" title="Girar para a esquerda">
                  <RotateCcw size={16} />
                </button>
                <button type="button" className="planta__redondo" onClick={() => aoGirar(90)} aria-label="Girar 90 graus para a direita" title="Girar para a direita">
                  <RotateCw size={16} />
                </button>
                {['cadeira', 'mesa', 'bloco'].includes(el.tipo) && (
                  <button
                    type="button"
                    className={`planta__redondo ${el.espelho ? 'is-atual' : ''}`.trim()}
                    onClick={() => aoMudarComPasso({ espelho: !el.espelho })}
                    aria-pressed={Boolean(el.espelho)}
                    title={el.tipo === 'cadeira' ? 'Espelhar (vira a cadeira para o outro lado)' : 'Espelhar'}
                  >
                    <FlipHorizontal2 size={16} />
                  </button>
                )}
              </div>
            )}

            {el.tipo === 'mesa' && (
              <button type="button" className="planta__botao" onClick={aoPorCadeiras}>
                <Armchair size={15} /> Pôr cadeiras em volta
              </button>
            )}

            {/* a porta e o ponto do assento ficam sempre por cima: sem camada */}
            {el.tipo !== 'porta' && el.tipo !== 'posto' && <Camadas aoCamada={aoCamada} />}

            <div className="planta__botoes">
              <button type="button" className="planta__botao" onClick={aoDuplicar} title="Duplicar ao lado (Ctrl+D)">
                <Copy size={15} /> Duplicar
              </button>
              <button type="button" className="planta__botao planta__botao--perigo" onClick={aoExcluir}>
                <Trash2 size={15} /> Excluir
              </button>
            </div>
          </>
        )}
      </section>
      )}

      <button type="button" className="planta__botao planta__botao--perigo planta__excluirsala" onClick={aoExcluirSala}>
        <Trash2 size={15} /> Excluir esta sala
      </button>
    </aside>
  )
}

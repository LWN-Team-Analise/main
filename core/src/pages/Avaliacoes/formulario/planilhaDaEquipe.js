import { perguntasDoResumo } from '@/domain/formularioEquipe'

/* ============================================================
   A planilha das respostas de um formulario da equipe, do jeito que o
   Microsoft Forms exporta (como a dos formularios do cliente,
   planilhaFormularios.js): uma linha por resposta, com Id, hora de inicio,
   hora de conclusao, e-mail e nome, e uma coluna por pergunta. A escolha
   multipla sai "A;B;"; cada afirmacao do Likert e uma coluna.

   Com alguma resposta de obra, a Obra vai no fim (o Forms nao tinha).

   No anonimo o e-mail e "anonymous", o nome fica vazio e a data e so o dia,
   tambem como no Forms.
   ============================================================ */

const juntos = (textos) => textos.map((t) => `${t};`).join('')

/* a pergunta vira uma ou mais colunas: { titulo, tipo, largura, ler(resposta) } */
function colunasDa(p, registros) {
  const titulo = p.titulo || 'Pergunta sem texto'
  const coluna = (tipo, largura, ler) => [{ titulo, tipo, largura, ler }]
  switch (p.tipo) {
    case 'opcao':
      return coluna('texto', p.multipla ? 40 : 28, (v) => (p.multipla ? juntos(v.map((o) => o.texto)) : v.map((o) => o.texto).join(';')))
    case 'ranking':
      return coluna('texto', 40, (v) => juntos(v.map((o) => o.texto)))
    case 'nota':
    case 'nps':
      return coluna('inteiro', 16, (v) => v)
    case 'data':
      return coluna('data', 14, (v) => v)
    case 'arquivo':
      return coluna('texto', 48, (v) => v.map((a) => a.url).join('\n'))
    case 'likert': {
      /* as afirmacoes de hoje e as que sairam mas tem resposta */
      const linhas = new Map(p.linhas.map((l) => [l.id, l.texto]))
      for (const r of registros) {
        const dada = r.respostas.find((x) => x.id === p.id && x.tipo === 'likert')
        dada?.valor.forEach(({ linha }) => linhas.has(linha.id) || linhas.set(linha.id, linha.texto))
      }
      return [...linhas].map(([id, texto]) => ({
        titulo: `${titulo} [${texto}]`,
        tipo: 'texto',
        largura: 22,
        ler: (v) => v.find((x) => x.linha.id === id)?.coluna.texto ?? '',
      }))
    }
    default: {
      /* o "so numero" vira numero na planilha, se todas as dadas forem */
      const dadas = registros.flatMap((r) => r.respostas.filter((x) => x.id === p.id).map((x) => x.valor))
      const numeros = dadas.length > 0 && dadas.every((v) => typeof v === 'number')
      return numeros ? coluna('decimal', 14, (v) => v) : coluna('texto', p.longo ? 60 : 34, (v) => String(v))
    }
  }
}

export function abasDoFormulario(formulario, registros) {
  const { anonimo } = formulario
  const comObra = registros.some((r) => r.obra)
  const perguntas = perguntasDoResumo(formulario.perguntas, registros).flatMap((p) =>
    colunasDa(p, registros).map((c) => ({ ...c, id: p.id, tipoDaPergunta: p.tipo })),
  )
  return [
    {
      nome: 'Respostas',
      tabela: 'Respostas',
      colunas: [
        { titulo: 'Id', tipo: 'inteiro', largura: 6 },
        { titulo: 'Hora de início', tipo: anonimo ? 'data' : 'dataHora', largura: 17 },
        { titulo: 'Hora de conclusão', tipo: anonimo ? 'data' : 'dataHora', largura: 17 },
        { titulo: 'E-mail', tipo: 'texto', largura: 28 },
        { titulo: 'Nome', tipo: 'texto', largura: 26 },
        ...perguntas.map(({ titulo, tipo, largura }) => ({ titulo, tipo, largura })),
        ...(comObra ? [{ titulo: 'Obra', tipo: 'texto', largura: 30 }] : []),
      ],
      linhas: registros.map((r, i) => [
        i + 1,
        r.iniciadoEm ?? r.respondidoEm,
        r.respondidoEm,
        anonimo ? 'anonymous' : (r.email ?? ''),
        anonimo ? '' : (r.nome ?? ''),
        ...perguntas.map((c) => {
          const dada = r.respostas.find((x) => x.id === c.id && x.tipo === c.tipoDaPergunta)
          return dada ? c.ler(dada.valor) : null
        }),
        ...(comObra ? [r.obra ?? ''] : []),
      ]),
    },
  ]
}

/**
 * Uma aba para cada formulario montado no site que algum cliente respondeu,
 * dos `envios` ao cliente (Avaliacoes > Formularios). As perguntas saem das
 * proprias respostas; em Nome vai a empresa.
 */
export function abasDosMontados(envios) {
  const respondidos = envios
    .filter((e) => e.tipo === 'formulario' && e.respondidoEm && e.respostas)
    .sort((a, b) => String(a.respondidoEm).localeCompare(String(b.respondidoEm)))
  const porFormulario = new Map()
  for (const e of respondidos) porFormulario.set(e.formularioId, [...(porFormulario.get(e.formularioId) ?? []), e])
  return [...porFormulario].map(([id, lista]) => ({
    ...abasDoFormulario(
      { perguntas: [], anonimo: false },
      lista.map((e) => ({
        nome: e.clienteNome,
        email: e.meio === 'email' ? e.destino : null,
        obra: e.obraId ? [e.clienteNome, e.obraProposta].filter(Boolean).join(' - ') : null,
        iniciadoEm: e.abertoEm,
        respondidoEm: e.respondidoEm,
        respostas: e.respostas,
      })),
    )[0],
    nome: lista[0].formularioTitulo,
    tabela: `Formulario${id}`,
  }))
}

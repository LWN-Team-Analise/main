import { lazy } from 'react'

/* ============================================================
   AS TELAS, CADA UMA NO SEU ARQUIVO

   Quem abre o site baixa so a tela em que entrou; antes vinham todas de uma
   vez. Com a primeira ja aberta e o aparelho parado, as outras chegam por
   tras (`adiantarTelas`), e trocar de tela continua na hora.

   Os estilos nao sao assim: vem todos no comeco (src/estilos.js).
   ============================================================ */

const TELAS = []

/* depois de uma publicacao, a pagina aberta pede um arquivo que nao existe
   mais: recarregar traz a versao nova. Uma vez so por minuto, senao um
   servidor com problema viraria um laco */
const RECARREGOU = 'atmosfera-tela-recarga'
function recarregar() {
  try {
    if (navigator.onLine === false || Date.now() - Number(sessionStorage.getItem(RECARREGOU) || 0) < 60_000) return false
    sessionStorage.setItem(RECARREGOU, String(Date.now()))
  } catch {
    /* sem onde anotar, nao da para saber se ja recarregou */
    return false
  }
  window.location.reload()
  return true
}

const esperar = (ms) => new Promise((pronto) => setTimeout(pronto, ms))

/** Uma tela que so e baixada quando alguem abre. `nome`: o export, quando nao e o padrao. */
function tela(importar, nome = 'default') {
  TELAS.push(importar)
  return lazy(async () => {
    let modulo
    try {
      modulo = await importar()
    } catch {
      /* a rede que piscou: mais uma tentativa antes de desistir */
      await esperar(800)
      try {
        modulo = await importar()
      } catch (erro) {
        /* recarregando: a tela fica esperando, sem mostrar erro */
        if (recarregar()) return new Promise(() => {})
        throw erro
      }
    }
    return { default: modulo[nome] }
  })
}

/**
 * Baixa o resto das telas, uma por vez, com o aparelho parado. Nao faz isso
 * em internet lenta nem com a economia de dados ligada: ali cada tela vem
 * quando for aberta.
 */
export function adiantarTelas() {
  const rede = navigator.connection
  /* (o "3g" fica de fora: o navegador diz isso ate de Wi-Fi bom, e o resto
     das telas junto pesa menos que uma foto) */
  if (rede?.saveData || /2g/.test(rede?.effectiveType ?? '')) return () => {}
  const quandoParar = window.requestIdleCallback ?? ((fazer) => setTimeout(fazer, 200))
  let vivo = true
  const relogio = setTimeout(async () => {
    for (const importar of TELAS) {
      await new Promise((pronto) => quandoParar(pronto))
      if (!vivo) return
      /* a que falhar agora e baixada quando a pessoa abrir */
      await importar().catch(() => {})
    }
  }, 4000)
  return () => {
    vivo = false
    clearTimeout(relogio)
  }
}

export const Login = tela(() => import('@/pages/Login/Login'))
export const Home = tela(() => import('@/pages/Home/Home'))
export const Privacy = tela(() => import('@/pages/Privacy/Privacy'))
export const Obras = tela(() => import('@/pages/Obras/Obras'))
export const ObraDetalhe = tela(() => import('@/pages/Obras/ObraDetalhe'))
export const Clientes = tela(() => import('@/pages/Clientes/Clientes'))
export const Concluidas = tela(() => import('@/pages/Concluidas/Concluidas'))
export const Ponto = tela(() => import('@/pages/Ponto/Ponto'))
export const Encontros = tela(() => import('@/pages/Encontros/Encontros'))
export const Atualizacoes = tela(() => import('@/pages/Frotas/Atualizacoes'))
export const Localizacao = tela(() => import('@/pages/Frotas/Localizacao'))
export const Avaliacoes = tela(() => import('@/pages/Avaliacoes/Avaliacoes'))
export const EditorFormulario = tela(() => import('@/pages/Avaliacoes/formulario/EditorFormulario'))
export const Usuarios = tela(() => import('@/pages/Usuarios/Usuarios'))
export const SetorPagina = tela(() => import('@/pages/Usuarios/SetorPagina'))
export const GerenciarPermissoes = tela(() => import('@/pages/Usuarios/GerenciarPermissoes'))
export const Configuracoes = tela(() => import('@/pages/Configuracoes/Configuracoes'))
export const Despesas = tela(() => import('@/pages/Despesas/Despesas'))
export const MeusEnvios = tela(() => import('@/pages/Despesas/MeusEnvios'))
export const EnviosGerais = tela(() => import('@/pages/Despesas/EnviosGerais'))
export const EnviosDaPessoa = tela(() => import('@/pages/Despesas/EnviosGerais'), 'EnviosDaPessoa')
export const Frotas = tela(() => import('@/pages/Frotas/Frotas'))
export const Comercial = tela(() => import('@/pages/Comercial/Comercial'))
export const Turnos = tela(() => import('@/pages/Turnos/Turnos'))
export const Registros = tela(() => import('@/pages/Frotas/Registros'))
export const RetornoOutlook = tela(() => import('@/pages/Login/RetornoOutlook'))
export const ChatEquipe = tela(() => import('@/pages/Chat/ChatEquipe'))
export const Dashboard = tela(() => import('@/pages/Diretoria/Dashboard'))
export const Insumos = tela(() => import('@/pages/Insumos/Insumos'))
export const Treinamentos = tela(() => import('@/pages/Treinamentos/Treinamentos'))
export const Eventos = tela(() => import('@/pages/Eventos/Eventos'))
export const ObrasCanceladas = tela(() => import('@/pages/Concluidas/ObrasCanceladas'))
export const Equipamentos = tela(() => import('@/pages/Equipamentos/Equipamentos'))
export const Movimentacoes = tela(() => import('@/pages/Equipamentos/Movimentacoes'))
export const Manutencoes = tela(() => import('@/pages/Equipamentos/Manutencoes'))
export const Organograma = tela(() => import('@/pages/Usuarios/Organograma'))
export const Documentos = tela(() => import('@/pages/Qualidade/Documentos'))
export const MinhasTarefas = tela(() => import('@/pages/Qualidade/MinhasTarefas'))
export const Correio = tela(() => import('@/pages/Qualidade/Correio'))
export const TelaDaExcelencia = tela(() => import('@/pages/Excelencia'))
export const Chamados = tela(() => import('@/pages/Tecnologia/Chamados'))
export const Desenvolvimento = tela(() => import('@/pages/Tecnologia/Desenvolvimento'))
export const Licencas = tela(() => import('@/pages/Tecnologia/Licencas'))
export const SaudeDoSite = tela(() => import('@/pages/Tecnologia/SaudeDoSite'))
export const SegurancaDigital = tela(() => import('@/pages/Tecnologia/SegurancaDigital'))
export const Cultura = tela(() => import('@/pages/Cultura/Cultura'))
export const Desempenho = tela(() => import('@/pages/Desempenho/Desempenho'))
export const EditorProva = tela(() => import('@/pages/Desempenho/EditorProva'))
export const MinhasAvaliacoes = tela(() => import('@/pages/Desempenho/MinhasAvaliacoes'))
export const Responder = tela(() => import('@/pages/Desempenho/Responder'))
export const Resultados = tela(() => import('@/pages/Desempenho/Resultados'))
export const Solicitacoes = tela(() => import('@/pages/Demandas/Solicitacoes'))
export const NovaSolicitacao = tela(() => import('@/pages/Demandas/Solicitacoes'), 'NovaSolicitacao')
export const Solicitacao = tela(() => import('@/pages/Demandas/Solicitacao'))
export const Central = tela(() => import('@/pages/Demandas/Central'))
export const Demanda = tela(() => import('@/pages/Demandas/Demanda'))
export const Projetos = tela(() => import('@/pages/Projetos/Projetos'))
export const Projeto = tela(() => import('@/pages/Projetos/Projeto'))
export const Integracao = tela(() => import('@/pages/Integracao/Integracao'))
export const Jornada = tela(() => import('@/pages/Jornada/Jornada'))
export const AlmoxarifeNaArea = tela(() => import('@/pages/Almoxarife/AlmoxarifeNaArea'))

import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import Login from '@/pages/Login/Login'
import Home from '@/pages/Home/Home'
import Privacy from '@/pages/Privacy/Privacy'
import Obras from '@/pages/Obras/Obras'
import ObraDetalhe from '@/pages/Obras/ObraDetalhe'
import Clientes from '@/pages/Clientes/Clientes'
import Concluidas from '@/pages/Concluidas/Concluidas'
import Ponto from '@/pages/Ponto/Ponto'
import Encontros from '@/pages/Encontros/Encontros'
import Atualizacoes from '@/pages/Frotas/Atualizacoes'
import Localizacao from '@/pages/Frotas/Localizacao'
import Avaliacoes from '@/pages/Avaliacoes/Avaliacoes'
import EditorFormulario from '@/pages/Avaliacoes/formulario/EditorFormulario'
import Usuarios from '@/pages/Usuarios/Usuarios'
import SetorPagina from '@/pages/Usuarios/SetorPagina'
import GerenciarPermissoes from '@/pages/Usuarios/GerenciarPermissoes'
import Configuracoes from '@/pages/Configuracoes/Configuracoes'
import Despesas from '@/pages/Despesas/Despesas'
import MeusEnvios from '@/pages/Despesas/MeusEnvios'
import EnviosGerais, { EnviosDaPessoa } from '@/pages/Despesas/EnviosGerais'
import Frotas from '@/pages/Frotas/Frotas'
import Comercial from '@/pages/Comercial/Comercial'
import Turnos from '@/pages/Turnos/Turnos'
import Registros from '@/pages/Frotas/Registros'
import RetornoOutlook from '@/pages/Login/RetornoOutlook'
import ChatEquipe from '@/pages/Chat/ChatEquipe'
import Dashboard from '@/pages/Diretoria/Dashboard'
import Insumos from '@/pages/Insumos/Insumos'
import Treinamentos from '@/pages/Treinamentos/Treinamentos'
import Eventos from '@/pages/Eventos/Eventos'
import ObrasCanceladas from '@/pages/Concluidas/ObrasCanceladas'
import Equipamentos from '@/pages/Equipamentos/Equipamentos'
import Movimentacoes from '@/pages/Equipamentos/Movimentacoes'
import Manutencoes from '@/pages/Equipamentos/Manutencoes'
import Organograma from '@/pages/Usuarios/Organograma'
import Documentos from '@/pages/Qualidade/Documentos'
import MinhasTarefas from '@/pages/Qualidade/MinhasTarefas'
import Correio from '@/pages/Qualidade/Correio'
import TelaDaExcelencia from '@/pages/Excelencia'
import Chamados from '@/pages/Tecnologia/Chamados'
import Desenvolvimento from '@/pages/Tecnologia/Desenvolvimento'
import Licencas from '@/pages/Tecnologia/Licencas'
import SaudeDoSite from '@/pages/Tecnologia/SaudeDoSite'
import SegurancaDigital from '@/pages/Tecnologia/SegurancaDigital'
import Cultura from '@/pages/Cultura/Cultura'
import Desempenho from '@/pages/Desempenho/Desempenho'
import EditorProva from '@/pages/Desempenho/EditorProva'
import MinhasAvaliacoes from '@/pages/Desempenho/MinhasAvaliacoes'
import Responder from '@/pages/Desempenho/Responder'
import Resultados from '@/pages/Desempenho/Resultados'
import Solicitacoes, { NovaSolicitacao } from '@/pages/Demandas/Solicitacoes'
import Solicitacao from '@/pages/Demandas/Solicitacao'
import Central from '@/pages/Demandas/Central'
import Demanda from '@/pages/Demandas/Demanda'
import Projetos from '@/pages/Projetos/Projetos'
import Projeto from '@/pages/Projetos/Projeto'
import Integracao from '@/pages/Integracao/Integracao'
import Jornada from '@/pages/Jornada/Jornada'
import AlmoxarifeNaArea from '@/pages/Almoxarife/AlmoxarifeNaArea'
import ProtectedRoute from './ProtectedRoute'

/* O LWN Control (o Almoxarife) e a tela do lwncontrol (public/almoxarife),
   fora do React: o servidor entrega a pagina dele em /core/app/control
   (vercel.json, vite.config.js). Chegando aqui por um link de dentro do
   React, basta carregar o endereco de verdade. A sessao vai junto pelo
   localStorage.

   A marca em sessionStorage evita o laco: a pagina do LWN Control a apaga
   ao abrir (sessao.js); se ela ainda esta aqui, o servidor devolveu o
   React de novo e recarregar nao adianta. */
const MARCA_CONTROL = 'lwn-control-recarga'
function LwnControl() {
  const { pathname } = window.location
  const destino = pathname.startsWith('/core/app/control') ? pathname : '/core/app/control'
  let tentou = false
  try {
    tentou = Date.now() - Number(sessionStorage.getItem(MARCA_CONTROL) || 0) < 10000
    sessionStorage.setItem(MARCA_CONTROL, String(Date.now()))
  } catch {
    tentou = false
  }
  if (tentou) return <p style={{ padding: 24 }}>Não foi possível abrir o LWN Control. Recarregue a página.</p>
  window.location.replace(destino)
  return null
}

/**
 * O endereco que mudou de lugar: leva para o novo com o que vinha depois
 * do "?" (o periodo do link do aviso do Ponto, no Teams) e o :usuarioId.
 */
function Mudou({ para }) {
  const { search } = useLocation()
  const { usuarioId } = useParams()
  const destino = usuarioId ? `${para}/${encodeURIComponent(usuarioId)}` : para
  return <Navigate to={{ pathname: destino, search }} replace />
}

/**
 * O link com o /core repetido (".../core/core/app/obras/12"), dos avisos
 * do Teams mandados antes do conserto do endereco: leva para o endereco
 * certo. O formulario do cliente (/core/pesquisa/<token>) e outra pagina,
 * fora do sistema — carrega ela de verdade, sem login.
 */
function CoreRepetido() {
  const { pathname, search, hash } = useLocation()
  const certo = pathname.replace(/^\/core(?=\/|$)/, '') || '/'
  if (certo.startsWith('/pesquisa/')) {
    window.location.replace(`/core${certo}`)
    return null
  }
  return <Navigate to={{ pathname: certo, search, hash }} replace />
}

/**
 * Envolve a rota interna na guarda de sessao — e, quando a tela pede,
 * tambem na de permissao do cargo.
 */
function Interna({ children, ...guarda }) {
  return <ProtectedRoute {...guarda}>{children}</ProtectedRoute>
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/politica-de-privacidade" element={<Privacy />} />
      {/* para onde a Microsoft devolve a janelinha do login com Outlook */}
      <Route path="/outlook" element={<RetornoOutlook />} />

      <Route
        path="/app"
        element={
          <Interna permissao="ver_inicio">
            <Home />
          </Interna>
        }
      />
      <Route
        path="/app/obras"
        element={
          <Interna permissao="ver_obras">
            <Obras />
          </Interna>
        }
      />
      <Route
        path="/app/obras/:id"
        element={
          <Interna permissao="ver_obras">
            <ObraDetalhe />
          </Interna>
        }
      />
      <Route
        path="/app/clientes"
        element={
          <Interna permissao="ver_clientes">
            <Clientes />
          </Interna>
        }
      />
      {/* Concluidas nao esta mais no menu: abre pelo botao "Concluídas" de
          Obras. O endereco continua o mesmo, e os links antigos (o do Teams,
          em server/avisosObra.js, e a busca) seguem abrindo a tela */}
      <Route
        path="/app/concluidas"
        element={
          <Interna permissao="ver_concluidas">
            <Concluidas />
          </Interna>
        }
      />
      {/* A MESMA tela da obra, so que travada: abre por dentro de Concluidas
          e volta para la. Obra encerrada e registro — da para ver tudo, mas
          nao da para mexer em nada. */}
      <Route
        path="/app/concluidas/:id"
        element={
          <Interna permissao="ver_concluidas">
            <ObraDetalhe somenteLeitura voltarPara="/app/concluidas" />
          </Interna>
        }
      />
      {/* a folha de ponto (atualizacao 51), com `ver_ponto` (atualizacao 55):
          cada um ve e assina a sua (e o link do aviso do Teams). Ver a dos
          outros e importar e `gerenciar_ponto`, que a API confere */}
      <Route
        path="/app/ponto"
        element={
          <Interna permissao="ver_ponto">
            <Ponto />
          </Interna>
        }
      />
      {/* a mesma tela com o seletor de pessoa, as Assinaturas e o Importar:
          o "Ponto da equipe" da Area admin */}
      <Route
        path="/app/ponto/equipe"
        element={
          <Interna permissao="gerenciar_ponto">
            <Ponto equipe />
          </Interna>
        }
      />
      {/* os horarios dos checks com horario das obras (o ponto de encontro) */}
      <Route
        path="/app/encontros"
        element={
          <Interna permissao="ver_encontros">
            <Encontros />
          </Interna>
        }
      />
      {/* A area Administrativo saiu (atualizacao 55): os enderecos dela levam
          para as telas de sempre, com o que vinha depois do "?" */}
      <Route path="/app/administrativo" element={<Navigate to="/app" replace />} />
      <Route path="/app/administrativo/ponto" element={<Mudou para="/app/ponto" />} />
      <Route path="/app/administrativo/reembolso" element={<Mudou para="/app/despesas/gerais" />} />
      <Route path="/app/administrativo/reembolso/:usuarioId" element={<Mudou para="/app/despesas/gerais" />} />
      <Route path="/app/administrativo/encontros" element={<Mudou para="/app/encontros" />} />
      <Route path="/app/administrativo/frotas" element={<Mudou para="/app/frotas/atualizacoes" />} />
      <Route path="/app/administrativo/turnos" element={<Mudou para="/app/turnos" />} />
      {/* o Dashboard da Area da diretoria (era a aba Dashboard da pagina
          inicial): os numeros da empresa e a exportacao para o Power BI */}
      <Route
        path="/app/diretoria"
        element={
          <Interna permissao="ver_dashboard">
            <Dashboard />
          </Interna>
        }
      />
      {/* os pedidos de insumos (atualizacao 57): cada um pede e acompanha os
          seus; os de todos, para atender, sao de `gerenciar_insumos` (a API
          confere as duas em cada chamada de /api/insumos) */}
      <Route
        path="/app/insumos"
        element={
          <Interna permissao="ver_insumos">
            <Insumos />
          </Interna>
        }
      />
      <Route
        path="/app/insumos/pedidos"
        element={
          <Interna permissao="gerenciar_insumos">
            <Insumos equipe />
          </Interna>
        }
      />
      {/* os treinamentos (atualizacao 67): cada um assiste os seus; cadastrar
          e acompanhar quem assistiu e `gerenciar_treinamentos` */}
      <Route
        path="/app/treinamentos"
        element={
          <Interna permissao="ver_treinamentos">
            <Treinamentos />
          </Interna>
        }
      />
      <Route
        path="/app/treinamentos/acompanhamento"
        element={
          <Interna permissao="gerenciar_treinamentos">
            <Treinamentos acompanhamento />
          </Interna>
        }
      />
      {/* o organograma (atualizacao 59), na Area admin: `ver_organograma`;
          editar e `editar_organograma` */}
      <Route
        path="/app/organograma"
        element={
          <Interna permissao="ver_organograma">
            <Organograma />
          </Interna>
        }
      />
      {/* os notebooks e PCs (atualizacao 59), na Area da excelencia */}
      <Route
        path="/app/equipamentos"
        element={
          <Interna permissao="ver_equipamentos">
            <Equipamentos />
          </Interna>
        }
      />
      {/* as solicitacoes a Excelencia (atualizacao 82): cada um pede e
          acompanha as suas; a Central, de quem atende, e `ver_exc_demandas`
          (a API confere em cada chamada de /api/demandas) */}
      <Route
        path="/app/solicitacoes"
        element={
          <Interna permissao="ver_solicitacoes">
            <Solicitacoes />
          </Interna>
        }
      />
      <Route
        path="/app/solicitacoes/nova"
        element={
          <Interna permissao="ver_solicitacoes">
            <NovaSolicitacao />
          </Interna>
        }
      />
      <Route
        path="/app/solicitacoes/:id"
        element={
          <Interna permissao="ver_solicitacoes">
            <Solicitacao />
          </Interna>
        }
      />
      <Route
        path="/app/excelencia/demandas"
        element={
          <Interna permissao="ver_exc_demandas">
            <Central />
          </Interna>
        }
      />
      <Route
        path="/app/excelencia/demandas/:id"
        element={
          <Interna permissao="ver_exc_demandas">
            <Demanda />
          </Interna>
        }
      />
      {/* os eventos e o LWN Cast (atualizacao 87): ver e a caixa da tela;
          criar, editar e excluir e `editar_eventos` */}
      <Route
        path="/app/excelencia/eventos-e-lwn-cast"
        element={
          <Interna permissao="ver_exc_eventos_e_lwn_cast">
            <Eventos />
          </Interna>
        }
      />
      {/* os Projetos da Excelencia (atualizacao 88): ver e `ver_exc_projetos`;
          mexer e `projetos_editar` (a API confere em cada chamada) */}
      <Route
        path="/app/excelencia/projetos"
        element={
          <Interna permissao="ver_exc_projetos">
            <Projetos />
          </Interna>
        }
      />
      <Route
        path="/app/excelencia/projetos/:id"
        element={
          <Interna permissao="ver_exc_projetos">
            <Projeto />
          </Interna>
        }
      />
      {/* o historico de cada item do inventario e as manutencoes (atualizacao 89) */}
      <Route
        path="/app/excelencia/movimentacoes"
        element={
          <Interna permissao="ver_exc_movimentacoes">
            <Movimentacoes />
          </Interna>
        }
      />
      <Route
        path="/app/excelencia/manutencoes"
        element={
          <Interna permissao="ver_exc_manutencoes">
            <Manutencoes />
          </Interna>
        }
      />
      {/* a integracao dos novos colaboradores e quem saiu (atualizacao 90) */}
      <Route
        path="/app/excelencia/integracao-e-desligamento"
        element={
          <Interna permissao="ver_exc_integracao_e_desligamento">
            <Integracao />
          </Interna>
        }
      />
      {/* a jornada de cada obra, como num rastreio (atualizacao 92) */}
      <Route
        path="/app/excelencia/jornada-do-cliente"
        element={
          <Interna permissao="ver_exc_jornada_do_cliente">
            <Jornada />
          </Interna>
        }
      />
      {/* a atualizacao 93: o Suporte de TI e as avaliacoes de cada um (Seu
          espaco), Tecnologia e Seguranca, a Avaliacao de Desempenho e o
          Desenvolvimento e Cultura */}
      <Route
        path="/app/suporte"
        element={
          <Interna permissao="ver_suporte">
            <Chamados key="meus" meus />
          </Interna>
        }
      />
      <Route
        path="/app/minhas-avaliacoes"
        element={
          <Interna permissao="ver_minhas_avaliacoes">
            <MinhasAvaliacoes />
          </Interna>
        }
      />
      <Route
        path="/app/minhas-avaliacoes/:id"
        element={
          <Interna permissao="ver_minhas_avaliacoes">
            <Responder />
          </Interna>
        }
      />
      <Route
        path="/app/excelencia/chamados"
        element={
          <Interna permissao="ver_exc_chamados">
            <Chamados />
          </Interna>
        }
      />
      <Route
        path="/app/excelencia/desenvolvimento"
        element={
          <Interna permissao="ver_exc_desenvolvimento">
            <Desenvolvimento />
          </Interna>
        }
      />
      <Route
        path="/app/excelencia/licencas"
        element={
          <Interna permissao="ver_exc_licencas">
            <Licencas />
          </Interna>
        }
      />
      <Route
        path="/app/excelencia/seguranca-digital"
        element={
          <Interna permissao="ver_exc_seguranca_digital">
            <SegurancaDigital />
          </Interna>
        }
      />
      <Route
        path="/app/excelencia/saude-do-site"
        element={
          <Interna permissao="ver_exc_saude_do_site">
            <SaudeDoSite />
          </Interna>
        }
      />
      <Route
        path="/app/excelencia/avaliacao-de-desempenho"
        element={
          <Interna permissao="ver_exc_avaliacao_de_desempenho">
            <Desempenho />
          </Interna>
        }
      />
      <Route
        path="/app/excelencia/avaliacao-de-desempenho/nova"
        element={
          <Interna permissao="desempenho_editar">
            <EditorProva />
          </Interna>
        }
      />
      <Route
        path="/app/excelencia/avaliacao-de-desempenho/:id"
        element={
          <Interna permissao="desempenho_editar">
            <EditorProva />
          </Interna>
        }
      />
      <Route
        path="/app/excelencia/avaliacao-de-desempenho/:id/resultados"
        element={
          <Interna permissao="desempenho_editar">
            <Resultados />
          </Interna>
        }
      />
      <Route
        path="/app/excelencia/desenvolvimento-e-cultura"
        element={
          <Interna permissao="ver_exc_desenvolvimento_e_cultura">
            <Cultura />
          </Interna>
        }
      />
      {/* as outras telas da Area da excelencia (atualizacao 95): cada uma confere a sua permissao */}
      <Route
        path="/app/excelencia/:tela"
        element={
          <Interna permissao="area_excelencia">
            <TelaDaExcelencia />
          </Interna>
        }
      />
      {/* as obras canceladas (atualizacao 59), na area do Almoxarife */}
      <Route
        path="/app/obras-canceladas"
        element={
          <Interna permissao="ver_obras_canceladas">
            <ObrasCanceladas />
          </Interna>
        }
      />
      {/* a Area da qualidade (atualizacao 58): os documentos em funil, como o
          Comercial, e os pedidos de envio pelo correio. A API confere as
          mesmas chaves em cada chamada de /api/qualidade */}
      <Route
        path="/app/qualidade/documentos"
        element={
          <Interna permissao="ver_documentos">
            <Documentos />
          </Interna>
        }
      />
      <Route
        path="/app/qualidade/correio"
        element={
          <Interna permissao="ver_correio">
            <Correio />
          </Interna>
        }
      />
      <Route path="/app/qualidade" element={<Mudou para="/app/qualidade/documentos" />} />
      {/* as tarefas da Qualidade de cada um (atualizacao 78), em Seu espaco: a
          tarefa pode ir para alguem de outro setor */}
      <Route
        path="/app/tarefas"
        element={
          <Interna permissao="ver_tarefas">
            <MinhasTarefas />
          </Interna>
        }
      />
      {/* os funis de venda (os negocios do Pipedrive); a API confere a
          mesma chave em cada chamada de /api/comercial */}
      <Route
        path="/app/comercial"
        element={
          <Interna permissao="ver_comercial">
            <Comercial />
          </Interna>
        }
      />
      {/* os turnos da equipe, no desenho dos Turnos do Teams (atualizacao 31) */}
      <Route
        path="/app/turnos"
        element={
          <Interna permissao="ver_turnos">
            <Turnos />
          </Interna>
        }
      />
      <Route
        path="/app/avaliacoes"
        element={
          <Interna permissao="ver_avaliacoes">
            <Avaliacoes />
          </Interna>
        }
      />
      {/* o questionario montado no site, para a equipe ou para o cliente:
          montar, enviar e ver as respostas. A API confere a chave de cada um */}
      <Route
        path="/app/avaliacoes/formularios/:id"
        element={
          <Interna permissoes={['formularios_equipe', 'editar_avaliacoes']}>
            <EditorFormulario />
          </Interna>
        }
      />
      <Route
        path="/app/usuarios"
        element={
          <Interna permissao="ver_usuarios">
            <Usuarios />
          </Interna>
        }
      />
      {/* a tela de um setor (nome, cor e permissoes): so quem edita setor */}
      <Route
        path="/app/usuarios/setores/:id"
        element={
          <Interna permissao="editar_cargo">
            <SetorPagina />
          </Interna>
        }
      />
      {/* a tela unica das permissoes: por setor, por cargo ou por pessoa
          (?por=), com todos lado a lado (14/12) */}
      <Route
        path="/app/usuarios/permissoes"
        element={
          <Interna permissao="editar_cargo">
            <GerenciarPermissoes />
          </Interna>
        }
      />
      {/* os enderecos de antes (a tabela de setores e as especificas) */}
      <Route path="/app/usuarios/permissoes-setores" element={<Navigate to="/app/usuarios/permissoes" replace />} />
      <Route
        path="/app/usuarios/permissoes-especificas"
        element={<Navigate to="/app/usuarios/permissoes?por=pessoa" replace />}
      />
      {/* Despesas abre com ver_despesas — a API confere a mesma chave em
          cada chamada de /api/despesas, entao digitar o endereco ou chamar
          a API na mao da no mesmo. */}
      <Route
        path="/app/despesas"
        element={
          <Interna permissao="ver_despesas">
            <Despesas />
          </Interna>
        }
      />
      <Route
        path="/app/despesas/envios"
        element={
          <Interna permissao="ver_despesas">
            <MeusEnvios />
          </Interna>
        }
      />
      {/* Envios gerais: os envios da equipe, com o filtro por tipo e por
          periodo. revisar_despesa_geral depende de ver_despesas, e a API
          confere as duas em cada chamada. */}
      <Route
        path="/app/despesas/gerais"
        element={
          <Interna permissao="revisar_despesa_geral">
            <EnviosGerais />
          </Interna>
        }
      />
      <Route
        path="/app/despesas/gerais/:usuarioId"
        element={
          <Interna permissao="revisar_despesa_geral">
            <EnviosDaPessoa />
          </Interna>
        }
      />
      {/* Frotas abre com ver_frotas, e a lista de registros tambem: a API
          confere a mesma chave em cada chamada de /api/frotas. */}
      <Route
        path="/app/frotas"
        element={
          <Interna permissao="ver_frotas">
            <Frotas />
          </Interna>
        }
      />
      <Route
        path="/app/frotas/registros"
        element={
          <Interna permissao="ver_frotas">
            <Registros />
          </Interna>
        }
      />
      {/* os carros em uso e os que voltaram pedindo atencao (era o Frotas da
          area Administrativo) e a localizacao dos carros (era o calendario das
          reservas: o endereco antigo leva para ela) */}
      <Route
        path="/app/frotas/atualizacoes"
        element={
          <Interna permissao="ver_frotas">
            <Atualizacoes />
          </Interna>
        }
      />
      <Route
        path="/app/frotas/localizacao"
        element={
          <Interna permissao="ver_frotas">
            <Localizacao />
          </Interna>
        }
      />
      <Route path="/app/frotas/calendario" element={<Navigate to="/app/frotas/localizacao" replace />} />
      <Route
        path="/app/control/*"
        element={
          <Interna permissao="ver_almoxarife">
            <LwnControl />
          </Interna>
        }
      />
      {/* A Area almoxarife do menu por area: a tela do Almoxarife num quadro,
          DENTRO do Atmosfera, com o menu daqui (AlmoxarifeNaArea). O
          /app/control continua abrindo a tela dele inteira, para os links de
          fora (os avisos do Teams, os e-mails) */}
      <Route
        path="/app/almoxarife/*"
        element={
          <Interna permissao="ver_almoxarife">
            <AlmoxarifeNaArea />
          </Interna>
        }
      />
      {/* Configuracoes nao tem trava: e onde todo mundo cuida da propria conta */}
      <Route
        path="/app/configuracoes"
        element={
          <Interna>
            <Configuracoes />
          </Interna>
        }
      />
      {/* a mesma tela sem o menu do Atmosfera: a aba Configurações do LWN
          Control (public/almoxarife) a mostra num iframe */}
      <Route
        path="/app/configuracoes/embutida"
        element={
          <Interna>
            <Configuracoes embutida />
          </Interna>
        }
      />
      {/* o chat da equipe tambem nao: conversar e de todo mundo que entra */}
      <Route
        path="/app/chat"
        element={
          <Interna>
            <ChatEquipe />
          </Interna>
        }
      />

      <Route path="/core/*" element={<CoreRepetido />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}

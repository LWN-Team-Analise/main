import { Navigate, useParams } from 'react-router-dom'
import { useDados } from '@/context/DadosContext'
import { TELAS_DA_AREA } from '@/domain/excelencia'
import { Auditorias, Melhorias, Ocorrencias, Planos } from './Auditoria'
import { Reclamacoes, Relacionamento } from './Cliente'
import Equipe from './Equipe'
import { Indicadores, Metas, Riscos } from './Estrategia'
import { Orcamento, Planejamento } from './Gestao'
import { Decisoes, Procedimentos, Processos } from './Governanca'
import { CalendarioEditorial, Campanhas, Comunicacao } from './Marketing'
import Painel from './Painel'
import Relatorios from './Relatorios'

/* /app/excelencia/:tela — as telas da atualizacao 95, pelo id delas em
   domain/excelencia.js. Cada uma abre com a permissao dela; a area so nao
   basta. */
const TELAS = {
  painel: Painel,
  relacionamento: Relacionamento,
  'reclamacoes-e-sugestoes': Reclamacoes,
  processos: Processos,
  procedimentos: Procedimentos,
  'decisoes-e-aprovacoes': Decisoes,
  auditorias: Auditorias,
  ocorrencias: Ocorrencias,
  'planos-de-acao': Planos,
  melhorias: Melhorias,
  'calendario-editorial': CalendarioEditorial,
  comunicacao: Comunicacao,
  campanhas: Campanhas,
  indicadores: Indicadores,
  metas: Metas,
  riscos: Riscos,
  relatorios: Relatorios,
  equipe: Equipe,
  planejamento: Planejamento,
  orcamento: Orcamento,
}

export default function TelaDaExcelencia() {
  const { tela: id } = useParams()
  const { pode } = useDados()
  const tela = TELAS_DA_AREA.find((t) => t.id === id)
  const Componente = TELAS[id]
  if (!tela || !Componente || !pode(tela.permissao)) return <Navigate to="/app" replace />
  /* a chave: a busca e os filtros de uma tela nao passam para a outra */
  return <Componente key={id} />
}

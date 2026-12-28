import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, NavLink, matchPath, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { useTheme } from '@/context/ThemeContext'
import { useDados } from '@/context/DadosContext'
import Avatar from '@/components/Avatar/Avatar'
import Busca from '@/components/Busca/Busca'
import IlhaAviso from '@/components/IlhaAviso/IlhaAviso'
import PedidoInclusao from '@/components/PedidoInclusao/PedidoInclusao'
import Confirma from '@/components/Confirma/Confirma'
import Estrelas from '@/components/Estrelas/Estrelas'
import ModalAvisoGeral from '@/components/AvisoGeral/ModalAvisoGeral'
import AvisoEntrada from '@/components/AvisoEntrada/AvisoEntrada'
import NotificacoesPopup from '@/components/NotificacoesPopup/NotificacoesPopup'
import { ModalEvento } from '@/pages/Home/ModalAgenda'
import ModalSolicitarOS from '@/pages/Obras/ModalSolicitarOS'
import { ehAplicativo } from '@/utils/dispositivo'
import useNaoLidasChat from '@/hooks/useNaoLidasChat'
import { useNotificacoesAutomaticas } from '@/hooks/useNotificacoesCelular'
import * as notifApi from '@/services/notificacoesService'
import { primeiroNome, saudacao } from '@/utils/pessoa'
import { dataHora } from '@/utils/formato'
import { painelPorChave } from '@/domain/permissoes'
import { TELAS_EXCELENCIA } from '@/domain/excelencia'
/* O nome do arquivo diz para QUAL FUNDO a logo foi feita:
   ...White = para fundo branco (modo claro)
   ...Black = para fundo preto  (modo escuro) */
import logoModoClaro from '@/assets/firstLogoWhite.png'
import logoModoEscuro from '@/assets/firstLogoBlack.webp'
import { useAcoesDaTela } from './acoesDoMais'
import { ICONE_EXCELENCIA } from './iconesExcelencia'
import { ABAS_URGENTES, definirRecarga, publicarNovidades, useSeloDaAba, useSeloDaArea, useTemPendencia } from './novidades'
import './AppShell.css'

const traco = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
}

const Icone = {
  inicio: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />
    </svg>
  ),
  obras: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="M4 20V6.5a1 1 0 0 1 .7-.95l7-2.2a1 1 0 0 1 1.3.95V20" />
      <path d="M13 10h6a1 1 0 0 1 1 1v9M3 20h18" />
      <path d="M7 8.5h2M7 12h2M7 15.5h2M16 13.5h1M16 16.5h1" />
    </svg>
  ),
  clientes: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <rect x="3" y="8" width="18" height="12" rx="2" />
      <path d="M8.5 8V5.8A1.8 1.8 0 0 1 10.3 4h3.4a1.8 1.8 0 0 1 1.8 1.8V8" />
      <path d="M3 13h18M10.5 13v1.6h3V13" />
    </svg>
  ),
  /* Solicitar: a folha com o + (o "Solicitar OS" do Almoxarife) */
  solicitar: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M12 17.5v-6M9 14.5h6" />
    </svg>
  ),
  /* o "Mais" do alto da barra: a seta que alarga o menu (e encolhe, virada) */
  seta: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco} strokeWidth="1.9">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  ),
  /* a setinha das areas com submenu (Almoxarife, Administrativo) */
  chevron: () => (
    <svg viewBox="0 0 24 24" width="15" height="15" {...traco} strokeWidth="2">
      <path d="m6 9 6 6 6-6" />
    </svg>
  ),
  /* os grupos da Area da excelencia (domain/excelencia.js); as telas de
     dentro deles estao em iconesExcelencia.jsx */
  processos: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <rect x="3" y="4" width="7" height="6" rx="1.5" />
      <rect x="14" y="14" width="7" height="6" rx="1.5" />
      <path d="M10 7h4.5a3 3 0 0 1 3 3v4M14 17H9.5a3 3 0 0 1-3-3v-4" />
    </svg>
  ),
  auditorias: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m20 20-4.9-4.9M8 10.8l1.8 1.8 3.2-3.5" />
    </svg>
  ),
  tecnologia: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M9 20h6M12 16v4" />
    </svg>
  ),
  inventario: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="m12 3 8 4v10l-8 4-8-4V7z" />
      <path d="m4 7 8 4 8-4M12 11v10" />
    </svg>
  ),
  indicadores: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="M4 4v16h16" />
      <path d="m7.5 14.5 3.5-4 3 2.5 5-6.5" />
    </svg>
  ),
  gestao: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 12h.01" />
    </svg>
  ),
  /* Meu painel (o inicio do painel do setor): os cards */
  painel: () => (
    <svg viewBox="0 0 24 24" width="17" height="17" {...traco}>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.6" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.6" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.6" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.6" />
    </svg>
  ),
  /* pontos de encontro das obras: o alfinete do mapa */
  encontro: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.4" />
    </svg>
  ),
  /* volta para o Atmosfera: o mesmo globo do LWN Control */
  atmosfera: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="M21.54 15H17a2 2 0 0 0-2 2v4.54" />
      <path d="M7 3.34V5a3 3 0 0 0 3 3a2 2 0 0 1 2 2c0 1.1.9 2 2 2a2 2 0 0 0 2-2c0-1.1.9-2 2-2h3.17" />
      <path d="M11 21.95V18a2 2 0 0 0-2-2a2 2 0 0 1-2-2v-1a2 2 0 0 0-2-2H2.05" />
      <circle cx="12" cy="12" r="10" />
    </svg>
  ),
  /* Ponto: a folha com o relogio no canto (a folha de ponto) */
  ponto: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="M13 20.5H6a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 6 3.5h9A1.5 1.5 0 0 1 16.5 5v4" />
      <path d="M8 8h5M8 11.5h3" />
      <circle cx="16.5" cy="16.5" r="4.5" />
      <path d="M16.5 14.2v2.3l1.6 1" />
    </svg>
  ),
  avaliacoes: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="m12 3.6 2.6 5.3 5.9.85-4.25 4.15 1 5.85L12 16.99 6.75 19.75l1-5.85L3.5 9.75l5.9-.85z" />
    </svg>
  ),
  despesas: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="M6 3.5h12v17l-2.4-1.5-2.4 1.5-2.4-1.5-2.4 1.5L6 20.5z" />
      <path d="M9 8h6M9 11.5h6M9 15h3.5" />
    </svg>
  ),
  frotas: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
      <circle cx="7" cy="17" r="2" />
      <path d="M9 17h6" />
      <circle cx="17" cy="17" r="2" />
    </svg>
  ),
  /* Almoxarife: a caixa de ferramentas */
  almoxarife: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <rect x="3" y="8" width="18" height="12" rx="2" />
      <path d="M9 8V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v2M3 13h18M10 13v2h4v-2" />
    </svg>
  ),
  /* o "fi fi-rr-calendar-clock" do Flaticon (UIcons, regular rounded), tirado
     da propria fonte de icones: e um desenho cheio, entao vai com fill e
     sem o traco dos outros. A caixa e maior que a dos outros icones
     porque o glifo ocupa o quadrado inteiro. */
  comercial: () => (
    <svg viewBox="-2 -26 28 28" width="21" height="21" fill="currentColor" aria-hidden="true">
      <path d="M16.96-14L17.04-14Q15.12-14 13.52-13.04Q11.92-12.08 10.96-10.48Q10-8.88 10-6.96Q10-5.04 10.96-3.44Q11.92-1.84 13.52-0.92Q15.12 0 17 0Q18.88 0 20.48-0.96Q22.08-1.92 23.04-3.52Q24-5.12 24-7Q24-8.88 23.04-10.48Q22.08-12.08 20.48-13.04Q18.88-14 16.96-14L16.96-14ZM16.96-2L17.04-2Q15.68-2 14.52-2.68Q13.36-3.36 12.68-4.48Q12-5.60 12-6.96Q12-8.32 12.68-9.48Q13.36-10.64 14.52-11.32Q15.68-12 17-12Q18.32-12 19.48-11.32Q20.64-10.64 21.32-9.48Q22-8.32 22-7Q22-5.68 21.32-4.52Q20.64-3.36 19.48-2.68Q18.32-2 16.96-2L16.96-2ZM18-7.44L18.72-6.72Q19.04-6.40 19.04-6Q19.04-5.60 18.72-5.28Q18.40-4.96 18-4.96Q17.60-4.96 17.28-5.28L17.28-5.28L16.32-6.32Q16-6.56 16-6.96L16-6.96L16-9.04Q16-9.44 16.28-9.72Q16.56-10 17-10Q17.44-10 17.72-9.72Q18-9.44 18-9.04L18-9.04L18-7.44ZM24-16.96L24-17.04L24-15.04Q24-14.56 23.72-14.28Q23.44-14 23-14Q22.56-14 22.28-14.28Q22-14.56 22-15.04L22-15.04L22-17.04Q22-18.24 21.12-19.12Q20.24-20 18.96-20L18.96-20L5.04-20Q3.76-20 2.88-19.12Q2-18.24 2-17.04L2-17.04L2-16L11.04-16Q11.44-16 11.72-15.72Q12-15.44 12-15Q12-14.56 11.72-14.28Q11.44-14 10.96-14L10.96-14L2-14L2-5.04Q2-3.76 2.88-2.88Q3.76-2 5.04-2L5.04-2L9.04-2Q9.44-2 9.72-1.72Q10-1.44 10-1Q10-0.56 9.72-0.28Q9.44 0 9.04 0L9.04 0L5.04 0Q3.68 0 2.52-0.68Q1.36-1.36 0.68-2.52Q0-3.68 0-5.04L0-5.04L0-17.04Q0-18.32 0.68-19.48Q1.36-20.64 2.52-21.32Q3.68-22 5.04-22L5.04-22L6-22L6-23.04Q6-23.44 6.28-23.72Q6.56-24 7-24Q7.44-24 7.72-23.72Q8-23.44 8-22.96L8-22.96L8-22L16-22L16-23.04Q16-23.44 16.28-23.72Q16.56-24 17-24Q17.44-24 17.72-23.72Q18-23.44 18-22.96L18-22.96L18-22L19.04-22Q20.32-22 21.48-21.32Q22.64-20.64 23.32-19.48Q24-18.32 24-16.96L24-16.96Z" />
    </svg>
  ),
  /* Turnos: o calendario com as faixas dos turnos dentro */
  turnos: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.2" />
      <path d="M3.5 9.5h17M8 3v4M16 3v4M7 13.2h5M7 16.6h7.5M14.5 13.2h2.5" />
    </svg>
  ),
  usuarios: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <circle cx="9" cy="8" r="3.3" />
      <path d="M2.8 19.5a6.4 6.4 0 0 1 12.4 0" />
      <path d="M16.2 5.2a3.3 3.3 0 0 1 0 6.1M17.6 14.4a6.4 6.4 0 0 1 3.6 5.1" />
    </svg>
  ),
  /* as AREAS do menu (AREAS, mais abaixo) */
  /* Seu espaco: a pessoa */
  espaco: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6" />
    </svg>
  ),
  /* Area admin: a prancheta com o visto */
  admin: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <rect x="5" y="4.5" width="14" height="16" rx="2" />
      <path d="M9 4.5V3.5h6v1M8.8 12.4l2.2 2.2 4.4-4.4" />
    </svg>
  ),
  /* Area tecnica: o capacete */
  tecnica: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="M4.5 16.5v-1a7.5 7.5 0 0 1 15 0v1" />
      <path d="M10 8.3V5.5h4v2.8M3 16.5h18v2.5H3z" />
    </svg>
  ),
  /* Area da excelencia: a medalha */
  excelencia: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <circle cx="12" cy="14.5" r="5" />
      <path d="M8.6 10.6 6 3.5h4l2 4 2-4h4l-2.6 7.1M12 12.6v3.8" />
    </svg>
  ),
  /* Area da diretoria (e o Dashboard): as barras do grafico */
  diretoria: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="M4.5 20V11M10 20V5M15.5 20v-6M21 20H3" />
    </svg>
  ),
  /* Area da qualidade: o escudo com o visto */
  qualidade: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="M12 3.2 5 6v5.4c0 4.3 3 8 7 9.4 4-1.4 7-5.1 7-9.4V6z" />
      <path d="m8.8 12 2.3 2.3 4.2-4.4" />
    </svg>
  ),
  /* Acompanhamento dos documentos: a folha e o relogio do andamento, ocupando
     o quadro inteiro como os outros (a folha estreita sozinha ficava miuda) */
  documentos: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="M11 21H5.5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5l5 5v2.5" />
      <path d="M13 3v5h5M7 9.5h5M7 13h4M7 16.5h2.5" />
      <circle cx="17" cy="17" r="4.6" />
      <path d="M17 14.6V17l1.6 1.2" />
    </svg>
  ),
  /* Solicitacao de correio: o envelope */
  correio: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  ),
  /* Treinamentos: a tela com o play */
  treinamentos: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <rect x="3" y="4.5" width="18" height="12.5" rx="2.2" />
      <path d="m10.3 8.3 4.4 2.5-4.4 2.5zM8 20.5h8" />
    </svg>
  ),
  /* o Suporte de TI: o fone de quem atende */
  suporte: () => (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <rect x="3" y="13" width="4.5" height="6.5" rx="1.8" />
      <rect x="16.5" y="13" width="4.5" height="6.5" rx="1.8" />
      <path d="M19 19.5c0 1.4-1.6 2-4 2h-1.5" />
    </svg>
  ),
  /* Minhas tarefas: a prancheta com o feito */
  tarefas: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="M8.5 4.8h-2a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V6.8a2 2 0 0 0-2-2h-2" />
      <rect x="8.5" y="3" width="7" height="3.6" rx="1.2" />
      <path d="m8.7 13.6 2.4 2.4 4.3-4.7" />
    </svg>
  ),
  /* Insumos: a caixa */
  insumos: () => (
    <svg viewBox="0 0 24 24" width="21" height="21" {...traco}>
      <path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z" />
      <path d="M3.5 7.5 12 12l8.5-4.5M12 12v9" />
    </svg>
  ),
  config: () => (
    <svg viewBox="0 0 24 24" width="17" height="17" {...traco}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2 2 2 0 1 1-4 0 1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15a2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 4.1a2 2 0 1 1 4 0 1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 11a2 2 0 1 1 0 4 1.7 1.7 0 0 0-1.6 1z" />
    </svg>
  ),
  sair: () => (
    <svg viewBox="0 0 24 24" width="17" height="17" {...traco}>
      <path d="M14 20H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h8" />
      <path d="m17 15 3-3-3-3M20 12H10" />
    </svg>
  ),
  fechar: () => (
    <svg viewBox="0 0 24 24" width="18" height="18" {...traco} strokeWidth="2">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  ),
  /* o "Enviar aviso" do menu do botao + */
  megafone: () => (
    <svg viewBox="0 0 24 24" width="17" height="17" {...traco}>
      <path d="M4 10.2v3.6a1.2 1.2 0 0 0 1.2 1.2H7l5.6 3.6a.8.8 0 0 0 1.2-.7V6.1a.8.8 0 0 0-1.2-.7L7 9H5.2A1.2 1.2 0 0 0 4 10.2Z" />
      <path d="M17.2 9.2a4 4 0 0 1 0 5.6M19.6 6.8a7.4 7.4 0 0 1 0 10.4" />
    </svg>
  ),
  /* o "Marcar evento" do menu do botao + */
  calendario: () => (
    <svg viewBox="0 0 24 24" width="17" height="17" {...traco}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.6" />
      <path d="M3.5 9.8h17M8 3.2v3.4M16 3.2v3.4" />
    </svg>
  ),
  mais: () => (
    <svg viewBox="0 0 24 24" width="22" height="22" {...traco} strokeWidth="2.2">
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  /* a acao da tela no menu do "+" (acoesDoMais.js) */
  acrescentar: () => (
    <svg viewBox="0 0 24 24" width="17" height="17" {...traco}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
      <path d="M12 8.3v7.4M8.3 12h7.4" />
    </svg>
  ),
  /* Tres barras, e nao um desenho: separadas, cada uma gira por conta
     propria. Abrindo, o conjunto inteiro da meia volta enquanto a de
     cima e a de baixo se cruzam e a do meio some — o X nasce girando,
     que e bem diferente de duas linhas que simplesmente viram X. */
  hamburguer: () => (
    <span className="ham" aria-hidden="true">
      <span className="ham__bar ham__bar--1" />
      <span className="ham__bar ham__bar--2" />
      <span className="ham__bar ham__bar--3" />
    </span>
  ),
  nota: () => (
    <svg viewBox="0 0 24 24" width="17" height="17" {...traco}>
      <path d="M5 4h11l3 3v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
      <path d="M8 11h8M8 15h5" />
    </svg>
  ),
  chatPequeno: () => (
    <svg viewBox="0 0 24 24" width="17" height="17" {...traco}>
      <path d="M20 15a2 2 0 0 1-2 2H8l-4 3V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z" />
    </svg>
  ),
  cadeado: () => (
    <svg viewBox="0 0 24 24" width="16" height="16" {...traco} strokeWidth="1.9">
      <rect x="4.5" y="10.5" width="15" height="9.5" rx="2.2" />
      <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" />
      <path d="M12 14.4v2.2" />
    </svg>
  ),
  relogio: () => (
    <svg viewBox="0 0 24 24" width="16" height="16" {...traco} strokeWidth="1.9">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.2V12l3.2 1.9" />
    </svg>
  ),
  sino: () => (
    <svg viewBox="0 0 24 24" width="19" height="19" {...traco}>
      <path d="M18 15V10a6 6 0 1 0-12 0v5l-1.5 2.5h15z" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </svg>
  ),
}

/**
 * Barra lateral: icone + descricao embaixo.
 *
 * O menu e por AREA (AREAS, mais abaixo): no alto ficam so as telas
 * soltas, que nao sao de area nenhuma — Pagina inicial, Obras e Turnos.
 *
 * `permissao` e a chave que o cargo precisa ter para o item aparecer.
 * Item SEM `permissao` nem `permissoes` e de todo mundo (`semTv`: menos
 * da TV da empresa; `quandoNao`: so para quem NAO tem aquela permissao).
 * `tambem` sao as outras rotas que acendem o item.
 */
const MENU = [
  { id: 'inicio', rotulo: 'Página inicial', rota: '/app', exato: true, permissao: 'ver_inicio' },
  /* Concluidas saiu do menu: virou o botao "Concluídas" de Obras, e a tela
     dela (/app/concluidas) acende Obras aqui */
  { id: 'obras', rotulo: 'Obras', rota: '/app/obras', permissao: 'ver_obras', tambem: ['/app/concluidas'] },
  { id: 'turnos', rotulo: 'Turnos', rota: '/app/turnos', permissao: 'ver_turnos' },
]

/* ------------------------------------------------------------
   As que ficam na barra do celular

   No computador a bolha e vertical e cabe o menu inteiro. No
   celular ela deita no rodape, e seis itens ali so cabiam rolando
   de lado — uma barra que rola e uma barra onde ninguem acha o
   quarto item, porque nada indica que ha um quarto item.

   Entao ficam as tres do dia a dia — Pagina inicial, Obras e o
   Reembolso (o Reembolsos do Seu espaco, um ATALHO: no computador ele mora no
   Seu espaco) — e, na ponta direita, o Menu (o hamburguer), que abre
   o MENU LATERAL pela direita com o resto, area por area.
   ------------------------------------------------------------ */
const PRINCIPAIS = ['inicio', 'obras']
/* o atalho do celular: o item do Seu espaco que vira botao da barra */
const ATALHO_CELULAR = { area: 'espaco', item: 'meus-reembolsos', id: 'atalho-reembolso', rotulo: 'Reembolso' }

/* o item do menu que abre o pop-up do Solicitar OS, e nao uma tela */
const ACAO_SOLICITAR = 'solicitar'

/**
 * As abas do Almoxarife no menu completo (o hamburguer). Sao as do menu
 * dele (public/almoxarife/almoxarife.html), cada uma com a permissao
 * `almox_<modulo>` e o endereco que abre a aba direto
 * (public/almoxarife/endereco.js). O Solicitar mora no Atmosfera.
 */
const ALMOX_ABAS = [
  { id: 'almox-painel', rotulo: 'Painel', caminho: '', permissoes: ['almox_dashboard'] },
  { id: 'almox-retirada', rotulo: 'Retirada', caminho: '/retirada', permissoes: ['almox_conferencia'] },
  { id: 'almox-devolutiva', rotulo: 'Devolutiva', caminho: '/devolutiva', permissoes: ['almox_devolutiva'] },
  { id: 'almox-concluidos', rotulo: 'OS Concluídas', caminho: '/concluidos', permissoes: ['almox_concluidos'] },
  { id: 'almox-certificados', rotulo: 'Certificados', caminho: '/certificados', permissoes: ['almox_certificados'] },
  { id: 'almox-localizacao', rotulo: 'Localização', caminho: '/localizacao', permissoes: ['almox_baias'] },
  { id: 'almox-inventario', rotulo: 'Inventário', caminho: '/inventario', permissoes: ['almox_instrumentos'] },
  {
    id: 'almox-manutencao',
    rotulo: 'Manutenção',
    caminho: '/manutencao',
    permissoes: ['almox_manutencao', 'almox_manutencao_somente_leitura'],
  },
  { id: 'almox-remanejamento', rotulo: 'Remanejamento', caminho: '/remanejamento', permissoes: ['almox_remanejamento'] },
  { id: 'almox-calibracao', rotulo: 'Calibração', caminho: '/calibracao', permissoes: ['almox_calibracao'] },
]

/* Os icones das abas do Almoxarife, os mesmos do menu dele
   (public/almoxarife/almoxarife.html) — e o submenu do menu largo. */
const glifoAlmox = (conteudo) => () => (
  <svg viewBox="0 0 24 24" width="19" height="19" {...traco}>
    {conteudo}
  </svg>
)
const ICONE_ALMOX = {
  'almox-painel': glifoAlmox(
    <>
      <rect x="3" y="3" width="7" height="9" />
      <rect x="14" y="3" width="7" height="5" />
      <rect x="14" y="12" width="7" height="9" />
      <rect x="3" y="16" width="7" height="5" />
    </>,
  ),
  'almox-retirada': glifoAlmox(
    <>
      <path d="M12 21l-8-4.5v-9l8-4.5 8 4.5v4.5" />
      <path d="M12 12l8-4.5M12 12v9M12 12 4 7.5M15 18h7M19 15l3 3-3 3" />
    </>,
  ),
  'almox-devolutiva': glifoAlmox(
    <>
      <path d="M9 10 4 15l5 5" />
      <path d="M20 4v7a4 4 0 0 1-4 4H4" />
    </>,
  ),
  'almox-concluidos': glifoAlmox(
    <>
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <path d="M22 4 12 14.01l-3-3" />
    </>,
  ),
  'almox-certificados': glifoAlmox(
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M16 13H8M16 17H8" />
    </>,
  ),
  'almox-localizacao': glifoAlmox(
    <>
      <circle cx="12" cy="10" r="3" />
      <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" />
    </>,
  ),
  'almox-inventario': glifoAlmox(<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18" />),
  'almox-manutencao': glifoAlmox(
    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />,
  ),
  'almox-remanejamento': glifoAlmox(
    <>
      <path d="m17 1 4 4-4 4" />
      <path d="M3 11V9a4 4 0 0 1 4-4h14" />
      <path d="m7 23-4-4 4-4" />
      <path d="M21 13v2a4 4 0 0 1-4 4H3" />
    </>,
  ),
  'almox-calibracao': glifoAlmox(
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </>,
  ),
}

/* ------------------------------------------------------------
   AS AREAS DO MENU

   Cada area e UM item da barra. No menu de sempre o clique abre, ao
   lado, um painel com as telas dela (SubmenuArea); no menu largo (o
   "Mais") as telas aparecem embaixo do nome da area, que abre e fecha.
   No celular, cada area e uma secao do Menu da barra de baixo.

   A area tem a propria permissao (`area_*`, 15/12): sem ela, a area some
   do menu com tudo o que tem dentro. Com ela, cada tela continua com a
   permissao dela, e a area so aparece para quem tem ao menos uma tela
   liberada la dentro. O Ponto de encontro mora em duas (a admin e a
   tecnica); na admin ele e `soComOutros` — sozinho ele nao abre a area,
   senao quem so ve os encontros ganharia uma "Área admin" com eles.

   `curto` e o nome no menu de sempre, onde o rotulo tem duas linhas
   curtas embaixo do icone. Item com `href` e pagina inteira (as abas do
   Almoxarife moram fora do React); com `acao`, um botao (o Solicitar
   abre o pop-up do pedido, sem sair da tela). Itens com `grupo` ({ id,
   rotulo, icone }) ficam juntos embaixo do nome do grupo, que abre e fecha
   (a Excelencia, domain/excelencia.js).
   ------------------------------------------------------------ */
const AREAS = [
  {
    id: 'espaco',
    rotulo: 'Seu espaço',
    curto: 'Seu espaço',
    permissao: 'area_espaco',
    itens: [
      /* a propria folha: cada um ve e assina a sua (a da equipe esta na admin) */
      { id: 'meu-ponto', icone: 'ponto', rotulo: 'Meu ponto', rota: '/app/ponto', exato: true, permissao: 'ver_ponto', semTv: true },
      {
        id: 'meus-reembolsos',
        icone: 'despesas',
        rotulo: 'Reembolsos',
        rota: '/app/despesas',
        exato: true,
        permissao: 'ver_despesas',
        tambem: ['/app/despesas/envios'],
      },
      { id: 'pedir-insumos', icone: 'insumos', rotulo: 'Pedir insumos', rota: '/app/insumos', exato: true, permissao: 'ver_insumos', semTv: true },
      /* o que a pessoa pede a Excelencia (atualizacao 82) */
      { id: 'solicitacoes', icone: 'solicitar', rotulo: 'Solicitações à Excelência', rota: '/app/solicitacoes', permissao: 'ver_solicitacoes', semTv: true },
      /* os chamados de TI de cada um (atualizacao 93) */
      { id: 'suporte', icone: 'suporte', rotulo: 'Suporte de TI', rota: '/app/suporte', exato: true, permissao: 'ver_suporte', semTv: true },
      /* os videos de treinamento de cada um (atualizacao 67) */
      { id: 'treinamentos', icone: 'treinamentos', rotulo: 'Treinamentos', rota: '/app/treinamentos', exato: true, permissao: 'ver_treinamentos', semTv: true },
      /* a avaliacao de desempenho de cada um: o "!" pisca ate ela responder (atualizacao 93) */
      { id: 'minhas-avaliacoes', icone: 'avaliacoes', rotulo: 'Minhas avaliações', rota: '/app/minhas-avaliacoes', permissao: 'ver_minhas_avaliacoes', semTv: true },
      /* as tarefas da Qualidade dadas a pessoa (atualizacao 78): com a caixa
         dela, aparece para quem ve os documentos e para quem, de outro setor,
         tem alguma aberta */
      { id: 'minhas-tarefas', icone: 'tarefas', rotulo: 'Minhas tarefas', rota: '/app/tarefas', exato: true, permissao: 'ver_tarefas', comTarefaOu: 'ver_documentos', semTv: true },
    ],
  },
  {
    id: 'admin',
    rotulo: 'Área admin',
    curto: 'Admin',
    permissao: 'area_admin',
    itens: [
      { id: 'ponto-equipe', icone: 'ponto', rotulo: 'Ponto da equipe', rota: '/app/ponto/equipe', permissao: 'gerenciar_ponto', semTv: true },
      {
        id: 'encontros',
        icone: 'encontro',
        rotulo: 'Ponto de encontro',
        rota: '/app/encontros',
        permissao: 'ver_encontros',
        semTv: true,
        soComOutros: true,
      },
      /* os Envios gerais do Reembolso: quanto cada pessoa enviou */
      {
        id: 'envios-gerais',
        icone: 'diretoria',
        rotulo: 'Dashboard de reembolso',
        rota: '/app/despesas/gerais',
        permissao: 'revisar_despesa_geral',
      },
      { id: 'insumos', icone: 'insumos', rotulo: 'Insumos', rota: '/app/insumos/pedidos', permissao: 'gerenciar_insumos' },
      /* o organograma (atualizacao 59): os setores, quem lidera e quem esta */
      { id: 'organograma', icone: 'usuarios', rotulo: 'Organograma', rota: '/app/organograma', permissao: 'ver_organograma' },
    ],
  },
  {
    id: 'almoxarife',
    rotulo: 'Área almoxarife',
    curto: 'Almoxarife',
    permissao: 'ver_almoxarife',
    /* o titulo do painel leva ao inicio do Almoxarife */
    inicio: '/app/almoxarife',
    /* cada aba abre a tela do Almoxarife DENTRO do Atmosfera, num quadro,
       com este menu (pages/Almoxarife/AlmoxarifeNaArea.jsx). Os atalhos do
       Painel Geral (aprovar, minhas obras, solicitar) acendem o Painel */
    itens: [
      ...ALMOX_ABAS.map((aba) => ({
        ...aba,
        rota: `/app/almoxarife${aba.caminho}`,
        exato: !aba.caminho,
        ...(aba.caminho ? {} : { tambem: ['/app/almoxarife/aprovar', '/app/almoxarife/minhas-obras', '/app/almoxarife/solicitar'] }),
        Glifo: ICONE_ALMOX[aba.id],
      })),
      /* as obras que o Comercial cancelou (atualizacao 59): tela do
         Atmosfera, fora do quadro do Almoxarife */
      { id: 'obras-canceladas', icone: 'obras', rotulo: 'Obras canceladas', rota: '/app/obras-canceladas', permissao: 'ver_obras_canceladas' },
    ],
  },
  {
    id: 'comercial',
    rotulo: 'Área comercial',
    curto: 'Comercial',
    permissao: 'area_comercial',
    itens: [
      { id: 'comercial', rotulo: 'Comercial', rota: '/app/comercial', permissao: 'ver_comercial' },
      { id: 'clientes', rotulo: 'Clientes', rota: '/app/clientes', permissao: 'ver_clientes' },
    ],
  },
  {
    /* a Area da qualidade (atualizacao 58): os documentos andando pelas
       etapas, como o Comercial, e os pedidos de envio pelo correio */
    id: 'qualidade',
    rotulo: 'Área da qualidade',
    curto: 'Qualidade',
    permissao: 'area_qualidade',
    itens: [
      {
        id: 'documentos-qualidade',
        icone: 'documentos',
        rotulo: 'Acompanhamento dos documentos',
        rota: '/app/qualidade/documentos',
        permissao: 'ver_documentos',
      },
      { id: 'correio', icone: 'correio', rotulo: 'Solicitação de correio', rota: '/app/qualidade/correio', permissao: 'ver_correio', semTv: true },
    ],
  },
  {
    id: 'tecnica',
    rotulo: 'Área técnica',
    curto: 'Técnica',
    permissao: 'area_tecnica',
    itens: [
      { id: 'encontros', icone: 'encontro', rotulo: 'Ponto de encontro', rota: '/app/encontros', permissao: 'ver_encontros', semTv: true },
      { id: 'frotas', rotulo: 'Frota', rota: '/app/frotas', permissao: 'ver_frotas' },
      /* o "Solicitar OS" do Almoxarife: abre o pedido num pop-up por cima da
         tela em que a pessoa esta (ModalSolicitarOS, sem obra) */
      { id: 'solicitar', rotulo: 'Solicitar instrumento', acao: ACAO_SOLICITAR, permissao: 'almox_solicitacoes', semTv: true },
    ],
  },
  {
    id: 'excelencia',
    rotulo: 'Área da excelência',
    curto: 'Excelência',
    permissao: 'area_excelencia',
    itens: TELAS_EXCELENCIA,
  },
  {
    id: 'diretoria',
    rotulo: 'Área da diretoria',
    curto: 'Diretoria',
    permissao: 'area_diretoria',
    itens: [
      /* o Dashboard que morava na pagina inicial */
      { id: 'dashboard', icone: 'diretoria', rotulo: 'Dashboard', rota: '/app/diretoria', permissao: 'ver_dashboard' },
    ],
  },
]

/* ------------------------------------------------------------
   O MENU LARGO (o "Mais" do alto da barra, no computador)

   A barra continua a mesma; o "Mais" a alarga, com o nome de cada aba ao
   lado do icone, e a PAGINA se ajusta a largura dela — nada fica atras de
   veu. Cada area vira um titulo que abre e fecha, com as telas dela
   embaixo. A escolha fica guardada no aparelho e vale para todas as telas,
   e as areas abertas tambem.
   ------------------------------------------------------------ */
const CHAVE_MENU_LARGO = 'customers.menu-largo'
let menuLargo = (() => {
  try {
    return localStorage.getItem(CHAVE_MENU_LARGO) === 'sim'
  } catch {
    return false
  }
})()

/* as areas (e os grupos, "area:grupo") abertas no menu largo. Variavel de MODULO, como `ultimaMarca`:
   cada tela monta o proprio AppShell, e a lista sobrevive a troca. null =
   ninguem mexeu ainda (abre so a area da tela atual) */
const CHAVE_AREAS_ABERTAS = 'customers.menu-areas'
let areasAbertas = (() => {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE_AREAS_ABERTAS) ?? 'null')
    return Array.isArray(salvo) ? salvo.filter((id) => typeof id === 'string') : null
  } catch {
    return null
  }
})()

/** "Minhas tarefas" para quem nao ve os documentos: com uma tarefa aberta, ou
 *  ja na pagina (ao concluir a ultima, o item nao some debaixo do mouse). */
function useComTarefa() {
  const { pathname } = useLocation()
  return useTemPendencia('tarefa_qualidade') || pathname === '/app/tarefas'
}

/** O item entra no menu de quem esta logado? A mesma regra para todo menu. */
function itemVisivel(item, pode, painelTv, comTarefa = false) {
  if (item.semTv && painelTv) return false
  if (item.comTarefaOu && !comTarefa && !pode(item.comTarefaOu)) return false
  if (item.quandoNao && pode(item.quandoNao)) return false
  if (item.permissoes) return item.permissoes.some((p) => pode(p))
  return item.permissao ? pode(item.permissao) : true
}

/**
 * As areas de quem esta logado, cada uma so com as telas que a permissao
 * abre. Area sem tela que seja dela de verdade (so com `soComOutros`) nao
 * aparece.
 */
function areasVisiveis(pode, painelTv, comTarefa) {
  return AREAS.map((area) => {
    if (area.permissao && !pode(area.permissao)) return null
    const itens = area.itens.filter((item) => itemVisivel(item, pode, painelTv, comTarefa))
    if (!itens.some((item) => !item.soComOutros)) return null
    return { ...area, itens }
  }).filter(Boolean)
}

/** A tela tem este endereco? A mesma regra do NavLink. */
function casaComRota(item, caminho) {
  if (!item.rota) return false
  return Boolean(
    matchPath({ path: item.rota, end: Boolean(item.exato) }, caminho) ||
      (item.tambem ?? []).some((rota) => matchPath({ path: rota, end: false }, caminho)),
  )
}

/**
 * Onde o endereco esta no menu: `{ area, grupo, item }` (area null para as
 * telas soltas do alto, grupo null na tela sem grupo; tudo null fora do
 * menu, como em Configuracoes).
 */
function ondeEstou(soltos, areas, caminho) {
  const solto = soltos.find((item) => casaComRota(item, caminho))
  if (solto) return { area: null, grupo: null, item: solto.id }
  for (const area of areas) {
    const item = area.itens.find((i) => casaComRota(i, caminho))
    if (item) return { area: area.id, grupo: item.grupo?.id ?? null, item: item.id }
  }
  return { area: null, grupo: null, item: null }
}

/** As telas de uma area com as de cada grupo juntas: `{ item }` ou `{ grupo, itens }`. */
function comGrupos(itens) {
  const linhas = []
  for (const item of itens) {
    const ultima = linhas.at(-1)
    if (!item.grupo) linhas.push({ id: item.id, item })
    else if (ultima?.grupo?.id === item.grupo.id) ultima.itens.push(item)
    else linhas.push({ id: item.grupo.id, grupo: item.grupo, itens: [item] })
  }
  return linhas
}

/** O desenho do item: o glifo dele (abas do Almoxarife), o da tela da Excelencia ou o do Icone. */
const glifoDo = (item) =>
  item.Glifo ?? (item.grupo && ICONE_EXCELENCIA[item.id]) ?? Icone[item.icone ?? item.id] ?? Icone.painel

/**
 * O numero vermelho no canto de cima, a direita, do icone da aba: os
 * treinamentos por concluir, as solicitacoes em aberto, as demandas novas.
 * Sai da leitura das notificacoes que o sino ja faz (novidades.js). `emLinha`: no menu do
 * celular, que nao tem icone, ele vai do lado do nome.
 */
function SeloDaAba({ item, emLinha = false }) {
  const quantos = useSeloDaAba(item.id)
  if (quantos <= 0) return null
  const urgente = ABAS_URGENTES.has(item.id)
  /* o numero e so para ver; o leitor de tela ouve o nome da aba e ", 2 pendentes" */
  return (
    <>
      <span className={`menu-selo ${urgente ? 'menu-selo--urgente' : ''} ${emLinha ? 'menu-selo--linha' : ''}`.trim()} aria-hidden="true">
        {urgente ? '!' : quantos > 99 ? '99+' : quantos}
      </span>
      <span className="sr-only">{`, ${quantos} pendente${quantos === 1 ? '' : 's'}`}</span>
    </>
  )
}

/** A area (ou o grupo) com alguma aba de numero: um pontinho vermelho no icone dela. */
function PontoDaArea({ area, emLinha = false }) {
  const tem = useSeloDaArea(area.itens)
  const urgente = useSeloDaArea((area.itens ?? []).filter((item) => ABAS_URGENTES.has(item.id)))
  if (!tem) return null
  return (
    <span
      className={`menu-selo ${urgente ? 'menu-selo--urgente' : 'menu-selo--ponto'} ${emLinha ? 'menu-selo--linha' : ''}`.trim()}
      aria-hidden="true"
    >
      {urgente ? '!' : null}
    </span>
  )
}

/* ------------------------------------------------------------
   Onde o indicador estava na tela anterior

   Isto e uma variavel de MODULO, e nao um estado — de proposito.

   Cada tela monta o proprio AppShell (`<AppShell>` esta dentro de
   Home, de Obras, de Clientes...). Entao trocar de tela nao muda
   a barra: DESTROI uma e cria outra. O indicador que nasce ja
   nasce no lugar certo, e nunca houve o que animar — era essa a
   animacao "travada e seca": nao havia animacao nenhuma, so uma
   peca nova aparecendo no destino.

   Guardada fora do React, a posicao sobrevive a troca. A barra
   nova comeca onde a antiga terminou e so entao anda ate o novo
   item, que e o que se ve como deslizar.
   ------------------------------------------------------------ */
let ultimaMarca = { x: 0, y: 0, l: 0, a: 0, ix: 0, ergue: 0, pronta: false }

/* O item que estava ACESO na tela anterior. A tela nova nasce com ele
   aceso e so na moldura seguinte passa a acender o dela: e isso que da
   aos icones (e nao so ao indicador) o caminho de um item para o outro.
   Sem isso o icone novo ja nascia erguido e o antigo ja nascia no chao,
   enquanto o indicador ainda estava a caminho. */
let ultimoMostrado = null

/* a rolagem da lista do computador, pelo mesmo motivo: a barra nova
   nasceria rolada para o topo e o item clicado pularia de lugar */
let ultimaRolagem = 0

/* Posicao de `el` medida a partir da caixa de `ate`, somando os offsets.
   Offset e medida de LAYOUT: ignora transform, entao nem o icone erguido
   nem uma transicao pela metade entortam a conta. */
function posicaoDentro(el, ate) {
  let x = 0
  let y = 0
  let no = el
  while (no && no !== ate) {
    x += no.offsetLeft
    y += no.offsetTop
    no = no.offsetParent
  }
  return no === ate ? { x, y } : null
}

/** Avatar do rodape: abre o menu de Configuracoes / Sair. */
/**
 * `naBarra` e a copia que mora DENTRO da barra de cima, no celular.
 *
 * A outra copia flutua no canto, em `position: fixed`. Flutuando, ela
 * passava por cima do campo de busca — e onde ela cai depende do
 * recorte do aparelho (a area segura do iPhone), entao nao havia conta
 * que a deixasse alinhada em todo telefone.
 *
 * Dentro da barra ela e um item como os outros: nao ha o que alinhar, e
 * nao ha como sobrepor. As duas copias existem ao mesmo tempo no HTML e
 * o CSS mostra uma de cada vez — a do canto no computador, a da barra
 * no celular.
 */
function MenuUsuario({ naBarra = false }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [aberto, setAberto] = useState(false)
  const meuPainel = painelPorChave(user?.painel)
  /* sair fecha a sessao e leva embora o que estiver aberto: pergunta antes */
  const [saindo, setSaindo] = useState(false)
  const caixa = useRef(null)

  /* fecha ao clicar fora ou no Esc */
  useEffect(() => {
    if (!aberto) return undefined

    const foraDaCaixa = (evento) => {
      if (!caixa.current?.contains(evento.target)) setAberto(false)
    }
    const aoTeclar = (evento) => {
      if (evento.key === 'Escape') setAberto(false)
    }

    document.addEventListener('mousedown', foraDaCaixa)
    document.addEventListener('keydown', aoTeclar)
    return () => {
      document.removeEventListener('mousedown', foraDaCaixa)
      document.removeEventListener('keydown', aoTeclar)
    }
  }, [aberto])

  const sair = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className={`euzinho ${naBarra ? 'euzinho--barra' : ''}`.trim()} ref={caixa}>
      {aberto && (
        <div className="euzinho__menu" role="menu">
          <p className="euzinho__quem">
            <strong>{user?.name ?? 'Usuário'}</strong>
            <span>{user?.cargoNome ?? user?.email ?? ''}</span>
          </p>
          {/* o painel do setor (atualizacao 53), logo acima de Configuracoes:
              leva ao inicio dele. Setor sem painel nao ve o botao */}
          {meuPainel && !user?.painelTv && (
            <button
              type="button"
              role="menuitem"
              className="euzinho__item"
              onClick={() => {
                setAberto(false)
                navigate(meuPainel.rota)
              }}
              title={`O painel do seu setor: ${meuPainel.rotulo}`}
            >
              <Icone.painel />
              Meu painel
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="euzinho__item"
            onClick={() => {
              setAberto(false)
              navigate('/app/configuracoes')
            }}
          >
            <Icone.config />
            Configurações
          </button>
          <button
            type="button"
            role="menuitem"
            className="euzinho__item euzinho__item--sair"
            onClick={() => {
              setAberto(false)
              setSaindo(true)
            }}
          >
            <Icone.sair />
            Sair
          </button>
        </div>
      )}

      <button
        type="button"
        className={`euzinho__botao ${aberto ? 'is-aberto' : ''}`.trim()}
        onClick={() => setAberto((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-label="Conta e configurações"
        title={user?.name ?? 'Conta'}
      >
        <Avatar nome={user?.name} foto={user?.foto} tamanho={naBarra ? 32 : 40} />
      </button>

      <Confirma
        aberto={saindo}
        titulo="Sair do sistema?"
        tom="acao"
        rotuloConfirmar="Sair"
        aoConfirmar={sair}
        aoFechar={() => setSaindo(false)}
      />
    </div>
  )
}

/**
 * Sininho das notificacoes.
 *
 * O selo vermelho conta os avisos que chegaram para o SETOR de quem
 * esta logado e que ainda nao foram abertos. Abrir o painel marca
 * todos como lidos — que e o gesto que a pessoa espera.
 *
 * "Para o setor" e literal: quem e da Excelencia nao recebe a cobranca
 * de um check pendente do Comercial. Nao ha nada que essa pessoa possa
 * fazer a respeito, e um sino cheio de aviso de outro setor e um sino
 * que ninguem mais abre. Quem quiser a visao geral tem a coluna de
 * pendencias na tela de Obras. Quem decide isso e `minhasNotificacoes`,
 * no contexto.
 *
 * No alto do painel vem as SOLICITACOES: as inclusoes como membro
 * parcial de uma obra que esperam a resposta da pessoa (atualizacao
 * 30), com Aceitar e Recusar ali mesmo. Elas contam no selo e so saem
 * dali respondidas — abrir o sino nao as dispensa.
 */
function Notificacoes() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const {
    minhasNotificacoes,
    naoLidas,
    marcarNotificacoesLidas,
    minhasSolicitacoes,
    clientePorId,
    cargoPorChave,
    rotuloEtapa,
  } = useDados()

  /* as notificacoes do site (atualizacao 60): pedidos de insumo,
     pontos de encontro — as que pedem atencao ate se resolver. O
     selo conta as pendentes; abrir o painel nao as dispensa. */
  const [novidades, setNovidades] = useState({ total: 0, notificacoes: [] })
  useEffect(() => {
    let vivo = true
    /* aba escondida (outra aba na frente, celular bloqueado) nao le:
       ninguem esta vendo o selo, e cada aba esquecida aberta lia o banco
       a cada minuto o dia inteiro. Ao voltar a aparecer, le na hora */
    const ler = () => {
      if (document.visibilityState !== 'visible') return
      notifApi
        .carregarNotificacoes()
        .then((r) => {
          if (!vivo) return
          setNovidades(r)
          /* o menu le daqui o numero de cada aba (os treinamentos) */
          publicarNovidades(r)
        })
        .catch(() => {})
    }
    ler()
    definirRecarga(ler)
    const intervalo = setInterval(ler, 60000)
    document.addEventListener('visibilitychange', ler)
    return () => {
      vivo = false
      definirRecarga(null)
      clearInterval(intervalo)
      document.removeEventListener('visibilitychange', ler)
    }
  }, [pathname])

  const [aberto, setAberto] = useState(false)
  const caixa = useRef(null)

  useEffect(() => {
    if (!aberto) return undefined

    const fora = (evento) => {
      if (!caixa.current?.contains(evento.target)) setAberto(false)
    }
    const tecla = (evento) => {
      if (evento.key === 'Escape') setAberto(false)
    }

    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', tecla)
    }
  }, [aberto])

  const abrir = () => {
    const proximo = !aberto
    setAberto(proximo)
    if (proximo && naoLidas > 0) marcarNotificacoesLidas()
    /* o informe nao tem o que resolver: visto no painel, sai do selo (e da
       lista na proxima leitura) */
    const informes = avisos.filter((a) => a.detalhes?.informe).length
    if (proximo && informes > 0) {
      notifApi.verInformes().catch(() => {})
      setNovidades((atual) => ({ ...atual, total: Math.max(0, atual.total - informes) }))
    }
  }

  const lista = minhasNotificacoes.slice(0, 20)
  const pedidos = minhasSolicitacoes ?? []
  const avisos = novidades.notificacoes ?? []
  /* o selo conta o que nao foi lido, o que espera resposta e o que
     pede atencao ate se resolver */
  const selo = naoLidas + pedidos.length + novidades.total

  return (
    <div className="sininho" ref={caixa}>
      <button
        type="button"
        className={`topbar__sino ${aberto ? 'is-aberto' : ''}`.trim()}
        onClick={abrir}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-label={
          selo > 0
            ? `Notificações — ${[
                naoLidas > 0 && `${naoLidas} não lidas`,
                pedidos.length > 0 && `${pedidos.length} ${pedidos.length === 1 ? 'solicitação' : 'solicitações'}`,
                novidades.total > 0 && `${novidades.total} ${novidades.total === 1 ? 'aviso' : 'avisos'}`,
              ]
                .filter(Boolean)
                .join(', ')}`
            : 'Notificações'
        }
        title="Notificações"
      >
        <Icone.sino />
        {selo > 0 && (
          <span className="sininho__selo" aria-hidden="true">
            {selo > 99 ? '99+' : selo}
          </span>
        )}
      </button>

      {aberto && (
        <div className="sininho__painel" role="menu">
          <header className="sininho__topo">
            <h2>Notificações</h2>
            <span>{minhasNotificacoes.length + pedidos.length + avisos.length}</span>
          </header>

          {/* as inclusoes em obra que esperam resposta: no alto */}
          {pedidos.length > 0 && (
            <ul className="sininho__lista sininho__pedidos" aria-label="Solicitações">
              {pedidos.map((pedido) => {
                const cliente = clientePorId(pedido.clienteId)
                const obra = [cliente?.nome, pedido.proposta].filter(Boolean).join(' - ') || 'Obra'
                return (
                  <li key={`${pedido.obraId}-${pedido.usuarioId}`} className="sininho__pedido">
                    <span className="sininho__marca" data-tipo={pedido.obraTipo} aria-hidden="true" />
                    <div className="sininho__corpo">
                      <button
                        type="button"
                        className="sininho__obra"
                        onClick={() => {
                          setAberto(false)
                          navigate(`/app/obras/${pedido.obraId}`)
                        }}
                      >
                        Solicitação · {obra}
                      </button>
                      <PedidoInclusao pedido={pedido} obra={obra} />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          {/* os avisos do site: o que pede algo (insumo esperando decisao,
              ponto de encontro) fica ate a situacao se resolver; o informe
              (obra criada, carro devolvido) sai depois de visto */}
          {avisos.length > 0 && (
            <ul className="sininho__lista sininho__avisos" aria-label="Avisos">
              {avisos.map((aviso) => (
                <li key={aviso.id}>
                  <button
                    type="button"
                    className={`sininho__item ${aviso.lida ? '' : 'is-nova'}`.trim()}
                    onClick={() => {
                      setAberto(false)
                      notifApi.marcarLida(aviso.id).catch(() => {})
                      setNovidades((atual) => ({
                        ...atual,
                        notificacoes: atual.notificacoes.map((n) => (n.id === aviso.id ? { ...n, lida: true } : n)),
                      }))
                      if (aviso.url) navigate(aviso.url)
                    }}
                  >
                    <span className="sininho__corpo">
                      <strong>{aviso.titulo}</strong>
                      {aviso.corpo && <span className="sininho__texto">{aviso.corpo}</span>}
                      <span className="sininho__meta">
                        <em>{dataHora(aviso.criadaEm)}</em>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {lista.length === 0 ? (
            pedidos.length === 0 && avisos.length === 0 && (
              <p className="sininho__vazio">Nenhuma notificação pendente.</p>
            )
          ) : (
            <ul className="sininho__lista">
              {lista.map((aviso) => {
                const cliente = clientePorId(aviso.clienteId)
                const setores = aviso.setores
                  .map((s) => cargoPorChave(s)?.nome ?? s)
                  .join(', ')
                return (
                  <li key={aviso.id}>
                    <button
                      type="button"
                      className={`sininho__item ${aviso.lido ? '' : 'is-nova'}`.trim()}
                      onClick={() => {
                        setAberto(false)
                        navigate(`/app/obras/${aviso.obraId}`)
                      }}
                    >
                      <span className="sininho__marca" data-tipo={aviso.obraTipo} aria-hidden="true" />
                      <span className="sininho__corpo">
                        <strong>{cliente?.nome ?? 'Obra'}</strong>
                        <span className="sininho__texto">
                          {aviso.mensagem || `Pendência na ${rotuloEtapa(aviso.etapa)}.`}
                        </span>
                        <span className="sininho__meta">
                          {setores && <em>para {setores}</em>}
                          {aviso.enviadoPorNome && <em>por {aviso.enviadoPorNome}</em>}
                          <em>{dataHora(aviso.enviadoEm)}</em>
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

/** Uma tela no painel da area. */
function ItemDoSubmenu({ item, aoFechar, aoSolicitar }) {
  const Glifo = glifoDo(item)
  const miolo = (
    <>
      <span className="submenu__glifo">
        <Glifo />
        <SeloDaAba item={item} />
      </span>
      {item.rotulo}
    </>
  )
  if (item.acao === ACAO_SOLICITAR) {
    return (
      <button
        type="button"
        className="submenu__item"
        role="menuitem"
        onClick={() => {
          aoFechar()
          aoSolicitar()
        }}
      >
        {miolo}
      </button>
    )
  }
  if (item.href) {
    return (
      <a href={item.href} className="submenu__item" role="menuitem">
        {miolo}
      </a>
    )
  }
  return (
    <NavLink
      to={item.rota}
      end={item.exato}
      className={({ isActive }) => `submenu__item ${isActive ? 'is-atual' : ''}`.trim()}
      role="menuitem"
      onClick={aoFechar}
    >
      {miolo}
    </NavLink>
  )
}

/**
 * O PAINEL de uma area no menu de sempre: o cartao que abre ao lado da
 * barra, na altura do item clicado, com as telas da area — so as que a
 * permissao da pessoa abre (`area` ja chega filtrada, de areasVisiveis).
 * Fecha no clique fora, no Esc, na setinha e ao trocar de tela. As abas do
 * Almoxarife sao links de pagina inteira; o Solicitar abre o pop-up.
 *
 * A area com grupos (a Excelencia) mostra um aberto por vez, a comecar pelo
 * da tela atual (`grupoAtual`).
 */
function SubmenuArea({ area, ancora, grupoAtual, aoFechar, aoSolicitar }) {
  const caixa = useRef(null)
  const [grupoAberto, setGrupoAberto] = useState(grupoAtual)

  useEffect(() => {
    const fora = (e) => {
      if (caixa.current?.contains(e.target) || e.target.closest?.('[data-submenu]')) return
      aoFechar()
    }
    const tecla = (e) => e.key === 'Escape' && aoFechar()
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', tecla)
    /* a janela mudou: a altura do item de onde ele saiu tambem */
    window.addEventListener('resize', aoFechar)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', tecla)
      window.removeEventListener('resize', aoFechar)
    }
  }, [aoFechar])

  const linhas = comGrupos(area.itens)
  const Titulo = Icone[area.id] ?? Icone.painel

  /* na altura do item; perto do pe da tela, sobe ate caber. Com grupos, ja
     conta o maior deles aberto: o painel nao anda debaixo do mouse */
  const maiorGrupo = Math.max(0, ...linhas.map((l) => l.itens?.length ?? 0))
  const alto = 64 + (linhas.length + maiorGrupo) * 38
  const top = Math.max(12, Math.min(ancora.top - 6, window.innerHeight - alto - 12))

  return (
    <div
      className={`submenu ${maiorGrupo > 0 ? 'submenu--grupos' : ''}`.trim()}
      role="menu"
      ref={caixa}
      style={{ top, left: ancora.right + 12 }}
    >
      <header className="submenu__topo">
        <span className="submenu__icone" aria-hidden="true">
          <Titulo />
        </span>
        {area.inicio ? (
          <Link to={area.inicio} className="submenu__titulo" onClick={aoFechar}>
            {area.rotulo}
          </Link>
        ) : (
          <span className="submenu__titulo">{area.rotulo}</span>
        )}
        <button type="button" className="submenu__fechar" onClick={aoFechar} aria-label="Fechar o painel da área">
          <Icone.chevron />
        </button>
      </header>
      {linhas.length === 0 ? (
        <p className="submenu__vazio">Nenhuma tela liberada para você aqui.</p>
      ) : (
        <ul className="submenu__lista">
          {linhas.map(({ id, item, grupo, itens }) => {
            if (item) {
              return (
                <li key={id}>
                  <ItemDoSubmenu item={item} aoFechar={aoFechar} aoSolicitar={aoSolicitar} />
                </li>
              )
            }
            const aberto = grupoAberto === id
            const Glifo = Icone[grupo.icone] ?? Icone.painel
            return (
              <li key={id}>
                <button
                  type="button"
                  className={`submenu__item submenu__grupo ${aberto ? 'is-aberto' : ''}`.trim()}
                  role="menuitem"
                  aria-expanded={aberto}
                  onClick={() => setGrupoAberto(aberto ? null : id)}
                >
                  <span className="submenu__glifo">
                    <Glifo />
                    {!aberto && <PontoDaArea area={{ itens }} />}
                  </span>
                  <span className="submenu__nome">{grupo.rotulo}</span>
                  <span className="submenu__chevron" aria-hidden="true">
                    <Icone.chevron />
                  </span>
                </button>
                {aberto && (
                  <ul className="submenu__dentro">
                    {itens.map((tela) => (
                      <li key={tela.id}>
                        <ItemDoSubmenu item={tela} aoFechar={aoFechar} aoSolicitar={aoSolicitar} />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/**
 * O MENU COMPLETO, o do hamburguer: o sistema inteiro, dividido pelas
 * areas — Atmosfera (as telas soltas do alto) e as AREAS da barra —, cada
 * uma so com o que a permissao da pessoa abre. Area sem nenhum item nao
 * aparece.
 *
 * No computador o hamburguer fica no alto da barra e o menu abre pela
 * esquerda, por cima dela; no celular ele e o Menu da barra de baixo e
 * abre pela direita, com a foto, o nome e a avaliacao de quem esta
 * logado no alto. "Voltar" (ou o veu, ou o Esc) fecha; trocar de tela
 * tambem.
 *
 * As abas do Almoxarife sao links de pagina inteira: a tela dele mora
 * fora do React (/core/app/control).
 *
 * Fica MONTADO mesmo fechado (escondido por visibility): desmontando, o
 * fechar seria instantaneo, sem o painel deslizar de volta.
 */
function MenuCompleto({ aberto, grupoAtual, aoFechar, aoSolicitar }) {
  /* os grupos de telas abertos (a Excelencia): comeca com o da tela atual */
  const [gruposAbertos, setGruposAbertos] = useState(() => (grupoAtual ? [grupoAtual] : []))
  const { user } = useAuth()
  const { mediaDoUsuario, pode } = useDados()
  const { media, obrasAvaliadas } = mediaDoUsuario(user?.id)
  const painel = useRef(null)

  useEffect(() => {
    if (!aberto) return undefined
    painel.current?.focus()
    const tecla = (e) => e.key === 'Escape' && aoFechar()
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [aberto, aoFechar])

  /* as telas soltas do alto e, depois, uma secao por area (as mesmas da
     barra, so com o que a permissao abre) */
  const comTarefa = useComTarefa()
  const secoes = useMemo(() => {
    const soltos = MENU.filter((item) => itemVisivel(item, pode, user?.painelTv))
    return [
      { id: 'atmosfera', titulo: 'Atmosfera', itens: soltos },
      ...areasVisiveis(pode, user?.painelTv, comTarefa).map((area) => ({ id: area.id, titulo: area.rotulo, itens: area.itens })),
    ].filter((s) => s.itens.length > 0)
  }, [pode, user?.painelTv, comTarefa])

  const fora = aberto ? undefined : -1
  const classe = ({ isActive }) => `menutudo__item ${isActive ? 'is-atual' : ''}`.trim()

  const linhaDaTela = (item) => {
    const miolo = (
      <>
        <span className="menutudo__rotulo">{item.rotulo}</span>
        <SeloDaAba item={item} emLinha />
        <SetaDaLinha />
      </>
    )
    return (
      <li key={item.id}>
        {item.acao === ACAO_SOLICITAR ? (
          <button type="button" className="menutudo__item" onClick={aoSolicitar} tabIndex={fora}>
            {miolo}
          </button>
        ) : item.href ? (
          <a href={item.href} className="menutudo__item" tabIndex={fora}>
            {miolo}
          </a>
        ) : (
          <NavLink to={item.rota} end={item.exato} className={classe} onClick={aoFechar} tabIndex={fora}>
            {miolo}
          </NavLink>
        )}
      </li>
    )
  }

  return (
    <div className={`menutudo ${aberto ? 'is-aberto' : ''}`.trim()} aria-hidden={!aberto}>
      <button type="button" className="menutudo__veu" tabIndex={-1} aria-label="Fechar o menu" onClick={aoFechar} />
      <aside className="menutudo__painel" id="menu-completo" aria-label="Menu completo" tabIndex={-1} ref={painel}>
        <button type="button" className="menutudo__voltar" onClick={aoFechar} tabIndex={fora}>
          <svg viewBox="0 0 24 24" width="18" height="18" {...traco} strokeWidth="2" aria-hidden="true">
            <path d="M19 12H5M11 18l-6-6 6-6" />
          </svg>
          Voltar
        </button>

        {/* so no celular: quem esta logado (no computador a foto mora no canto) */}
        <header className="menutudo__perfil">
          <Avatar nome={user?.name} foto={user?.foto} tamanho={46} />
          <div className="menutudo__quem">
            <strong>{user?.name ?? 'Usuário'}</strong>
            {media === null ? (
              <span className="menutudo__nota">Sem avaliação ainda</span>
            ) : (
              <span className="menutudo__nota">
                <Estrelas nota={media} tamanho={13} />
                <b>{media.toFixed(1)}</b>
                <em>
                  {obrasAvaliadas} obra{obrasAvaliadas === 1 ? '' : 's'}
                </em>
              </span>
            )}
          </div>
        </header>

        {/* No celular, cara de menu de app de banco: o titulo da secao com um
            icone pequeno, as telas em linhas finas num cartao so, separadas
            por um fio, e a setinha na ponta. O icone e a setinha so aparecem
            no celular (AppShell.css); no computador o menu fica como era. */}
        <nav className="menutudo__secoes" aria-label="Todas as telas">
          {secoes.map((secao) => {
            const Glifo = Icone[secao.id] ?? Icone.painel
            return (
              <section key={secao.id} className="menutudo__secao" aria-labelledby={`menutudo-${secao.id}`}>
                <h2 id={`menutudo-${secao.id}`} className="menutudo__titulo">
                  <span className="menutudo__icone" aria-hidden="true">
                    <Glifo />
                  </span>
                  {secao.titulo}
                </h2>
                <ul className="menutudo__lista">
                  {comGrupos(secao.itens).map(({ id, item, grupo, itens }) => {
                    if (item) return linhaDaTela(item)
                    const expandido = gruposAbertos.includes(id)
                    return (
                      <li key={id}>
                        <button
                          type="button"
                          className={`menutudo__item menutudo__grupo ${expandido ? 'is-aberto' : ''}`.trim()}
                          aria-expanded={expandido}
                          onClick={() =>
                            setGruposAbertos((atual) => (expandido ? atual.filter((g) => g !== id) : [...atual, id]))
                          }
                          tabIndex={fora}
                        >
                          <span className="menutudo__rotulo">{grupo.rotulo}</span>
                          {!expandido && <PontoDaArea area={{ itens }} emLinha />}
                          <SetaDaLinha />
                        </button>
                        {expandido && <ul className="menutudo__lista menutudo__dentro">{itens.map(linhaDaTela)}</ul>}
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })}
        </nav>

        <footer className="menutudo__rodape">
          <NavLink to="/app/configuracoes" className={classe} onClick={aoFechar} tabIndex={fora}>
            <Icone.config />
            <span className="menutudo__rotulo">Configurações</span>
            <SetaDaLinha />
          </NavLink>
        </footer>
      </aside>
    </div>
  )
}

/* a setinha na ponta de cada linha do menu completo (so no celular) */
function SetaDaLinha() {
  return (
    <svg className="menutudo__seta" viewBox="0 0 24 24" width="15" height="15" {...traco} strokeWidth="2" aria-hidden="true">
      <path d="m9 6 6 6-6 6" />
    </svg>
  )
}

/* ---------------- onde o botao mora ----------------

   O canto inferior direito e o padrao, e continua sendo: quem nunca
   arrastar nunca vai saber que da. Mas o botao flutua POR CIMA da tela,
   e numa tabela larga ele acaba pousando justo sobre a ultima coluna —
   dai a vontade de empurrar o botao para o lado, e nao de mudar a
   tabela de lugar.

   A posicao e guardada como o canto superior esquerdo do botao, em
   pixels. Guardar "encostado a direita" seria mais elegante, mas o
   botao pode parar no meio da tela: nao ha borda a que se referir. */
const CANTO = 'customers.bolhachat-posicao'
const BORDA = 12
/* o menu tem ate ~270px de altura (seis opcoes, em Obras) e ~230px de
   largura, contra 54px de botao: ele sobra uns 180px para o lado de fora */
const MENU_ALTO = 290
const MENU_SOBRA = 190

function lerCanto() {
  try {
    const cru = JSON.parse(localStorage.getItem(CANTO) ?? 'null')
    if (!cru || typeof cru.x !== 'number' || typeof cru.y !== 'number') return null
    return cru
  } catch {
    return null
  }
}

/* a janela encolhe e o botao guardado ficaria do lado de fora, sem
   volta: todo ponto e trazido para dentro antes de virar estilo */
function dentroDaTela({ x, y }, larg, alt) {
  return {
    x: Math.min(Math.max(BORDA, x), Math.max(BORDA, window.innerWidth - larg - BORDA)),
    y: Math.min(Math.max(BORDA, y), Math.max(BORDA, window.innerHeight - alt - BORDA)),
  }
}

/**
 * O botao redondo do canto inferior direito.
 *
 * E SEMPRE o "+" com menu, em todas as abas: o chat da equipe e uma das
 * opcoes, e as outras dependem da tela e de quem esta nela — o "Nova
 * alguma coisa" da tela aberta (acoesDoMais.js), no alto, e o "Enviar
 * aviso" para quem tem `publicar_avisos`. Antes, sem opcao extra, ele era o atalho direto do
 * chat (o balao), e o mesmo botao mudava de cara de uma aba para outra.
 *
 * O Chat LWN (o bot) saiu do menu: o componente e a rota /api/bot
 * continuam no codigo, so nao ha mais por onde abri-lo.
 *
 * Dentro de uma obra ele nao aparece: la o chat que vale e o da obra, e
 * dois botoes de chat na mesma tela so confundiriam.
 */
function BotaoChat({ acoes = [], aoAbrirChat, naoLidas = 0 }) {
  const daTela = useAcoesDaTela()
  const [aberto, setAberto] = useState(false)
  const caixa = useRef(null)
  const [canto, setCanto] = useState(lerCanto)
  /* o arrasto em curso; enquanto vale, o clique nao conta */
  const arrasto = useRef(null)
  /* quando o ultimo arrasto terminou. O clique que o navegador dispara
     no fim de um arrasto chega logo depois do pointerup: e por essa
     distancia no relogio que ele e reconhecido e descartado. */
  const fimDoArrasto = useRef(0)



  useEffect(() => {
    if (!aberto) return undefined
    const fora = (e) => {
      if (!caixa.current?.contains(e.target)) setAberto(false)
    }
    const tecla = (e) => e.key === 'Escape' && setAberto(false)
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', tecla)
    }
  }, [aberto])

  /* a janela mudou de tamanho: o botao volta para dentro dela */
  useEffect(() => {
    if (!canto) return undefined
    const caber = () => {
      const alvo = caixa.current
      if (!alvo) return
      const r = alvo.getBoundingClientRect()
      setCanto((atual) => (atual ? dentroDaTela(atual, r.width, r.height) : atual))
    }
    window.addEventListener('resize', caber)
    return () => window.removeEventListener('resize', caber)
  }, [canto])

  /**
   * Arrastar o botao.
   *
   * O mesmo gesto que abre o chat e o que muda o botao de lugar, entao
   * um dos dois tem de ceder: ate 4px de caminho ainda e um clique
   * (ninguem acerta o pixel), e do quinto em diante vira arrasto e o
   * clique nao acontece mais. E a mesma regra que a ilha do topo usa
   * para nao confundir toque com rolagem.
   */
  const pegar = (evento) => {
    const alvo = caixa.current
    if (!alvo || evento.button !== 0) return
    const r = alvo.getBoundingClientRect()
    arrasto.current = {
      dx: evento.clientX - r.left,
      dy: evento.clientY - r.top,
      larg: r.width,
      alt: r.height,
      andou: false,
      onde: null,
    }

    const mover = (e) => {
      const a = arrasto.current
      if (!a) return
      if (
        !a.andou &&
        Math.abs(e.clientX - (r.left + a.dx)) < 4 &&
        Math.abs(e.clientY - (r.top + a.dy)) < 4
      ) {
        return
      }
      a.andou = true
      /* o menu aberto atrapalha a mira: ele fecha no primeiro milimetro */
      setAberto(false)
      a.onde = dentroDaTela({ x: e.clientX - a.dx, y: e.clientY - a.dy }, a.larg, a.alt)
      setCanto(a.onde)
    }

    const soltar = () => {
      window.removeEventListener('pointermove', mover)
      window.removeEventListener('pointerup', soltar)
      const a = arrasto.current
      if (a?.andou && a.onde) {
        fimDoArrasto.current = Date.now()
        try {
          localStorage.setItem(CANTO, JSON.stringify(a.onde))
        } catch {
          /* sem storage o lugar novo vale ate recarregar */
        }
      }
      arrasto.current = null
    }

    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar)
  }

  /* dois cliques na bolha devolvem o canto de fabrica */
  const devolver = () => {
    setCanto(null)
    try {
      localStorage.removeItem(CANTO)
    } catch {
      /* sem storage nao ha o que limpar */
    }
  }

  /* De onde o menu sai. Ele nasce ACIMA do botao e alinhado pela
     direita, que e o certo no canto de origem. Arrastado para perto do
     topo ou da borda esquerda, essa mesma abertura cairia fora da tela
     — as medidas abaixo sao a altura e a sobra lateral do menu, e nao a
     metade da tela: o que decide e se o menu CABE, nao em que lado do
     monitor o botao esta. */
  const lados = canto
    ? `${canto.y < MENU_ALTO ? 'is-parabaixo' : ''} ${
        canto.x < MENU_SOBRA ? 'is-esquerda' : ''
      }`.trim()
    : ''

  const itens = [
    ...daTela,
    ...acoes,
    {
      id: 'chat',
      rotulo: naoLidas > 0 ? `Chat da equipe (${naoLidas > 99 ? '99+' : naoLidas})` : 'Chat da equipe',
      Glifo: Icone.chatPequeno,
      aoClicar: aoAbrirChat,
    },
  ]

  return (
    <div
      className={`bolhachat ${lados}`.trim()}
      ref={caixa}
      style={canto ? { left: canto.x, top: canto.y, right: 'auto', bottom: 'auto' } : undefined}
    >
      {aberto && (
        <div className="bolhachat__menu" role="menu">
          {itens.map(({ id, rotulo, Glifo = Icone.acrescentar, aoClicar }) => (
            <button
              key={id}
              type="button"
              role="menuitem"
              className="bolhachat__item"
              onClick={() => {
                setAberto(false)
                aoClicar()
              }}
            >
              <Glifo />
              {rotulo}
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        className={`bolhachat__botao ${aberto ? 'is-aberto' : ''}`.trim()}
        onPointerDown={pegar}
        onDoubleClick={devolver}
        onClick={() => {
          /* o botao andou junto com o ponteiro, entao o clique do fim do
             arrasto cai nele mesmo — e abriria o menu a cada vez que
             alguem so quis mudar o botao de lugar */
          if (Date.now() - fimDoArrasto.current < 300) return
          setAberto((v) => !v)
        }}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-label={`Abrir o menu: ${itens.map((i) => i.rotulo.replace(/ \(\d+\+?\)$/, '').toLowerCase()).join(', ')}${
          naoLidas > 0 ? ` — ${naoLidas} ${naoLidas === 1 ? 'mensagem não lida' : 'mensagens não lidas'}` : ''
        }`}
        title="Adicionar — arraste para mudar de lugar, dois cliques voltam ao canto"
      >
        <Icone.mais />
        {/* as mensagens do chat da equipe que a pessoa ainda nao leu */}
        {naoLidas > 0 && (
          <span className="bolhachat__selo" aria-hidden="true">
            {naoLidas > 99 ? '99+' : naoLidas}
          </span>
        )}
      </button>
    </div>
  )
}

/**
 * `semChat` tira o botao flutuante da tela — e o que a tela da obra usa,
 * porque la o chat que vale e o da obra, e a propria tela do chat da
 * equipe. Fora delas, o botao e o "+" com menu: o chat da equipe
 * (/app/chat), o "Enviar aviso" (`publicar_avisos`), o "Marcar evento"
 * (`publicar_agenda`) e o que a tela acrescentar com o useAcoesDoMais.
 */
export default function AppShell({
  children,
  busca,
  aoBuscar,
  placeholderBusca,
  semChat = false,
}) {
  const { user } = useAuth()
  const { isDark } = useTheme()
  const { erro, limparErro, pode } = useDados()
  const navegar = useNavigate()
  /* fora da tela do chat, o botao mostra quantas mensagens faltam ler */
  const naoLidas = useNaoLidasChat(!semChat)
  /* o pop-up do "Enviar aviso", aberto pelo menu do botao + */
  const [enviandoAviso, setEnviandoAviso] = useState(false)
  /* o "Marcar evento": null fechado, {} evento novo. Fica no estado para o
     objeto ser o mesmo a cada render (uma recarga nao limpa o formulario) */
  const [eventoNovo, setEventoNovo] = useState(null)
  /* o quadro de avisos e a agenda sao de quem a PESSOA pode publicar
     (atualizacao 53), e nao do setor */
  const podeAvisar = pode('publicar_avisos')
  const podeMarcarEvento = pode('publicar_agenda')
  /* as notificacoes no celular se ligam sozinhas (o aparelho pergunta no
     primeiro clique, uma vez): nao ha cartao em Configuracoes */
  useNotificacoesAutomaticas(Boolean(user))

  /* o toque numa notificacao do celular com o app ja aberto: o service
     worker manda o endereco, e a tela troca sem recarregar o app */
  useEffect(() => {
    const sw = navigator.serviceWorker
    if (!sw) return undefined
    const abrir = (e) => {
      if (e.data?.tipo !== 'abrir' || !e.data.url) return
      const { pathname, search } = new URL(e.data.url, window.location.origin)
      /* o formulario para responder e outra pagina, fora do sistema */
      if (pathname.startsWith('/core/pesquisa/')) return window.location.assign(pathname)
      navegar((pathname.replace(/^\/core/, '') || '/app') + search)
    }
    sw.addEventListener('message', abrir)
    return () => sw.removeEventListener('message', abrir)
  }, [navegar])

  /* a tela pode assumir o campo de busca; se nao assumir, ele e do
     sistema e abre a lista de resultados por conta propria */
  const controlada = typeof busca === 'string'

  const principais = PRINCIPAIS
  const local = useLocation()

  /* cada cargo enxerga so as telas que a permissao dele abre: as soltas do
     alto e as areas com ao menos uma tela liberada */
  const abas = useMemo(
    () => MENU.filter((item) => itemVisivel(item, pode, user?.painelTv)),
    [pode, user?.painelTv],
  )
  const comTarefa = useComTarefa()
  const areas = useMemo(() => areasVisiveis(pode, user?.painelTv, comTarefa), [pode, user?.painelTv, comTarefa])
  const onde = ondeEstou(abas, areas, local.pathname)

  /* o atalho do celular (o Reembolso), para quem tem a tela */
  const atalho = useMemo(() => {
    const item = areas.find((a) => a.id === ATALHO_CELULAR.area)?.itens.find((i) => i.id === ATALHO_CELULAR.item)
    return item ? { ...item, id: ATALHO_CELULAR.id, rotulo: ATALHO_CELULAR.rotulo } : null
  }, [areas])
  const noAtalho = Boolean(atalho) && onde.area === ATALHO_CELULAR.area && onde.item === ATALHO_CELULAR.item

  /* O MENU LARGO (o "Mais"): a barra com o nome das abas e a pagina
     ajustada a ela. A escolha fica guardada no aparelho. */
  const [largo, setLargo] = useState(menuLargo)
  const alternarLargo = () =>
    setLargo((atual) => {
      const novo = !atual
      menuLargo = novo
      try {
        localStorage.setItem(CHAVE_MENU_LARGO, novo ? 'sim' : 'nao')
      } catch {
        /* sem storage, vale ate recarregar */
      }
      return novo
    })

  /* as areas abertas no menu largo (ver `areasAbertas`) */
  const [abertas, setAbertas] = useState(
    () => areasAbertas ?? [onde.area, onde.grupo && `${onde.area}:${onde.grupo}`].filter(Boolean),
  )
  const alternarArea = (id) =>
    setAbertas((atual) => {
      const nova = atual.includes(id) ? atual.filter((a) => a !== id) : [...atual, id]
      areasAbertas = nova
      try {
        localStorage.setItem(CHAVE_AREAS_ABERTAS, JSON.stringify(nova))
      } catch {
        /* sem storage, vale ate recarregar */
      }
      return nova
    })

  /* As linhas da barra, na ordem: as telas soltas, cada area e — no menu
     largo, com a area aberta — as telas dela embaixo (as de um grupo, com
     ele aberto tambem); no fim, o atalho do celular. `id` e o que a marca procura (data-id). */
  const linhas = useMemo(() => {
    const lista = abas.map((item) => ({ tipo: 'tela', id: item.id, item }))
    areas.forEach((area) => {
      lista.push({ tipo: 'area', id: area.id, area })
      if (largo && abertas.includes(area.id)) {
        const sub = (item) => lista.push({ tipo: 'sub', id: `${area.id}:${item.id}`, area, item })
        comGrupos(area.itens).forEach(({ id, item, grupo, itens }) => {
          if (item) {
            sub(item)
            return
          }
          const chave = `${area.id}:${id}`
          lista.push({ tipo: 'grupo', id: chave, grupo, itens })
          if (abertas.includes(chave)) itens.forEach(sub)
        })
      }
    })
    if (atalho) lista.push({ tipo: 'atalho', id: atalho.id, item: atalho })
    return lista
  }, [abas, areas, largo, abertas, atalho])

  /* o painel aberto de uma area, no menu de sempre: { area, ancora } */
  const [submenu, setSubmenu] = useState(null)
  const fecharSubmenu = useCallback(() => setSubmenu(null), [])
  const areaDoPainel = submenu && !largo ? areas.find((a) => a.id === submenu.area) : null

  /* A ilha do aviso de senha. So no modo APLICATIVO — ver o comentario
     la embaixo, onde ela e desenhada. O shell precisa saber disso aqui
     em cima porque e ele quem reserva o espaco dela no alto da tela. */
  const avisoDeSenha = Boolean(user?.senhaTemporaria) && ehAplicativo()

  /* ------------------------------------------------------------
     Onde a marca do item atual tem que estar

     A posicao e medida do proprio botao, nao calculada de indice
     vezes altura: no celular a barra deita e os itens rolam por
     dentro dela, entao a conta daria errado. Ler o offset resolve
     os dois sentidos com o mesmo codigo.

     `pronta` so vira true depois da PRIMEIRA medida. Sem isso a
     marca entrava deslizando do canto 0,0 a cada carga de tela.
     ------------------------------------------------------------ */
  const barra = useRef(null)
  const lista = useRef(null)
  const [marca, setMarca] = useState(ultimaMarca)
  /* o menu completo do hamburguer (MenuCompleto): o alto da barra no
     computador, o Menu da barra de baixo no celular */
  const [gaveta, setGaveta] = useState(false)
  const fecharGaveta = useCallback(() => setGaveta(false), [])
  /* o pop-up do "Solicitar" do menu */
  const [solicitando, setSolicitando] = useState(false)

  /* O item da tela aberta, e o item que esta ACESO. Sao dois porque a
     tela nova nasce com o aceso da anterior (ver `ultimoMostrado`) e so
     depois de desenhada passa ao dela — e essa troca, com a barra ja na
     tela, que as transicoes do CSS conseguem animar. */
  /* O aceso e a tela solta, ou a AREA da tela — no menu largo, com a area
     aberta, a propria tela embaixo dela (ou o grupo dela, se fechado). */
  const ativo = onde.area
    ? [`${onde.area}:${onde.item}`, `${onde.area}:${onde.grupo}`].find((id) => linhas.some((l) => l.id === id)) ?? onde.area
    : onde.item
  const [mostrado, setMostrado] = useState(() =>
    ultimoMostrado && linhas.some((l) => l.id === ultimoMostrado) ? ultimoMostrado : ativo,
  )

  useEffect(() => {
    ultimoMostrado = mostrado
  }, [mostrado])

  /* As transicoes de lugar so ligam depois da primeira pintura. Na
     primeira carga do sistema o indicador nao tem de onde vir: sem
     esta trava ele entraria deslizando do canto esquerdo da barra. */
  const [viaja, setViaja] = useState(false)
  useEffect(() => {
    const quadro = requestAnimationFrame(() => setViaja(true))
    return () => cancelAnimationFrame(quadro)
  }, [])

  /* Duas molduras, e nao uma: a primeira ainda cai antes da pintura
     da barra nova, e trocar ali seria trocar sem ter desenhado o
     ponto de partida — o indicador nasceria no destino. */
  useEffect(() => {
    if (mostrado === ativo) return undefined
    let segunda = 0
    const primeira = requestAnimationFrame(() => {
      segunda = requestAnimationFrame(() => setMostrado(ativo))
    })
    return () => {
      cancelAnimationFrame(primeira)
      cancelAnimationFrame(segunda)
    }
  }, [ativo, mostrado])

  /* trocou de tela, fecha: deixar aberta esconderia a tela que a
     pessoa acabou de escolher */
  useEffect(() => {
    setGaveta(false)
    setSubmenu(null)
  }, [local.pathname])

  /* o menu alargou: as telas da area passam a aparecer embaixo dela, e o
     painel ao lado fica sem lugar */
  useEffect(() => {
    if (largo) setSubmenu(null)
  }, [largo])

  /* a lista do computador volta rolada onde a anterior estava */
  useLayoutEffect(() => {
    const caixa = lista.current
    if (!caixa) return undefined
    caixa.scrollTop = ultimaRolagem
    const guardar = () => {
      ultimaRolagem = caixa.scrollTop
    }
    caixa.addEventListener('scroll', guardar, { passive: true })
    return () => caixa.removeEventListener('scroll', guardar)
  }, [])

  useLayoutEffect(() => {
    const nav = barra.current
    const caixa = lista.current
    if (!nav || !caixa) return undefined

    /* guarda fora do React antes de avisar o React: e essa copia que a
       proxima tela vai encontrar ao montar */
    const aplicar = (nova) => {
      ultimaMarca = nova
      setMarca((atual) =>
        Object.keys(nova).every((k) => atual[k] === nova[k]) ? atual : nova,
      )
    }

    const medir = () => {
      let btn = mostrado
        ? caixa.querySelector(`li[data-id="${mostrado}"] > .rail__btn`)
        : null
      /* no celular as areas ficam no Menu: a tela do atalho (o Reembolso)
         acende o botao do atalho, que esta na barra */
      if ((!btn || btn.offsetParent === null) && noAtalho) {
        btn = caixa.querySelector(`li[data-id="${ATALHO_CELULAR.id}"] > .rail__btn`)
      }
      const glifo = btn?.querySelector('.rail__glifo')

      /* O quanto o centro do circulo fica ABAIXO da borda de cima da
         barra. Mora no CSS (`--afunda`), junto do desenho das curvas
         que dependem dele; aqui so e lido. */
      const estilo = getComputedStyle(nav)
      const afunda = parseFloat(estilo.getPropertyValue('--afunda')) || 0

      /* `offsetParent` nulo = o botao esta escondido. Acontece no
         celular quando a tela aberta e uma das que foram para a
         gaveta: o indicador apaga no lugar onde estava, em vez de
         encolher para o canto 0,0. */
      const noGlifo = glifo && btn.offsetParent !== null ? posicaoDentro(glifo, nav) : null
      if (!noGlifo) {
        aplicar({ ...ultimaMarca, pronta: false })
        return
      }

      /* Tudo sai do CENTRO do icone, medido na caixa da barra — a
         mesma caixa em que o indicador e posicionado. Medir na lista
         (como antes) deixava o indicador deslocado o tamanho do
         recheio da barra. */
      const cx = noGlifo.x + glifo.offsetWidth / 2
      const cy = noGlifo.y + glifo.offsetHeight / 2

      /* O batente: a curva lateral do indicador pinta ~7px alem do
         circulo, e perto das pontas ela sairia pela quina arredondada
         da barra. So pesa em telas abaixo de ~340px. */
      const meia = 28
      const folga = 14
      const ix = Math.min(Math.max(cx, folga + meia), nav.clientWidth - folga - meia)

      aplicar({
        x: btn.offsetLeft,
        y: btn.offsetTop,
        l: btn.offsetWidth,
        a: btn.offsetHeight,
        ix,
        /* quanto o icone precisa subir para o centro dele cair no
           centro do indicador — que fica `afunda` px abaixo da borda
           de cima da barra, e nao em cima dela: so um pouco para fora */
        ergue: cy - afunda,
        pronta: true,
      })
    }

    medir()

    /* a barra muda de forma na virada para o celular e quando a janela
       muda de largura: a marca tem que reencontrar o botao */
    const observador = new ResizeObserver(medir)
    observador.observe(nav)
    observador.observe(caixa)
    return () => observador.disconnect()
  }, [mostrado, linhas, noAtalho])

  /* A TV da empresa (setor "Painel TV") so ve a pagina inicial: sem o
     menu do lado, a logo, a barra de cima (a saudacao e a busca), o sino,
     a foto, o botao + e os avisos de entrada — a tela inteira e dos cards
     (pages/Home/PainelTv.jsx). */
  if (user?.painelTv) {
    return (
      <div className="shell shell--tv">
        <div className="shell__coluna">
          {erro && (
            <p className="shell__erro" role="alert">
              {erro}
              <button type="button" onClick={limparErro} aria-label="Fechar aviso">
                ×
              </button>
            </p>
          )}
          <main className="shell__conteudo">{children}</main>
        </div>
      </div>
    )
  }

  return (
    <div
      className={`shell ${avisoDeSenha ? 'tem-ilha' : ''} ${gaveta ? 'tem-gaveta' : ''} ${largo ? 'tem-menu-largo' : ''}`
        .replace(/\s+/g, ' ')
        .trim()}
    >
      {/* logo e avatar vivem fora da bolha, mas alinhados ao centro dela */}
      <Link to="/app" className="marca" aria-label="Página inicial">
        <img src={isDark ? logoModoEscuro : logoModoClaro} alt="LWN" />
      </Link>

      <nav
        ref={barra}
        className={`rail vidro ${viaja ? 'is-viaja' : ''}`.trim()}
        aria-label="Navegação principal"
        /* as medidas do item atual moram na BARRA, e nao so na marca:
           o indicador do celular le as mesmas para saber onde pousar.
           `--marca-*` e o botao inteiro, medido na lista (anel do
           computador); `--ind-x` e `--ergue` sao o centro do icone,
           medido na propria barra (indicador do celular). */
        style={{
          '--marca-x': `${marca.x}px`,
          '--marca-y': `${marca.y}px`,
          '--marca-l': `${marca.l}px`,
          '--marca-a': `${marca.a}px`,
          '--ind-x': `${marca.ix}px`,
          ...(marca.ergue ? { '--ergue': `${marca.ergue}px` } : null),
        }}
      >
        {/* ---------------- o indicador (so no celular) ----------------

            Um circulo DA COR DA BARRA que desliza ate o item escolhido.
            Ele sobe metade para fora da faixa, e duas pecas nas laterais
            preenchem o vinco que sobraria entre o circulo e a linha reta
            da barra — e o que faz a silhueta subir em curva em vez de
            ter um circulo encostado num retangulo.

            A cor viva nao esta aqui: quem acende e o PROPRIO icone do
            item, que sobe para dentro deste circulo um instante depois
            de ele chegar. Essa espera e o efeito. */}
        <span
          className={`rail__indicador ${marca.pronta ? 'is-pronta' : ''}`.trim()}
          aria-hidden="true"
        />

        {/* O "Mais" do computador, no alto da barra: alarga o menu, com o
            nome de cada aba, e a pagina se ajusta (o "Menos" volta). No
            celular quem abre o menu inteiro e o Menu da barra de baixo. */}
        <button
          type="button"
          className="rail__btn rail__tudo"
          onClick={alternarLargo}
          aria-expanded={largo}
          title={largo ? 'Encolher o menu' : 'Mostrar o menu com os nomes das abas'}
        >
          <span className="rail__glifo rail__seta">
            <Icone.seta />
          </span>
          <span className="rail__rotulo">{largo ? 'Menos' : 'Mais'}</span>
        </button>

        <ul className="rail__lista" ref={lista}>
          {/* Uma peca so, que MUDA DE LUGAR — e o que faz o anel deslizar de
              um item para o outro em vez de piscar no destino. Ela e irma dos
              botoes, nao filha: se cada botao tivesse o seu, nao haveria o
              que animar entre eles. */}
          <span
            className={`rail__marca ${marca.pronta ? 'is-pronta' : ''}`.trim()}
            aria-hidden="true"
          >
            <span className="rail__marca-anel" />
          </span>

          {linhas.map((linha) => {
            /* ---- a AREA: no menu de sempre abre o painel ao lado; no
               largo, abre e fecha as telas dela embaixo ---- */
            if (linha.tipo === 'area') {
              const { area } = linha
              const Glifo = Icone[area.id] ?? Icone.painel
              const aberta = largo ? abertas.includes(area.id) : submenu?.area === area.id
              return (
                <li key={linha.id} data-id={linha.id} data-principal="nao">
                  <button
                    type="button"
                    className={`rail__btn rail__area ${aberta ? 'is-aberta' : ''} ${linha.id === mostrado ? 'is-atual' : ''}`
                      .replace(/\s+/g, ' ')
                      .trim()}
                    data-submenu
                    aria-haspopup={largo ? undefined : 'menu'}
                    aria-expanded={aberta}
                    title={area.rotulo}
                    onClick={(e) => {
                      if (largo) {
                        alternarArea(area.id)
                        return
                      }
                      const ancora = e.currentTarget.getBoundingClientRect()
                      setSubmenu((atual) => (atual?.area === area.id ? null : { area: area.id, ancora }))
                    }}
                  >
                    <span className="rail__glifo">
                      <Glifo />
                      <PontoDaArea area={area} />
                    </span>
                    <span className="rail__rotulo">{largo ? area.rotulo : area.curto}</span>
                    {largo && (
                      <span className="rail__chevron" aria-hidden="true">
                        <Icone.chevron />
                      </span>
                    )}
                  </button>
                </li>
              )
            }

            /* ---- o grupo de telas de uma area aberta, no menu largo ---- */
            if (linha.tipo === 'grupo') {
              const { grupo, itens } = linha
              const Glifo = Icone[grupo.icone] ?? Icone.painel
              const aberto = abertas.includes(linha.id)
              return (
                <li key={linha.id} data-id={linha.id} data-principal="nao">
                  <button
                    type="button"
                    className={`rail__btn rail__sub rail__area ${aberto ? 'is-aberta' : ''} ${linha.id === mostrado ? 'is-atual' : ''}`
                      .replace(/\s+/g, ' ')
                      .trim()}
                    aria-expanded={aberto}
                    title={grupo.rotulo}
                    onClick={() => alternarArea(linha.id)}
                  >
                    <span className="rail__glifo">
                      <Glifo />
                      {!aberto && <PontoDaArea area={{ itens }} />}
                    </span>
                    <span className="rail__rotulo">{grupo.rotulo}</span>
                    <span className="rail__chevron" aria-hidden="true">
                      <Icone.chevron />
                    </span>
                  </button>
                </li>
              )
            }

            const { item } = linha
            const Glifo = glifoDo(item)
            const miolo = (
              <>
                <span className="rail__glifo">
                  <Glifo />
                  <SeloDaAba item={item} />
                </span>
                <span className="rail__rotulo">{item.rotulo}</span>
              </>
            )

            /* ---- a tela de uma area aberta, no menu largo ---- */
            if (linha.tipo === 'sub') {
              const classe = `rail__btn rail__sub ${item.grupo ? 'rail__sub--dentro' : ''} ${linha.id === mostrado ? 'is-atual' : ''}`
                .replace(/\s+/g, ' ')
                .trim()
              return (
                <li key={linha.id} data-id={linha.id} data-principal="nao">
                  {item.acao === ACAO_SOLICITAR ? (
                    /* o Solicitar abre o pop-up do pedido, sem sair da tela */
                    <button type="button" className={classe} title={item.rotulo} onClick={() => setSolicitando(true)}>
                      {miolo}
                    </button>
                  ) : item.href ? (
                    <a href={item.href} className={classe} title={item.rotulo}>
                      {miolo}
                    </a>
                  ) : (
                    <NavLink to={item.rota} end={item.exato} className={classe} title={item.rotulo}>
                      {miolo}
                    </NavLink>
                  )}
                </li>
              )
            }

            /* ---- o atalho do celular (o Reembolso): no computador ele
               mora no Seu espaco e este botao some ---- */
            if (linha.tipo === 'atalho') {
              return (
                <li key={linha.id} data-id={linha.id} data-principal="sim" className="rail__somobile">
                  <NavLink
                    to={item.rota}
                    end={item.exato}
                    className={`rail__btn ${noAtalho && mostrado === ativo ? 'is-atual' : ''}`.trim()}
                    title={item.rotulo}
                  >
                    {miolo}
                  </NavLink>
                </li>
              )
            }

            return (
              /* `data-principal` e o que o CSS le para esconder, no
                 celular, quem nao e uma das tres */
              <li
                key={linha.id}
                data-id={linha.id}
                data-principal={principais.includes(item.id) ? 'sim' : 'nao'}
              >
                <NavLink
                  to={item.rota}
                  end={item.exato}
                  /* aceso pelo `mostrado`, e nao pelo `isActive`: ver o
                     comentario de `ultimoMostrado`. O aria-current do
                     NavLink continua seguindo a rota de verdade. */
                  className={`rail__btn ${item.id === mostrado ? 'is-atual' : ''}`.trim()}
                  title={item.rotulo}
                >
                  {miolo}
                </NavLink>
              </li>
            )
          })}

          {/* O Menu (hamburguer). So aparece no celular, na PONTA
              DIREITA da barra, com cara de item como os outros. Abre o
              menu completo: todas as areas e Configuracoes. */}
          <li className="rail__somobile">
            <button
              type="button"
              className="rail__btn rail__menu"
              onClick={() => setGaveta((v) => !v)}
              aria-expanded={gaveta}
              aria-controls="menu-completo"
              title="Menu"
            >
              <span className="rail__glifo">
                <Icone.hamburguer />
                {/* no celular a aba fica dentro do Menu: o pontinho avisa */}
                {!gaveta && <PontoDaArea area={{ itens: areas.flatMap((a) => a.itens) }} />}
              </span>
              <span className="rail__rotulo">Menu</span>
            </button>
          </li>
        </ul>

      </nav>

      <MenuCompleto
        aberto={gaveta}
        grupoAtual={onde.grupo}
        aoFechar={fecharGaveta}
        aoSolicitar={() => {
          fecharGaveta()
          setSolicitando(true)
        }}
      />
      <ModalSolicitarOS aberto={solicitando} aoFechar={() => setSolicitando(false)} />

      {areaDoPainel && (
        <SubmenuArea
          key={areaDoPainel.id}
          grupoAtual={onde.area === areaDoPainel.id ? onde.grupo : null}
          area={areaDoPainel}
          ancora={submenu.ancora}
          aoFechar={fecharSubmenu}
          aoSolicitar={() => setSolicitando(true)}
        />
      )}

      <MenuUsuario />

      <div className="shell__coluna">
        <header className="topbar vidro">
          <p className="topbar__saudacao">
            {/* a TV da empresa fala com todo mundo de uma vez */}
            {saudacao()}, <strong>{user?.painelTv ? 'Time' : primeiroNome(user?.name)}</strong>!
          </p>

          {/* Procura em cliente, obra, pessoa, tela e ajuste de uma vez
              só. A tela que quiser o campo para si passa `busca` e
              `aoBuscar`; sem isso ele é do sistema inteiro. */}
          <Busca
            valor={controlada ? busca : undefined}
            aoMudar={controlada ? aoBuscar : undefined}
            placeholder={placeholderBusca}
          />

          {/* a escolha de tema mora so em Configuracoes > Aparencia */}
          <div className="topbar__acoes">
            <Notificacoes />
            <MenuUsuario naBarra />
          </div>
        </header>

        {/* falha de gravacao aparece aqui, em cima de qualquer tela */}
        {erro && (
          <p className="shell__erro" role="alert">
            {erro}
            <button type="button" onClick={limparErro} aria-label="Fechar aviso">
              ×
            </button>
          </p>
        )}

        <main className="shell__conteudo">{children}</main>
      </div>

      {!semChat && (
        <BotaoChat
          acoes={[
            /* o aviso para a empresa inteira, que cai no Panorama, e o evento
               da agenda: cada um de quem a PESSOA pode publicar */
            ...(podeAvisar
              ? [{ id: 'aviso', rotulo: 'Enviar aviso', Glifo: Icone.megafone, aoClicar: () => setEnviandoAviso(true) }]
              : []),
            ...(podeMarcarEvento
              ? [{ id: 'evento', rotulo: 'Marcar evento', Glifo: Icone.calendario, aoClicar: () => setEventoNovo({}) }]
              : []),
          ]}
          aoAbrirChat={() => navegar('/app/chat')}
          naoLidas={naoLidas}
        />
      )}

      {podeAvisar && <ModalAvisoGeral aberto={enviandoAviso} aoFechar={() => setEnviandoAviso(false)} />}
      {podeMarcarEvento && <ModalEvento evento={eventoNovo} aoFechar={() => setEventoNovo(null)} />}

      {/* senha padrao e cadastro incompleto: uma vez a cada entrada no site */}
      <AvisoEntrada />

      {/* as notificacoes novas: uma vez por dia, no primeiro acesso */}
      <NotificacoesPopup />

      {/* ---------------- a senha ainda e a padrao ----------------

          `senhaTemporaria` vem do banco (usuario.senha_temporaria) e so
          cai quando a pessoa troca a senha de verdade — trocar pela tela
          ou pelo "esqueci minha senha" zera a coluna. Enquanto ela for
          true a ilha esta aqui, em TODA tela de dentro do sistema,
          porque o AppShell e o que toda tela veste.

          Nao ha como dispensar o aviso: "Agora nao" recolhe a ilha para
          a pilula e ela continua no alto da tela. Senha que outra pessoa
          escolheu e senha que outra pessoa sabe.

          SO NO IPHONE. A ilha e a citacao de uma peca que so existe la:
          no iPhone ela pousa onde o aparelho ja tem uma, e a pessoa
          reconhece o gesto antes de ler o texto.

          SO NO MODO APLICATIVO. No navegador comum ela dividia o alto
          da tela com a barra de endereco e com a propria barra de
          busca do sistema, e o que se via era uma pastilha preta por
          cima do campo de procurar. Instalado na tela de inicio nao ha
          barra de endereco: o alto da tela e so do aviso, e o resto do
          sistema comeca abaixo dele (ver `.shell.tem-ilha` no CSS).

          O aviso nao se perde para quem usa pelo navegador: o bloco
          Senha, em Configuracoes, diz a mesma coisa em toda tela e em
          todo aparelho. */}
      {avisoDeSenha && (
        <IlhaAviso
          chave="customers.ilha-senha"
          Glifo={Icone.cadeado}
          titulo="Troque a sua senha"
          subtitulo="A senha que você está usando foi definida por outra pessoa e continua valendo. Este aviso fica aqui até você criar a sua."
          acoes={[
            {
              id: 'trocar',
              rotulo: 'Trocar a senha agora',
              Glifo: Icone.cadeado,
              /* leva ate o bloco Senha em Configuracoes e o acende la */
              aoClicar: () => navegar('/app/configuracoes', { state: { focar: 'senha' } }),
            },
            {
              id: 'depois',
              rotulo: 'Agora não',
              Glifo: Icone.relogio,
              /* sem acao: recolher para a pilula ja e o que este botao faz */
            },
          ]}
        />
      )}
    </div>
  )
}

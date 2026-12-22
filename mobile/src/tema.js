/* As cores e medidas do site no celular (core/src/styles/tokens.css).
   No celular a letra-base do site e 14px: `rem(0.83)` e o 0.83rem de la. */
import { createContext, useContext } from 'react'
import { separarCor } from '../../core/src/utils/cor'

export const rem = (n) => 14 * n
export const RAIO = { sm: 10, md: 16, lg: 26, pilula: 999 }

/** A mesma cor com outra opacidade (o color-mix(..., transparent) do site). */
export function fraca(cor, quanto) {
  const c = separarCor(cor)
  return c ? `rgba(${c.r}, ${c.g}, ${c.b}, ${quanto})` : cor
}

const CLARO = {
  pagina: '#fafbfd', malha: 'rgba(37, 82, 152, 0.05)', superficie: '#ffffff',
  forte: '#0d0d0d', texto: 'rgba(13, 13, 13, 0.78)', suave: 'rgba(13, 13, 13, 0.55)', apagado: 'rgba(13, 13, 13, 0.42)',
  linha: 'rgba(13, 13, 13, 0.14)', controle: 'rgba(13, 13, 13, 0.05)', controleForte: 'rgba(13, 13, 13, 0.1)',
  controleBorda: 'rgba(13, 13, 13, 0.16)', acento: '#123b7a', botao: '#1a56c4', perigo: '#b3261e',
  perigoFundo: 'rgba(179, 38, 30, 0.08)', painel: 'rgba(255, 255, 255, 0.86)', painelBorda: 'rgba(13, 13, 13, 0.07)',
  barra: '#ffffff', janela: '#ffffff', veu: 'rgba(20, 22, 28, 0.42)', colunaFundo: 'rgba(13, 13, 13, 0.035)',
  colunaBorda: 'rgba(13, 13, 13, 0.08)', ok: '#2f8f5b', atual: '#123b7a', travada: 'rgba(13, 13, 13, 0.3)',
  prioridade: { alta: '#d93a34', media: '#e08a1e', baixa: '#2f8f5b', urgente: '#2f63c4' },
  prioridadeTexto: { alta: '#ffffff', media: '#ffffff', baixa: '#ffffff', urgente: '#ffffff' },
  capa: { padrao: ['#1b4478', '#0c2246'], emergencia: ['#f0812d', '#d33a26'] },
  capaBorda: { padrao: 'rgba(255, 255, 255, 0.14)', emergencia: 'rgba(120, 34, 0, 0.2)' },
  tom: {
    ok: ['rgba(46, 160, 92, 0.15)', 'rgba(46, 160, 92, 0.42)', '#2a8a52'],
    emergencia: ['rgba(52, 120, 228, 0.14)', 'rgba(52, 120, 228, 0.42)', '#2f63c4'],
    atraso: ['rgba(236, 182, 10, 0.2)', 'rgba(204, 152, 0, 0.55)', '#9a6f00'],
    laranja: ['rgba(240, 128, 40, 0.17)', 'rgba(222, 110, 20, 0.5)', '#b45512'],
    vermelho: ['rgba(222, 52, 46, 0.14)', 'rgba(204, 40, 36, 0.5)', '#b3261e'],
  },
  prazoVencido: '#b3261e', prazoPerto: '#a26f00', respostaNao: '#5a6b88',
  os: { aguardando: '#b45309', aprovada: '#15803d', reprovada: '#b91c1c' },
}

const ESCURO = {
  pagina: '#000000', malha: 'rgba(255, 255, 255, 0.05)', superficie: '#0d0d0d',
  forte: '#ffffff', texto: 'rgba(255, 255, 255, 0.82)', suave: 'rgba(255, 255, 255, 0.55)', apagado: 'rgba(255, 255, 255, 0.42)',
  linha: 'rgba(255, 255, 255, 0.16)', controle: 'rgba(255, 255, 255, 0.07)', controleForte: 'rgba(255, 255, 255, 0.14)',
  controleBorda: 'rgba(255, 255, 255, 0.2)', acento: '#2c63bd', botao: '#2f6ee0', perigo: '#ff8a9c',
  perigoFundo: 'rgba(255, 138, 156, 0.12)', painel: 'rgba(18, 21, 31, 0.86)', painelBorda: 'rgba(255, 255, 255, 0.1)',
  barra: '#12151f', janela: '#14161c', veu: 'rgba(0, 0, 0, 0.62)', colunaFundo: 'rgba(255, 255, 255, 0.035)',
  colunaBorda: 'rgba(255, 255, 255, 0.08)', ok: '#4fc98a', atual: '#6f9df5', travada: 'rgba(255, 255, 255, 0.28)',
  prioridade: { alta: '#f0554c', media: '#f0a83c', baixa: '#4fc98a', urgente: '#8fb3ff' },
  prioridadeTexto: { alta: '#2a0906', media: '#2e1c02', baixa: '#04240f', urgente: '#0b1a3a' },
  capa: { padrao: ['#24559c', '#102c55'], emergencia: ['#f4882f', '#d8452b'] },
  capaBorda: { padrao: 'rgba(255, 255, 255, 0.16)', emergencia: 'rgba(255, 255, 255, 0.16)' },
  tom: {
    ok: ['rgba(79, 201, 138, 0.13)', 'rgba(79, 201, 138, 0.38)', '#6fdca3'],
    emergencia: ['rgba(111, 157, 245, 0.14)', 'rgba(111, 157, 245, 0.42)', '#8fb3ff'],
    atraso: ['rgba(250, 204, 21, 0.14)', 'rgba(250, 204, 21, 0.45)', '#f5d04a'],
    laranja: ['rgba(255, 150, 70, 0.15)', 'rgba(255, 150, 70, 0.45)', '#ffaa6e'],
    vermelho: ['rgba(255, 99, 99, 0.15)', 'rgba(255, 110, 110, 0.48)', '#ff8a80'],
  },
  prazoVencido: '#ff8a80', prazoPerto: '#f5c542', respostaNao: '#a3b3cf',
  os: { aguardando: '#fbbf24', aprovada: '#4ade80', reprovada: '#f87171' },
}

export const coresDo = (escuro) => {
  const c = escuro ? ESCURO : CLARO
  return { ...c, escuro, tom: { ...c.tom, vencido: c.tom.vermelho } }
}

export const Tema = createContext(coresDo(false))
export const useTema = () => useContext(Tema)

import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useSite } from '../../i18n/content';
import { useStrings } from '../../i18n/strings';
import { registrarRolagemSuave } from '../../lib/rolagemSuave';
import './ScrollRuler.css';

/**
 * A regua do canto direito da vitrine, no visual de "fita metrica":
 *
 * - uma faixa fosca na borda com tracos finos a cada 1% da pagina (os
 *   maiores, a cada 5%, levam o numero). A fita desliza junto com a
 *   rolagem e uma agulha azul marca a posicao, com a leitura em % logo
 *   abaixo (os digitos rolam como num odometro);
 * - no alto, o nome da secao atual em letras grandes, com as ultimas ja
 *   vistas empilhadas em cima, pequenas e claras;
 * - embaixo, as proximas secoes empilhadas, pequenas e claras;
 * - quando a proxima secao se aproxima, o nome dela sai da pilha de
 *   baixo letra por letra, deita na fita (girado) e sobe preso ao ponto
 *   da secao; perto do topo as letras desviram uma a uma e viram o novo
 *   nome grande, enquanto o anterior encolhe para a pilha de cima.
 *
 * Com a regua ativa a pagina rola suave (Lenis, com inercia) e a barra
 * de rolagem do navegador some: a faixa faz esse papel (clicar ou
 * arrastar nela rola a pagina). Tudo e calculado a partir da rolagem, entao
 * subir a pagina desfaz o movimento. As cores acompanham o fundo de cada
 * trecho da tela: sobre as secoes navy a regua inverte para tons claros.
 * Existe em todas as paginas da vitrine (some em telas estreitas): na home
 * as secoes sao as da lista abaixo; nas outras, os blocos marcados com
 * data-regua="Nome" (gases, smoke test, clientes, blog, documentos).
 */

/* medidas (px) */
const FAIXA = 60; // largura da faixa da borda
const GRANDE = 34; // corpo do nome da secao atual
const PEQUENO = 16; // corpo dos nomes nas pilhas
const DEITADO = 20; // corpo do nome deitado na fita
const PASSO = 20; // entrelinha das pilhas
const MAX_ANTERIORES = 3; // secoes ja vistas que ficam no alto
const MAX_PROXIMAS = 5; // proximas secoes que ficam embaixo
const JANELA_TROCA = 150; // rolagem que leva o nome da fita ao alto
const DEFASAGEM = 0.6; // atraso entre a ultima e a primeira letra
const SELETOR_FUNDOS = 'main > *, main section, footer';
const SELETOR_SECOES = 'main [data-regua]';
const TELA_LARGA = '(min-width: 1201px)';

const limitar = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const misturar = (a, b, t) => a + (b - a) * t;
const suave = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/* le uma cor computada (rgb/rgba ou color(srgb ...)); null se for
   transparente ou de outro espaco de cor */
function lerCor(valor) {
  if (!valor || valor === 'transparent') return null;
  const n = valor.match(/-?[\d.]+/g)?.map(Number) ?? [];
  if (n.length < 3) return null;
  if (valor.startsWith('color(srgb')) {
    return (n[3] ?? 1) > 0.3 ? n.slice(0, 3).map((v) => Math.round(v * 255)) : null;
  }
  if (valor.startsWith('rgb')) return (n[3] ?? 1) > 0.3 ? n.slice(0, 3) : null;
  return null;
}

/* separa uma lista CSS pelas virgulas de fora dos parenteses */
function separar(valor) {
  const partes = [];
  let nivel = 0;
  let inicio = 0;
  for (let i = 0; i < valor.length; i += 1) {
    const ch = valor[i];
    if (ch === '(') nivel += 1;
    else if (ch === ')') nivel -= 1;
    else if (ch === ',' && nivel === 0) {
      partes.push(valor.slice(inicio, i).trim());
      inicio = i + 1;
    }
  }
  partes.push(valor.slice(inicio).trim());
  return partes.filter((p) => p && p !== 'none');
}

/* um degrade de cima para baixo so com cores opacas vira uma funcao que
   da a cor em cada ponto (0 a 1) da altura; outro desenho devolve null */
function degradeVertical(fundo) {
  const camadas = separar(fundo);
  const m = camadas.length === 1 && camadas[0].match(/^linear-gradient\((.*)\)$/);
  if (!m) return null;
  const partes = separar(m[1]);
  if (/^(to bottom|180deg)$/.test(partes[0])) partes.shift();
  const paradas = [];
  for (const parte of partes) {
    const p = parte.match(/^rgba?\(([^)]*)\)\s*(?:(-?[\d.]+)%)?$/);
    if (!p) return null;
    const n = p[1].match(/-?[\d.]+/g)?.map(Number) ?? [];
    if (n.length < 3 || (n[3] ?? 1) < 0.98) return null;
    paradas.push({ cor: n.slice(0, 3), em: p[2] === undefined ? null : Number(p[2]) / 100 });
  }
  if (paradas.length < 2) return null;
  paradas[0].em ??= 0;
  paradas[paradas.length - 1].em ??= 1;
  for (let i = 1; i < paradas.length - 1; i += 1) {
    if (paradas[i].em !== null) continue;
    let j = i + 1;
    while (paradas[j].em === null) j += 1;
    paradas[i].em = misturar(paradas[i - 1].em, paradas[j].em, 1 / (j - i + 1));
  }
  return (t) => {
    if (t <= paradas[0].em) return paradas[0].cor;
    for (let i = 1; i < paradas.length; i += 1) {
      const a = paradas[i - 1];
      const b = paradas[i];
      if (t <= b.em) {
        const q = b.em > a.em ? (t - a.em) / (b.em - a.em) : 1;
        return a.cor.map((v, k) => misturar(v, b.cor[k], q));
      }
    }
    return paradas[paradas.length - 1].cor;
  };
}

/* o que cada elemento desenha atras da regua: 'cor' (lisa ou degrade
   suave, que a nevoa imita), 'vidro' (degrade forte ou brilho: so o
   desfoque, sem tinta) ou 'imagem' (foto/video: a nevoa sai dali) */
function classificar(el, ehBloco) {
  if (/^(IMG|VIDEO|CANVAS|IFRAME)$/.test(el.tagName)) return { el, tipo: 'imagem' };
  const estilo = getComputedStyle(el);
  const cor = ehBloco ? lerCor(estilo.backgroundColor) : null;
  const fundo = estilo.backgroundImage;
  if (fundo && fundo !== 'none') {
    const degrade = degradeVertical(fundo);
    if (degrade) return { el, tipo: 'cor', degrade };
    return { el, tipo: /url\(/.test(fundo) ? 'imagem' : 'vidro', cor };
  }
  return cor ? { el, tipo: 'cor', cor } : null;
}

function coletarFundos() {
  const blocos = new Set(document.querySelectorAll(SELETOR_FUNDOS));
  const itens = [];
  for (const el of document.querySelectorAll('main *, footer, footer *')) {
    const item = classificar(el, blocos.has(el));
    if (item) itens.push(item);
  }
  return itens;
}

/* onde a regua termina embaixo: no pe da tela ou, com o BAL (o mascote
   do canto, BalBot.jsx) ali, logo acima da cabeca dele, para os nomes e
   a agulha nao passarem por tras dele */
function peDaRegua(altura) {
  const topo = document.querySelector('.bal')?.getBoundingClientRect().top;
  return Number.isFinite(topo) && topo > altura / 2 ? Math.min(altura, topo + 4) : altura;
}

/* onde esta cada entrada da regua: o bloco marcado na pagina (data-regua)
   ou, na home, o elemento com aquele id */
const alvoDa = (entrada) => (entrada.el ? (entrada.el.isConnected ? entrada.el : null) : document.getElementById(entrada.id));

const corNoPonto = (f, y) => (f.b > f.a ? f.corA.map((v, k) => misturar(v, f.corB[k], (y - f.a) / (f.b - f.a))) : f.corA);

/* as faixas horizontais da tela e o fundo de cada uma: pinta o fundo da
   pagina e, por cima, cada elemento que desenha algo na coluna da regua
   (entre x0 e x1), na ordem do documento */
function mapearFundos(itens, alturaTela, x0, x1) {
  const corBase =
    lerCor(getComputedStyle(document.body).backgroundColor) ??
    lerCor(getComputedStyle(document.documentElement).backgroundColor) ?? [255, 255, 255];
  let faixas = [{ a: 0, b: alturaTela, corA: corBase, corB: corBase, tipo: 'cor' }];
  for (const item of itens) {
    if (!item.el.isConnected) continue;
    const r = item.el.getBoundingClientRect();
    if (r.right <= x0 || r.left >= x1) continue;
    if (item.tipo === 'imagem' ? r.width < 60 || r.height < 60 : r.width < 1) continue;
    const a = Math.max(0, r.top);
    const b = Math.min(alturaTela, r.bottom);
    if (b - a < 1) continue;
    let corEm = null;
    if (item.degrade) corEm = (y) => item.degrade(limitar((y - r.top) / Math.max(1, r.height)));
    else if (item.cor) corEm = () => item.cor;
    const novas = [];
    for (const f of faixas) {
      if (f.b <= a || f.a >= b) {
        novas.push(f);
        continue;
      }
      const ia = Math.max(f.a, a);
      const ib = Math.min(f.b, b);
      if (f.a < ia) novas.push({ ...f, b: ia, corB: corNoPonto(f, ia) });
      novas.push({
        a: ia,
        b: ib,
        corA: corEm ? corEm(ia) : corNoPonto(f, ia),
        corB: corEm ? corEm(ib) : corNoPonto(f, ib),
        /* um brilho translucido por cima de uma foto nao a esconde */
        tipo: item.tipo === 'vidro' && !corEm && f.tipo === 'imagem' ? 'imagem' : item.tipo,
      });
      if (f.b > ib) novas.push({ ...f, a: ib, corA: corNoPonto(f, ib) });
    }
    faixas = novas;
  }
  const juntas = [];
  for (const f of faixas) {
    const ultima = juntas[juntas.length - 1];
    const igual = (x, y) => x.every((v, k) => Math.abs(v - y[k]) < 0.5);
    if (ultima && ultima.tipo === f.tipo && igual(ultima.corA, ultima.corB) && igual(f.corA, f.corB) && igual(ultima.corA, f.corA)) {
      ultima.b = f.b;
    } else juntas.push({ ...f });
  }
  return juntas.map((f) => {
    const media = f.corA.map((v, k) => (v + f.corB[k]) / 2);
    return { ...f, escuro: (media[0] * 299 + media[1] * 587 + media[2] * 114) / 1000 < 140 };
  });
}

/* largura de cada letra (medida no proprio DOM, com a fonte, o peso, a
   largura e o espacamento das letras da regua) e a distancia do centro
   dela ate a borda direita do nome; nomes longos encolhem para caber */
function medirLetras(entradas, larguraMax) {
  const medidor = document.createElement('span');
  medidor.className = 'scroll-ruler__letra scroll-ruler__medidor';
  medidor.style.fontSize = `${GRANDE}px`;
  document.body.appendChild(medidor);
  const larguraDe = new Map();
  const medir = (ch) => {
    if (!larguraDe.has(ch)) {
      medidor.textContent = ch;
      larguraDe.set(ch, medidor.getBoundingClientRect().width);
    }
    return larguraDe.get(ch);
  };
  const resultado = entradas.map((entrada) => {
    const letras = [...entrada.texto];
    const base = letras.map(medir);
    const soma = base.reduce((s, w) => s + w, 0) || 1;
    const corpo = Math.min(GRANDE, (GRANDE * larguraMax) / soma);
    const larguras = base.map((w) => (w * corpo) / GRANDE);
    const total = (soma * corpo) / GRANDE;
    let acumulado = 0;
    const daDireita = larguras.map((w) => {
      const centro = total - acumulado - w / 2;
      acumulado += w;
      return centro;
    });
    return { texto: entrada.texto, letras, corpo, larguras, daDireita, total };
  });
  medidor.remove();
  return resultado;
}

export default function ScrollRuler() {
  const { pathname } = useLocation();
  const site = useSite();
  const t = useStrings();
  const [larga, setLarga] = useState(() => window.matchMedia?.(TELA_LARGA).matches ?? true);
  const naHome = pathname === '/';
  const ativa = larga;
  const [ativo, setAtivo] = useState(0);
  const [medidas, setMedidas] = useState(null);
  const [subdivisao, setSubdivisao] = useState(1);
  const [lenis, setLenis] = useState(null);

  const navRef = useRef(null);
  const nevoaTopoRef = useRef(null);
  const nevoaBaseRef = useRef(null);
  const foscoRef = useRef(null);
  const trilhoClaroRef = useRef(null);
  const trilhoEscuroRef = useRef(null);
  const fitaClaroRef = useRef(null);
  const fitaEscuroRef = useRef(null);
  const janelaRef = useRef(null);
  const cursorRef = useRef(null);
  const miraRef = useRef(null);
  const digitosRef = useRef(null);
  const letrasRef = useRef(null);
  const itensRef = useRef(null);
  const ativoRef = useRef(0);
  const sobreRef = useRef(-1);
  const zonasRef = useRef([]);
  const ponteiroRef = useRef(null);
  const agendarRef = useRef(() => {});

  /* a regua so existe com a tela larga */
  useEffect(() => {
    const consulta = window.matchMedia?.(TELA_LARGA);
    if (!consulta) return undefined;
    const aoMudar = () => setLarga(consulta.matches);
    aoMudar();
    consulta.addEventListener('change', aoMudar);
    return () => consulta.removeEventListener('change', aoMudar);
  }, []);

  /* com a tela larga a pagina rola suave (fica de fora quem pede menos
     movimento); a instancia segue de uma pagina para a outra */
  useEffect(() => {
    if (!ativa) return undefined;
    let instancia = null;
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      instancia = new Lenis({ lerp: 0.12, autoRaf: true, allowNestedScroll: true });
      registrarRolagemSuave(instancia);
      setLenis(instancia);
    }
    return () => {
      if (instancia) {
        registrarRolagemSuave(null);
        instancia.destroy();
        setLenis(null);
      }
    };
  }, [ativa]);

  /* nas outras paginas, as entradas sao os blocos com data-regua, lidos da
     pagina (que chega depois, por ser carregada sob demanda) e lidos de
     novo quando ela muda */
  const [daPagina, setDaPagina] = useState({ pathname: '', lista: [] });
  useEffect(() => {
    if (!ativa || naHome) return undefined;
    /* por tempo, e nao por quadro: numa aba aberta por tras os quadros
       param, e a regua precisa estar pronta quando ela aparecer */
    let espera = 0;
    const ler = () => {
      espera = 0;
      let lista = [...document.querySelectorAll(SELETOR_SECOES)].map((el, j) => ({
        id: `regua-${j}`,
        el,
        label: el.dataset.regua,
      }));
      /* pagina sem bloco marcado: o titulo dela vira a unica entrada */
      const titulo = lista.length ? null : document.querySelector('main h1');
      if (titulo) lista = [{ id: 'regua-0', el: titulo, label: titulo.textContent.trim() }];
      setDaPagina((atual) =>
        atual.pathname === pathname &&
        atual.lista.length === lista.length &&
        atual.lista.every((e, j) => e.el === lista[j].el && e.label === lista[j].label)
          ? atual
          : { pathname, lista },
      );
    };
    ler();
    const observador = new MutationObserver(() => {
      if (!espera) espera = setTimeout(ler, 60);
    });
    observador.observe(document.querySelector('main') ?? document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-regua'],
    });
    return () => {
      clearTimeout(espera);
      observador.disconnect();
    };
  }, [ativa, naHome, pathname]);

  /* as entradas, na ordem em que aparecem na pagina */
  const entries = useMemo(() => {
    if (!ativa) return [];
    if (!naHome) {
      const lista = daPagina.pathname === pathname ? daPagina.lista : [];
      return lista.map((e) => ({ ...e, texto: String(e.label ?? '').toLocaleUpperCase('pt-BR') }));
    }
    const rotulos = Object.fromEntries(site.navLinks.filter((l) => l.section).map((l) => [l.section, l.label]));
    const lista = [
      { id: 'inicio', label: rotulos.inicio },
      { id: 'sobre', label: rotulos.sobre },
      { id: 'compromisso', label: t.ruler.compromisso },
      { id: 'lideres', label: t.ruler.lideres },
      { id: 'servicos', label: rotulos.servicos },
    ];
    site.services.groups.forEach((grupo) => {
      lista.push({ id: `servico-${grupo.id}`, label: t.ruler.curtos?.[grupo.id] ?? grupo.title });
    });
    lista.push(
      { id: 'onde-encontrar', label: t.ruler.encontrar },
      { id: 'clientes', label: rotulos.clientes },
      { id: 'avaliacoes', label: t.ruler.avaliacoes },
      { id: 'selos', label: t.ruler.selos },
      { id: 'contato', label: rotulos.contato },
    );
    return lista.map((e) => ({ ...e, texto: String(e.label ?? '').toLocaleUpperCase('pt-BR') }));
  }, [ativa, naHome, pathname, daPagina, site.navLinks, site.services.groups, t.ruler]);

  /* a barra de rolagem do navegador so some com a regua na tela (enquanto
     uma pagina carrega, ela ainda nao tem secoes para mostrar) */
  const comRegua = ativa && entries.length > 0;
  useEffect(() => {
    if (!comRegua) return undefined;
    const raiz = document.documentElement;
    raiz.classList.add('regua-ativa');
    return () => raiz.classList.remove('regua-ativa');
  }, [comRegua]);

  /* mede as letras depois que a Archivo carrega (e de novo ao
     redimensionar, porque a largura maxima depende da tela) */
  useEffect(() => {
    if (!ativa || !entries.length) return undefined;
    let vivo = true;
    let espera = 0;
    const calcular = () => {
      if (!vivo) return;
      const largura = document.documentElement.clientWidth;
      setMedidas(medirLetras(entries, Math.min(440, largura * 0.31)));
    };
    const texto = entries.map((e) => e.texto).join('');
    Promise.resolve(document.fonts?.load?.(`620 ${GRANDE}px Archivo`, texto))
      .catch(() => {})
      .then(calcular);
    const aoRedimensionar = () => {
      clearTimeout(espera);
      espera = setTimeout(calcular, 150);
    };
    window.addEventListener('resize', aoRedimensionar);
    return () => {
      vivo = false;
      clearTimeout(espera);
      window.removeEventListener('resize', aoRedimensionar);
    };
  }, [ativa, entries]);

  /* o laco principal: a cada quadro com rolagem, reposiciona fita,
     agulha, letras e alvos de clique */
  useEffect(() => {
    if (!ativa || !entries.length) return undefined;
    const prontas = medidas && medidas.length === entries.length && medidas.every((m, j) => m.texto === entries[j].texto);
    const cache = new WeakMap();
    const definir = (el, prop, valor) => {
      if (!el) return;
      let c = cache.get(el);
      if (!c) {
        c = {};
        cache.set(el, c);
      }
      if (c[prop] === valor) return;
      c[prop] = valor;
      if (prop.startsWith('--')) el.style.setProperty(prop, valor);
      else el.style[prop] = valor;
    };
    const alternar = (el, nome, ligado) => {
      if (!el) return;
      let c = cache.get(el);
      if (!c) {
        c = {};
        cache.set(el, c);
      }
      if (c[`.${nome}`] === ligado) return;
      c[`.${nome}`] = ligado;
      el.classList.toggle(nome, ligado);
    };

    const layout = { y0: 110, reduzir: false, fundos: [] };
    const atualizarLayout = () => {
      const estilo = getComputedStyle(document.documentElement);
      const topoCabecalho = parseFloat(estilo.getPropertyValue('--header-top')) || 12;
      const alturaCabecalho = parseFloat(estilo.getPropertyValue('--header-h')) || 70;
      layout.y0 = topoCabecalho + alturaCabecalho + 28;
      layout.reduzir = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      layout.fundos = coletarFundos();
    };
    atualizarLayout();

    let frame = 0;
    let quadros = 0;
    const medir = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      quadros += 1;
      if (quadros % 240 === 0) layout.fundos = coletarFundos();
      const nav = navRef.current;
      if (!nav) return;
      const raiz = document.documentElement;
      const largura = raiz.clientWidth;
      const altura = window.innerHeight;
      const alturaDoc = Math.max(raiz.scrollHeight, altura + 1);
      const rolagem = window.scrollY;
      const p = limitar(rolagem / Math.max(1, alturaDoc - altura));

      /* fundos da tela: tinta da faixa fosca e das nevoas (a mesma cor do
         fundo, entao o vidro nao aparece), onde elas saem da frente de
         fotos e qual fita (tracos escuros ou claros) aparece em cada trecho */
      const larguraNevoa = nevoaTopoRef.current?.offsetWidth || 520;
      const zonas = mapearFundos(layout.fundos, altura, largura - larguraNevoa, largura);
      zonasRef.current = zonas;
      const escuroEm = (y) => {
        for (const z of zonas) if (y >= z.a && y < z.b) return z.escuro;
        return zonas[zonas.length - 1]?.escuro ?? false;
      };
      const rgba = (cor, alfa) => `rgba(${cor.map((v) => Math.round(v)).join(', ')}, ${alfa})`;
      const gradiente = (alfa, deslocamento = 0) =>
        `linear-gradient(to bottom, ${zonas
          .map((z) => {
            const tinta = z.tipo === 'cor' ? alfa : 0;
            return `${rgba(z.corA, tinta)} ${(z.a - deslocamento).toFixed(1)}px, ${rgba(z.corB, tinta)} ${(z.b - deslocamento).toFixed(1)}px`;
          })
          .join(', ')})`;
      const recorte = (deslocamento = 0) =>
        `linear-gradient(to bottom, ${zonas
          .map((z) => `${z.tipo === 'imagem' ? 'transparent' : '#000'} ${(z.a - deslocamento).toFixed(1)}px ${(z.b - deslocamento).toFixed(1)}px`)
          .join(', ')})`;
      const mascara = (escuro) =>
        `linear-gradient(to bottom, ${zonas
          .map((z) => `${z.escuro === escuro ? '#000' : 'transparent'} ${z.a.toFixed(1)}px ${z.b.toFixed(1)}px`)
          .join(', ')})`;
      definir(foscoRef.current, 'backgroundImage', gradiente(0.55));
      definir(foscoRef.current, '--r-zonas', recorte());
      definir(nevoaTopoRef.current, 'backgroundImage', gradiente(0.8));
      definir(nevoaTopoRef.current, '--r-zonas', recorte());
      const nevoaBase = nevoaBaseRef.current;
      if (nevoaBase) {
        const deslocamento = altura - nevoaBase.offsetHeight;
        definir(nevoaBase, 'backgroundImage', gradiente(0.8, deslocamento));
        definir(nevoaBase, '--r-zonas', recorte(deslocamento));
      }
      for (const [ref, escuro] of [
        [trilhoClaroRef, false],
        [trilhoEscuroRef, true],
      ]) {
        definir(ref.current, 'maskImage', mascara(escuro));
        definir(ref.current, 'webkitMaskImage', mascara(escuro));
      }

      /* fita e agulha: a agulha desce de cima a baixo com o progresso e a
         fita anda para o traco daquele % ficar sob ela */
      const pe = peDaRegua(altura);
      const topo = layout.y0 - 16;
      const fundo = pe - 12;
      const cursorY = topo + p * (fundo - topo);
      const fitaY = cursorY - p * alturaDoc;
      const sub = Math.max(1, Math.round(alturaDoc / 10000));
      if (sub !== subdivisao) setSubdivisao(sub);
      for (const fita of [fitaClaroRef.current, fitaEscuroRef.current]) {
        definir(fita, '--passo', `${(alturaDoc / (100 * sub)).toFixed(3)}px`);
        definir(fita, 'height', `${alturaDoc}px`);
        definir(fita, 'transform', `translate3d(0, ${fitaY.toFixed(1)}px, 0)`);
      }
      definir(cursorRef.current, 'transform', `translate3d(0, ${cursorY.toFixed(1)}px, 0)`);
      /* no topo da pagina a agulha fica escondida */
      definir(cursorRef.current, 'opacity', rolagem > 0.5 ? '1' : '0');
      alternar(cursorRef.current, 'is-escuro', escuroEm(cursorY));
      /* no pe da tela a leitura passa para cima da agulha */
      alternar(cursorRef.current, 'is-acima', cursorY > pe - 28);
      const pct = String(Math.round(p * 100)).padStart(3, '0');
      [...(digitosRef.current?.children ?? [])].forEach((coluna, i) => {
        definir(coluna, 'transform', `translateY(-${pct[i]}em)`);
      });
      const alturaJanela = (altura * (fundo - topo)) / alturaDoc;
      definir(janelaRef.current, 'height', `${alturaJanela.toFixed(1)}px`);
      definir(janelaRef.current, 'transform', `translate3d(0, ${(cursorY - p * alturaJanela).toFixed(1)}px, 0)`);
      alternar(janelaRef.current, 'is-escuro', escuroEm(cursorY));

      /* secao atual: cada nome sai da fita e vai ao alto quando o ponto
         da secao na fita cruza a faixa de troca. X = 0 (ainda vindo) a
         1 (ja no alto); a troca de uma termina antes da seguinte comecar */
      const tops = entries.map((e) => alvoDa(e)?.getBoundingClientRect().top ?? Infinity);
      const marca = tops.map((tp) => fitaY + tp + rolagem);
      const inicioTroca = layout.y0 + PASSO * MAX_ANTERIORES + 26 + 170;
      const X = tops.map((tp, j) => {
        if (j === 0) return 1;
        if (!Number.isFinite(tp)) return 0;
        const proximo = tops[j + 1];
        const janela = Math.min(JANELA_TROCA, Number.isFinite(proximo) ? Math.max(40, proximo - tp) : JANELA_TROCA);
        return limitar((inicioTroca - marca[j]) / janela);
      });
      let atual = 0;
      X.forEach((v, j) => {
        if (v >= 0.5) atual = j;
      });
      if (atual !== ativoRef.current) {
        ativoRef.current = atual;
        setAtivo(atual);
      }
      if (!prontas) return;

      const trocas = X.slice(1).reduce((s, v) => s + v, 0);
      const anteriores = Math.min(trocas, MAX_ANTERIORES);
      const grandeY = layout.y0 + PASSO * anteriores + 26;
      const direita = largura - FAIXA + 4;
      const trilhoX = largura - FAIXA / 2;
      const baseLista = pe - 36;

      /* E: quanto cada letra ja saiu da pilha de baixo para a fita */
      const E = entries.map((_, j) => {
        const m = medidas[j];
        if (j === 0 || X[j] >= 1 || layout.reduzir) return m.daDireita.map(() => 0);
        return m.daDireita.map((d) => {
          const yFita = marca[j] + 6 + (DEITADO / m.corpo) * d;
          return limitar((pe + 40 - yFita) / 180);
        });
      });
      const saiu = E.map((lista, j) => (j === 0 || X[j] > 0 ? 1 : lista.reduce((s, v) => s + v, 0) / lista.length));
      const restantes = saiu.slice(1).reduce((s, v) => s + (1 - v), 0);
      /* sem proximas na pilha de baixo, a nevoa de baixo se apaga */
      definir(nevoaBaseRef.current, 'opacity', limitar(restantes).toFixed(2));

      const letras = letrasRef.current?.children ?? [];
      const botoes = itensRef.current?.querySelectorAll('button') ?? [];
      let indice = 0;
      let saidasAntes = 0;
      entries.forEach((_, j) => {
        const m = medidas[j];
        const n = m.letras.length;
        const escPilha = PEQUENO / m.corpo;
        const escFita = DEITADO / m.corpo;
        const destaque = sobreRef.current === j;
        const caixa = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, op: 0 };
        const pintar = (k, x, y, giro, escala, tom, opacidade) => {
          const el = letras[indice + k];
          if (!el) return;
          const mistura = destaque ? Math.max(tom, 80) : tom;
          definir(el, 'transform', `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${giro.toFixed(1)}deg) scale(${escala.toFixed(3)})`);
          definir(el, '--r-mistura', `${mistura.toFixed(0)}%`);
          definir(el, 'opacity', opacidade.toFixed(2));
          alternar(el, 'is-escuro', escuroEm(y));
          const raio = (Math.max(m.larguras[k], m.corpo) * escala) / 2 + 3;
          caixa.x0 = Math.min(caixa.x0, x - raio);
          caixa.x1 = Math.max(caixa.x1, x + raio);
          caixa.y0 = Math.min(caixa.y0, y - raio);
          caixa.y1 = Math.max(caixa.y1, y + raio);
          caixa.op = Math.max(caixa.op, opacidade);
        };

        if (X[j] >= 1) {
          /* no alto: grande (atual) ou empilhado entre as ja vistas */
          const delta = trocas - j;
          let y;
          let escala;
          let tom;
          let opacidade = 1;
          if (delta <= 1) {
            const q = suave(limitar(delta));
            y = misturar(grandeY, layout.y0 + PASSO * (anteriores - 1), q);
            escala = misturar(1, escPilha, q);
            tom = misturar(100, 35, q);
          } else {
            const profundidade = delta - 1;
            y = layout.y0 + PASSO * (anteriores - 1 - profundidade);
            escala = escPilha;
            tom = 35;
            opacidade = limitar(MAX_ANTERIORES - profundidade);
          }
          for (let k = 0; k < n; k += 1) pintar(k, direita - escala * m.daDireita[k], y, 0, escala, tom, opacidade);
        } else {
          /* ainda por vir: na pilha de baixo, deitado na fita ou girando
             para o alto */
          const posicao = j - 1 - saidasAntes;
          const visiveis = Math.min(restantes + saiu[j], MAX_PROXIMAS);
          const yLista = baseLista - PASSO * (visiveis - 1 - posicao);
          const opLista = limitar(MAX_PROXIMAS - posicao);
          for (let k = 0; k < n; k += 1) {
            const d = m.daDireita[k];
            const e = suave(E[j][k]);
            const yFita = marca[j] + 6 + escFita * d;
            let x = misturar(direita - escPilha * d, trilhoX, e);
            let y = misturar(yLista, Math.min(yFita, yLista), e);
            let escala = misturar(escPilha, escFita, e);
            let giro = -90 * e;
            let tom = 35;
            let opacidade = misturar(opLista, 1, e);
            if (X[j] > 0) {
              const ordem = n > 1 ? (n - 1 - k) / (n - 1) : 0;
              const u = suave(limitar((X[j] - DEFASAGEM * ordem) / (1 - DEFASAGEM)));
              x = misturar(x, direita - d, u);
              y = misturar(y, grandeY, u);
              escala = misturar(escala, 1, u);
              giro = misturar(giro, 0, u);
              tom = misturar(tom, 100, u);
              opacidade = misturar(opacidade, 1, u);
            }
            pintar(k, x, y, giro, escala, tom, opacidade);
          }
        }
        if (j > 0) saidasAntes += saiu[j];
        indice += n;

        /* alvo de clique invisivel sobre o nome, onde quer que ele esteja */
        const botao = botoes[j];
        if (botao) {
          const clicavel = caixa.op > 0.3;
          definir(botao, 'transform', `translate3d(${caixa.x0.toFixed(1)}px, ${caixa.y0.toFixed(1)}px, 0)`);
          definir(botao, 'width', `${Math.max(0, caixa.x1 - caixa.x0).toFixed(1)}px`);
          definir(botao, 'height', `${Math.max(0, caixa.y1 - caixa.y0).toFixed(1)}px`);
          definir(botao, 'pointerEvents', clicavel ? 'auto' : 'none');
          if (botao.tabIndex !== (clicavel ? 0 : -1)) botao.tabIndex = clicavel ? 0 : -1;
        }
      });
    };
    const agendar = () => {
      if (!frame) frame = requestAnimationFrame(medir);
    };
    agendarRef.current = agendar;
    /* com o Lenis, mede no mesmo quadro em que ele move a pagina; sem
       ele, a cada evento de rolagem */
    const aoRolar = () => {
      if (!lenis) agendar();
    };
    const tirarLenis = lenis?.on('scroll', medir);
    const aoRedimensionar = () => {
      atualizarLayout();
      agendar();
    };
    /* a troca de tema muda as cores dos blocos: le os fundos de novo
       durante e depois da transicao */
    const esperas = [];
    const observador = new MutationObserver(() => {
      aoRedimensionar();
      esperas.push(setTimeout(aoRedimensionar, 250), setTimeout(aoRedimensionar, 600));
    });
    observador.observe(document.documentElement, { attributes: true, attributeFilter: ['data-scheme'] });
    medir();
    window.addEventListener('scroll', aoRolar, { passive: true });
    window.addEventListener('resize', aoRedimensionar);
    window.addEventListener('load', aoRedimensionar);
    return () => {
      cancelAnimationFrame(frame);
      tirarLenis?.();
      observador.disconnect();
      esperas.forEach(clearTimeout);
      agendarRef.current = () => {};
      window.removeEventListener('scroll', aoRolar);
      window.removeEventListener('resize', aoRedimensionar);
      window.removeEventListener('load', aoRedimensionar);
    };
  }, [ativa, entries, medidas, subdivisao, lenis]);

  /* os tracos da fita: um a cada 1% (ou 0,5% em paginas longas), com
     numero a cada 5% */
  const marcas = useMemo(() => {
    const lista = [];
    for (let i = 0; i <= 100 * subdivisao; i += 1) {
      const maior = i % (5 * subdivisao) === 0;
      lista.push(
        <span key={i} className="scroll-ruler__marca" style={{ top: `calc(var(--passo) * ${i})` }}>
          <span className={`scroll-ruler__traco${maior ? ' scroll-ruler__traco--maior' : ''}`} />
          {maior && <span className="scroll-ruler__numero">{i / subdivisao}</span>}
        </span>,
      );
    }
    return lista;
  }, [subdivisao]);

  if (!ativa || !entries.length) return null;

  const prontas = medidas && medidas.length === entries.length && medidas.every((m, j) => m.texto === entries[j].texto);
  const larguraNevoa = prontas ? Math.max(...medidas.map((m) => m.total)) + 130 : 520;

  const ir = (entrada) => {
    const el = alvoDa(entrada);
    if (!el) return;
    if (lenis) lenis.scrollTo(el);
    else el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  /* faixa: clicar rola suave ate o ponto; arrastar acompanha o ponteiro */
  const rolarPara = (clienteY, imediato) => {
    const altura = window.innerHeight;
    const estilo = getComputedStyle(document.documentElement);
    const topoCabecalho = parseFloat(estilo.getPropertyValue('--header-top')) || 12;
    const alturaCabecalho = parseFloat(estilo.getPropertyValue('--header-h')) || 70;
    const topo = topoCabecalho + alturaCabecalho + 28 - 16;
    const fundo = peDaRegua(altura) - 12;
    const destino = limitar((clienteY - topo) / (fundo - topo)) * (document.documentElement.scrollHeight - altura);
    if (lenis) lenis.scrollTo(destino, { immediate: imediato, force: true });
    else window.scrollTo({ top: destino, behavior: imediato ? 'instant' : 'smooth' });
  };
  const moverMira = (clienteY) => {
    const mira = miraRef.current;
    if (!mira) return;
    mira.style.transform = `translate3d(0, ${clienteY}px, 0)`;
    const zona = zonasRef.current.find((z) => clienteY >= z.a && clienteY < z.b);
    mira.classList.toggle('is-escuro', Boolean(zona?.escuro));
  };

  const coluna = () => (
    <span className="scroll-ruler__coluna">
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
        <span key={d}>{d}</span>
      ))}
    </span>
  );

  return (
    <nav
      ref={navRef}
      className="scroll-ruler"
      aria-label={t.ruler.label}
      style={{ '--r-nevoa': `${Math.round(larguraNevoa)}px`, '--r-faixa': `${FAIXA}px` }}
    >
      <div ref={nevoaTopoRef} className="scroll-ruler__nevoa scroll-ruler__nevoa--topo" aria-hidden="true" />
      <div ref={nevoaBaseRef} className="scroll-ruler__nevoa scroll-ruler__nevoa--base" aria-hidden="true" />

      <div
        className="scroll-ruler__faixa"
        aria-hidden="true"
        onPointerDown={(ev) => {
          if (ev.button !== 0) return;
          ev.currentTarget.setPointerCapture?.(ev.pointerId);
          ponteiroRef.current = { y: ev.clientY, arrastou: false };
        }}
        onPointerMove={(ev) => {
          moverMira(ev.clientY);
          const ponteiro = ponteiroRef.current;
          if (!ponteiro) return;
          if (Math.abs(ev.clientY - ponteiro.y) > 3) ponteiro.arrastou = true;
          if (ponteiro.arrastou) rolarPara(ev.clientY, true);
        }}
        onPointerUp={(ev) => {
          const ponteiro = ponteiroRef.current;
          ponteiroRef.current = null;
          if (ponteiro && !ponteiro.arrastou) rolarPara(ev.clientY, false);
        }}
        onPointerCancel={() => {
          ponteiroRef.current = null;
        }}
      >
        <div ref={foscoRef} className="scroll-ruler__fosco" />
        <div ref={trilhoClaroRef} className="scroll-ruler__trilho">
          <div ref={fitaClaroRef} className="scroll-ruler__fita">
            {marcas}
          </div>
        </div>
        <div ref={trilhoEscuroRef} className="scroll-ruler__trilho is-escuro">
          <div ref={fitaEscuroRef} className="scroll-ruler__fita">
            {marcas}
          </div>
        </div>
        <div ref={janelaRef} className="scroll-ruler__janela" />
        <div ref={cursorRef} className="scroll-ruler__cursor">
          <span className="scroll-ruler__agulha" />
          <span className="scroll-ruler__leitura">
            <span ref={digitosRef} className="scroll-ruler__digitos">
              {coluna()}
              {coluna()}
              {coluna()}
            </span>
            <span className="scroll-ruler__pct">%</span>
          </span>
        </div>
        <div ref={miraRef} className="scroll-ruler__mira" />
      </div>

      <div ref={letrasRef} className="scroll-ruler__letras" aria-hidden="true">
        {prontas &&
          medidas.map((m, j) =>
            m.letras.map((ch, k) => (
              <span key={`${entries[j].id}-${k}`} className="scroll-ruler__letra" style={{ fontSize: `${m.corpo.toFixed(2)}px` }}>
                {ch}
              </span>
            )),
          )}
      </div>

      <ol ref={itensRef} className="scroll-ruler__itens">
        {entries.map((entrada, j) => (
          <li key={entrada.id}>
            <button
              type="button"
              className="scroll-ruler__alvo"
              aria-current={ativo === j ? 'location' : undefined}
              tabIndex={-1}
              onClick={() => ir(entrada)}
              onPointerEnter={() => {
                sobreRef.current = j;
                agendarRef.current();
              }}
              onPointerLeave={() => {
                sobreRef.current = -1;
                agendarRef.current();
              }}
              onFocus={() => {
                sobreRef.current = j;
                agendarRef.current();
              }}
              onBlur={() => {
                sobreRef.current = -1;
                agendarRef.current();
              }}
            >
              <span className="sr-only">{entrada.label}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

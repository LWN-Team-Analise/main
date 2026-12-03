import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useSite } from '../../i18n/content';
import { useStrings } from '../../i18n/strings';
import './ScrollRuler.css';

/**
 * A regua vertical do canto direito: uma trilha com um TRACO por secao
 * da pagina inicial — os blocos principais, cada servico dentro de
 * "Servicos" e cada titulo dele. O traco da secao que cruza o meio
 * da tela acende com o nome ao lado; clicar leva ate ela. A barra de
 * fundo enche de cima para baixo com o progresso da rolagem. So existe
 * na home e some em telas estreitas.
 */
export default function ScrollRuler() {
  const { pathname } = useLocation();
  const site = useSite();
  const t = useStrings();
  const [active, setActive] = useState(null);
  const [progress, setProgress] = useState(0);
  const [escuro, setEscuro] = useState(false);
  const [mostrar, setMostrar] = useState(false);
  const fillRef = useRef(null);
  const navRef = useRef(null);
  const itensRef = useRef(null);
  const visivel = pathname === '/';

  /* as entradas, na ordem em que aparecem na pagina: nivel 0 = bloco,
     1 = servico */
  const entries = useMemo(() => {
    if (!visivel) return [];
    const rotulos = Object.fromEntries(site.navLinks.filter((l) => l.section).map((l) => [l.section, l.label]));
    const lista = [
      { id: 'inicio', label: rotulos.inicio, nivel: 0 },
      { id: 'sobre', label: rotulos.sobre, nivel: 0 },
      { id: 'compromisso', label: t.ruler.compromisso, nivel: 0 },
      { id: 'lideres', label: t.ruler.lideres, nivel: 0 },
      { id: 'servicos', label: rotulos.servicos, nivel: 0 },
    ];
    site.services.groups.forEach((grupo) => {
      lista.push({ id: `servico-${grupo.id}`, label: t.ruler.curtos?.[grupo.id] ?? grupo.title, nivel: 1 });
    });
    lista.push(
      { id: 'onde-encontrar', label: t.ruler.encontrar, nivel: 0 },
      { id: 'clientes', label: rotulos.clientes, nivel: 0 },
      { id: 'avaliacoes', label: t.ruler.avaliacoes, nivel: 0 },
      { id: 'selos', label: t.ruler.selos, nivel: 0 },
      { id: 'contato', label: rotulos.contato, nivel: 0 },
    );
    return lista;
  }, [visivel, site.navLinks, site.services.groups, t.ruler]);


  /* secao ativa + progresso: a cada scroll, a ativa e a ultima entrada
     cujo topo ja passou da faixa de leitura (40% da tela). A barrinha
     acompanha o traco ativo, descendo junto com ele */
  useEffect(() => {
    if (!visivel || !entries.length) return undefined;
    let frame = 0;
    const medir = () => {
      frame = 0;
      setMostrar(window.scrollY > 80);
      const limite = window.innerHeight * 0.4;
      let idx = 0;
      entries.forEach((entrada, i) => {
        const el = document.getElementById(entrada.id);
        if (el && el.getBoundingClientRect().top <= limite) idx = i;
      });
      setActive(entries[idx].id);
      setProgress(entries.length > 1 ? idx / (entries.length - 1) : 0);

      /* cor da regua: olha o fundo atras do traco ativo e escurece o
         esquema quando a secao e navy */
      const nav = navRef.current;
      const li = itensRef.current?.children?.[idx];
      const nr = nav?.getBoundingClientRect();
      const lr = li?.getBoundingClientRect();
      const x = nr ? nr.right - 3 : window.innerWidth - 10;
      const y = lr ? lr.top + lr.height / 2 : window.innerHeight / 2;
      let esc = false;
      const pilha = document.elementsFromPoint(x, y);
      for (const el of pilha) {
        if (el.closest?.('.scroll-ruler')) continue;
        for (let atual = el; atual && atual !== document.documentElement; atual = atual.parentElement) {
          const bg = getComputedStyle(atual).backgroundColor;
          const nums = bg.match(/[\d.]+/g)?.map(Number) ?? [];
          if (nums.length >= 3 && (nums[3] ?? 1) > 0.3) {
            esc = (nums[0] * 299 + nums[1] * 587 + nums[2] * 114) / 1000 < 140;
            break;
          }
        }
        break;
      }
      setEscuro(esc);
    };
    const agendar = () => {
      if (!frame) frame = requestAnimationFrame(medir);
    };
    medir();
    window.addEventListener('scroll', agendar, { passive: true });
    window.addEventListener('resize', agendar);
    window.addEventListener('load', agendar);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', agendar);
      window.removeEventListener('resize', agendar);
      window.removeEventListener('load', agendar);
    };
  }, [visivel, entries]);

  useEffect(() => {
    if (fillRef.current) fillRef.current.style.transform = `scaleY(${progress})`;
  }, [progress]);

  if (!visivel || !entries.length || !mostrar) return null;

  const ir = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <nav ref={navRef} className={`scroll-ruler${escuro ? ' scroll-ruler--escuro' : ''}`} aria-label={t.ruler.label}>
      <span className="scroll-ruler__linha" aria-hidden="true">
        <span ref={fillRef} className="scroll-ruler__progresso" />
      </span>
      <ol ref={itensRef} className="scroll-ruler__itens">
        {entries.map((entrada) => (
          <li key={entrada.id} data-nivel={entrada.nivel}>
            <button
              type="button"
              className={`scroll-ruler__traco${active === entrada.id ? ' scroll-ruler__traco--ativo' : ''}`}
              aria-current={active === entrada.id ? 'location' : undefined}
              title={entrada.label}
              onClick={() => ir(entrada.id)}
            >
              <span className="scroll-ruler__nome">{entrada.label}</span>
              <span className="scroll-ruler__marca" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

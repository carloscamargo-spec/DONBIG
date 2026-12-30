import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { animarOso, type OsoVivo } from '../beto/osoVivo';
import { ANIM, GESTO, POSES, POSE_SRCS, type Pose, type ReactAnim } from '../beto/poses';

interface Props {
  /** Posición/tamaño del contenedor (absoluto dentro del encabezado o del lanzador). */
  wrap: CSSProperties;
  pose: Pose;
  /** Está pensando la respuesta. */
  typing: boolean;
  /** Suena su nota de voz: mueve la boca. */
  talking: boolean;
  react: { id: number; mode: ReactAnim | null };
  whistling: boolean;
  whistleId: number;
  title: string;
  onClick: () => void;
}

/**
 * Don Big animado: gruñe, señala, sonríe, baja los lentes para parpadear, habla y piensa
 * según lo que pasa en el chat, y muestra "¡PRRRT!" al pitar. La foto fija está montada
 * todo el tiempo: es lo que se ve mientras cargan las piezas o si el equipo no puede animarlo
 * (en ese caso se mueve con las animaciones CSS de siempre).
 */
export function BetoFigure({ wrap, pose, typing, talking, react, whistling, whistleId, title, onClick }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const oso = useRef<OsoVivo | null>(null);
  const [vivo, setVivo] = useState(false);
  const anim = vivo ? 'none' : typing || talking ? 'betoTalk .7s ease-in-out infinite' : (react.mode && ANIM[react.mode]) || 'none';

  useEffect(() => {
    if (!ref.current) return;
    const o = animarOso(ref.current, setVivo);
    oso.current = o;
    return () => { oso.current = null; setVivo(false); o.quitar(); };
  }, []);

  useEffect(() => { if (react.mode) oso.current?.hacer(GESTO[react.mode]); }, [react.id, react.mode]);
  useEffect(() => { if (typing) oso.current?.hacer('pensar'); }, [typing]);
  useEffect(() => { oso.current?.hablar(talking); }, [talking]);

  // Reinicia la animación de reacción sin volver a crear las imágenes.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = anim;
  }, [anim, react.id]);

  return (
    <div className={'beto-fig' + (vivo ? ' beto-fig--vivo' : '')} style={wrap}>
      <div ref={ref} className="beto-fig__body" onClick={onClick} title={title}>
        {POSE_SRCS.map((src, i) => (
          <img
            key={src}
            src={src}
            alt={i === 0 ? 'Don Big, oso con gorra y jersey de Big Bola' : ''}
            draggable={false}
            className={'beto-fig__img' + (i === 0 ? ' beto-fig__img--base' : '')}
            style={{ opacity: !vivo && src === POSES[pose] ? 1 : 0 }}
          />
        ))}
      </div>
      {whistling && (
        <div key={'w' + whistleId} className="beto-prrt">
          <div className="beto-prrt__wave" />
          <div className="beto-prrt__label">¡PRRRT!</div>
        </div>
      )}
    </div>
  );
}

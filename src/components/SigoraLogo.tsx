import React from 'react';

interface SigoraLogoProps {
  className?: string;
  size?: number;
}

/**
 * Logotipo oficial da plataforma SIGORA ("S" em Azul Comando Profundo e Ouro Soberano).
 */
export const SigoraLogo: React.FC<SigoraLogoProps> = ({ className = '', size = 56 }) => {
  const uid = React.useId().replace(/:/g, '');
  const navyGradId = `sigora-navy-${uid}`;
  const goldGradId = `sigora-gold-${uid}`;
  const goldRibbonId = `sigora-ribbon-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="SIGORA"
    >
      <defs>
        <linearGradient id={navyGradId} x1="15" y1="15" x2="105" y2="105" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#131B4D" />
          <stop offset="55%" stopColor="#0D133A" />
          <stop offset="100%" stopColor="#131B4D" />
        </linearGradient>
        <linearGradient id={goldGradId} x1="20" y1="20" x2="100" y2="100" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E5B84B" />
          <stop offset="50%" stopColor="#C59B38" />
          <stop offset="100%" stopColor="#9A7422" />
        </linearGradient>
        <linearGradient id={goldRibbonId} x1="30" y1="10" x2="90" y2="110" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9A7422" />
          <stop offset="35%" stopColor="#E5B84B" />
          <stop offset="70%" stopColor="#C59B38" />
          <stop offset="100%" stopColor="#E5B84B" />
        </linearGradient>
      </defs>

      {/* Arco superior do S (Navy externo + ponta dourada) */}
      <path
        d="M98 30C88 18 72 12 55 13C34 14 17 28 16 46C15 62 28 73 48 80L64 86C72 89 75 94 72 99C69 104 60 106 50 104C38 102 28 95 21 86C16 90 13 94 14 97C23 107 38 113 55 113C78 113 97 100 100 81C102 64 89 53 68 46L52 40C44 37 42 32 45 27C48 22 57 20 67 22C78 24 87 30 93 38C96 35 99 32 98 30Z"
        fill={`url(#${navyGradId})`}
      />

      {/* Fita interna dourada superior */}
      <path
        d="M98 30C88 18 72 12 55 13C40 14 27 21 21 32C30 22 44 17 59 18C73 19 84 25 91 35C94 37 98 36 100 33C100 32 99 31 98 30Z"
        fill={`url(#${goldRibbonId})`}
      />

      {/* Filete dourado interno esquerdo */}
      <path
        d="M36 27C28 34 25 44 29 53C33 61 42 66 56 71L69 76C72 77 74 79 75 81C77 75 74 68 65 64L49 58C38 54 33 47 34 38C35 33 37 29 41 25C39 25 37 26 36 27Z"
        fill={`url(#${goldGradId})`}
      />

      {/* Ponta dourada inferior esquerda */}
      <path
        d="M14 97C23 107 38 113 55 113C66 113 76 110 84 105C74 108 62 108 50 105C36 101 26 94 20 85C16 88 13 93 14 97Z"
        fill={`url(#${goldRibbonId})`}
      />

      {/* Filete dourado interno direito */}
      <path
        d="M84 98C92 91 96 80 92 70C88 61 79 55 64 50L50 45C46 43 44 41 43 38C41 44 45 51 54 55L70 61C81 65 86 73 85 83C84 89 81 94 77 99C80 99 82 99 84 98Z"
        fill={`url(#${goldGradId})`}
      />
    </svg>
  );
};

export default SigoraLogo;

import React from 'react';
import { Link } from 'react-router-dom';
import { SigoraLogo } from '../components/SigoraLogo';

export const LandingPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#080B1A] text-white font-display flex flex-col">
      {/* Navbar */}
      <header className="border-b border-white/10 bg-[#080B1A]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <SigoraLogo size={32} />
            <span className="text-lg font-black tracking-wider text-white">SIGORA</span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/login"
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-300 hover:text-white transition-colors"
            >
              Entrar
            </Link>
            <Link
              to="/login"
              className="px-4 py-2 rounded-xl bg-[#131B4D] hover:bg-[#1e2a6e] text-[#E5B84B] border border-[#C59B38]/40 text-xs font-black uppercase tracking-wider transition-all"
            >
              Testar 14 Dias Grátis
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-24 text-center space-y-6">
          <span className="inline-block px-3 py-1 rounded-full bg-[#C59B38]/15 text-[#E5B84B] border border-[#C59B38]/30 text-[11px] font-black uppercase tracking-widest">
            Plataforma White-Label de Prontidão & Operações
          </span>
          <h1 className="text-3xl sm:text-5xl md:text-6xl font-black tracking-tight leading-tight max-w-4xl mx-auto">
            Controle total de{' '}
            <span className="text-[#E5B84B]">Efetivo, Frota, Patrimônio e Escalas</span>{' '}
            em tempo real.
          </h1>
          <p className="text-sm sm:text-lg text-slate-300 max-w-2xl mx-auto leading-relaxed">
            Substitua planilhas dispersas e grupos de mensagens por uma central operacional auditável,
            com QR Codes em viaturas, conferência diária pelo celular e marca própria da sua corporação.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4">
            <Link
              to="/login"
              className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-[#C59B38] hover:bg-[#E5B84B] text-[#080B1A] font-black text-sm uppercase tracking-wider shadow-lg transition-all"
            >
              Criar Organização (14 dias grátis)
            </Link>
            <a
              href="#planos"
              className="w-full sm:w-auto px-8 py-3.5 rounded-xl border border-white/20 hover:bg-white/5 text-white font-bold text-sm transition-all"
            >
              Ver Planos
            </a>
          </div>
        </section>

        {/* Pilares */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              icon: 'local_shipping',
              title: 'Frota, Materiais & Tombamento',
              desc: 'Gestão de viaturas, compartimentos, manutenção periódica, cautelas e conferência diária via QR Code.',
            },
            {
              icon: 'calendar_month',
              title: 'Escalas & Prontidão',
              desc: 'Escalas operacionais, ciclo automatizado de voluntários, afastamentos e portal individual por link mágico.',
            },
            {
              icon: 'auto_awesome',
              title: 'IA Operacional & White-Label',
              desc: 'Análises inteligentes com cota controlada, identidade visual dinâmica da sua unidade e trilha de auditoria.',
            },
          ].map((item) => (
            <div key={item.title} className="p-6 rounded-2xl bg-white/5 border border-white/10 space-y-3">
              <div className="w-11 h-11 rounded-xl bg-[#131B4D] text-[#E5B84B] flex items-center justify-center">
                <span className="material-symbols-outlined">{item.icon}</span>
              </div>
              <h3 className="text-lg font-black text-white">{item.title}</h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </section>

        {/* Planos */}
        <section id="planos" className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-8">
          <div className="text-center space-y-2">
            <h2 className="text-2xl sm:text-4xl font-black">Planos transparentes para sua unidade</h2>
            <p className="text-xs sm:text-sm text-slate-400">Comece com 14 dias grátis no Plano Pro. Cancele quando quiser.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              { name: 'Starter', price: 'R$ 164', desc: 'Até 20 membros, 3 viaturas e conferência diária.' },
              { name: 'Pro', price: 'R$ 414', desc: 'Até 80 membros, White-Label, QR Codes e 30 análises IA/mês.', popular: true },
              { name: 'Enterprise', price: 'R$ 1.075', desc: 'Efetivo e viaturas ilimitados, domínio próprio e 250 análises IA/mês.' },
            ].map((p) => (
              <div
                key={p.name}
                className={`p-6 rounded-2xl border flex flex-col justify-between gap-6 ${
                  p.popular ? 'bg-[#131B4D] border-[#C59B38]' : 'bg-white/5 border-white/10'
                }`}
              >
                <div className="space-y-2">
                  {p.popular && (
                    <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-[#C59B38] text-[#080B1A]">
                      Mais Escolhido
                    </span>
                  )}
                  <h3 className="text-xl font-black">{p.name}</h3>
                  <p className="text-3xl font-black text-[#E5B84B]">
                    {p.price}
                    <span className="text-xs text-slate-300 font-medium">/mês</span>
                  </p>
                  <p className="text-xs text-slate-300">{p.desc}</p>
                </div>
                <Link
                  to="/login"
                  className="w-full py-2.5 rounded-xl bg-white text-[#131B4D] font-black text-xs text-center uppercase tracking-wider hover:bg-slate-100 transition-colors"
                >
                  Começar Agora
                </Link>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 py-6 text-center text-xs text-slate-400">
        © 2026 SIGORA — Sistema Integrado de Gestão Interna
      </footer>
    </div>
  );
};

export default LandingPage;

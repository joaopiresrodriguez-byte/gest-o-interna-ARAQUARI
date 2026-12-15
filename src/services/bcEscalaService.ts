import { supabase } from './supabase';
import { BcCiclo, BcIntencao, BcSelecionado, Personnel } from './types';

export const BC_DURACAO_MENSAGEM_ERRO = "O serviço deve ter duração de exatamente 12 horas ou 24 horas. Ajuste os horários e tente novamente.";

export interface OrgEmailInfo {
  nomeUnidade?: string | null;
  nomeEstacao?: string | null;
  nomeOrganizacao?: string | null;
  slug?: string | null;
}

export function resolverIdentidadeEmailOrg(orgInfo?: OrgEmailInfo | null) {
  const limpar = (v?: string | null) => (v ?? '').replace(/\s+/g, ' ').trim();
  const nomeUnidade = limpar(orgInfo?.nomeUnidade);
  const nomeEstacao = limpar(orgInfo?.nomeEstacao);
  const nomeOrganizacao = limpar(orgInfo?.nomeOrganizacao);
  const slug = limpar(orgInfo?.slug);
  const nomeOrg = nomeUnidade || nomeOrganizacao || 'CBMSC Araquari';
  return {
    nomeOrg,
    nomeEstacao,
    assinatura: nomeEstacao ? `Comando ${nomeEstacao}` : `Comando ${nomeOrg}`,
    orgQuery: slug && slug !== 'cbmsc-araquari' ? `&org=${encodeURIComponent(slug)}` : '',
    senderName: `${nomeOrg} - Gestão de Escalas`.slice(0, 100),
  };
}

/** SHA-256 hex do token BC — mesmo formato gravado/valido no banco e na Edge. */
export async function sha256HexBc(texto: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
    return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Expiração do token BC: dia 1º dois meses após o mês de referência (paridade com Edge/banco). */
export function expiracaoTokenBc(mesRef: string): string {
    const [ano, mes] = mesRef.split('-').map(Number);
    return new Date(Date.UTC(ano, mes + 1, 1)).toISOString();
}

export const bcEscalaService = {
  /**
   * BLOCO 2 — Validação de Carga Horária (12h ou 24h exatas)
   */
  validarHoras: (inicio: string, fim: string): { totalHoras: number; valido: boolean; mensagem?: string } => {
    if (!inicio || !fim) {
      return { totalHoras: 0, valido: false, mensagem: BC_DURACAO_MENSAGEM_ERRO };
    }

    const [hIni, mIni] = inicio.split(':').map(Number);
    const [hFim, mFim] = fim.split(':').map(Number);

    if (isNaN(hIni) || isNaN(mIni) || isNaN(hFim) || isNaN(mFim)) {
      return { totalHoras: 0, valido: false, mensagem: BC_DURACAO_MENSAGEM_ERRO };
    }

    const minutosInicio = hIni * 60 + mIni;
    let minutosFim = hFim * 60 + mFim;

    if (minutosFim <= minutosInicio) {
      // Virou o dia (ex: 19:00 às 07:00 ou 07:00 às 07:00)
      minutosFim += 24 * 60;
    }

    const diffMinutos = minutosFim - minutosInicio;
    const totalHoras = diffMinutos / 60;

    const eh12h = Math.abs(totalHoras - 12) < 0.01;
    const eh24h = Math.abs(totalHoras - 24) < 0.01;

    if (!eh12h && !eh24h) {
      return { totalHoras, valido: false, mensagem: BC_DURACAO_MENSAGEM_ERRO };
    }

    return { totalHoras, valido: true };
  },

  /**
   * Helper para gerar tokens únicos
   */
  gerarToken: (): string => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID().replace(/-/g, '');
    }
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  },

  /**
   * BLOCO 3 — Disparo Automático / Abertura de Ciclo
   */
  obterOuCriarCiclo: async (mesRef?: string): Promise<BcCiclo> => {
    const agora = new Date();
    // Se não passado mesRef, assume o próximo mês se hoje >= dia 15, ou o mês atual
    let targetAno = agora.getFullYear();
    let targetMes = agora.getMonth() + 1; // 1-12

    if (!mesRef) {
      if (agora.getDate() >= 15) {
        targetMes += 1;
        if (targetMes > 12) {
          targetMes = 1;
          targetAno += 1;
        }
      }
      mesRef = `${targetAno}-${String(targetMes).padStart(2, '0')}`;
    }

    const { data: existente } = await supabase
      .from('bc_ciclos')
      .select('*')
      .eq('mes_referencia', mesRef)
      .maybeSingle();

    if (existente) {
      return existente as BcCiclo;
    }

    // Criar novo ciclo (abertura automática dia 15, encerramento dia 25 às 23:59:59)
    const [anoStr, mesStr] = mesRef.split('-');
    const dataAbertura = new Date(Number(anoStr), Number(mesStr) - 2, 15, 0, 0, 0); // Dia 15 do mês anterior
    const dataEncerramento = new Date(Number(anoStr), Number(mesStr) - 2, 25, 23, 59, 59); // Dia 25 23:59 do mês anterior

    const novoCiclo = {
      mes_referencia: mesRef,
      data_abertura: dataAbertura.toISOString(),
      data_encerramento: dataEncerramento.toISOString(),
      status: 'aberto',
    };

    const { data: criado, error } = await supabase
      .from('bc_ciclos')
      .insert(novoCiclo)
      .select()
      .single();

    if (error) throw error;
    return criado as BcCiclo;
  },

  /**
   * BLOCO 3 — Abertura de Ciclo e Gestão de Links Coletivos / Individuais
   */
  abrirCiclo: async (
    mesRef: string,
    prazoDias: 1 | 5 = 5
  ): Promise<{ ciclo: BcCiclo; linkColetivo: string }> => {
    const agora = new Date();
    const dataAbertura = agora.toISOString();
    const dataEncerramento = new Date(agora.getTime() + prazoDias * 24 * 60 * 60 * 1000).toISOString();

    // Sem upsert com onConflict: bc_ciclos tem UNIQUE composta
    // (organization_id, mes_referencia) — onConflict só com
    // 'mes_referencia' falha ("no unique or exclusion constraint
    // matching the ON CONFLICT specification"). Select + insert/update.
    const { data: existente } = await supabase
      .from('bc_ciclos')
      .select('*')
      .eq('mes_referencia', mesRef)
      .limit(1)
      .maybeSingle();

    let ciclo: BcCiclo | null = null;
    if (existente) {
      const { data, error } = await supabase
        .from('bc_ciclos')
        .update({
          data_abertura: dataAbertura,
          data_encerramento: dataEncerramento,
          status: 'aberto',
        })
        .eq('id', existente.id)
        .select()
        .single();
      if (error) throw new Error(`Falha ao abrir ciclo de intenções: ${error.message}`);
      ciclo = data as BcCiclo;
    } else {
      const { data, error } = await supabase
        .from('bc_ciclos')
        .insert({
          mes_referencia: mesRef,
          data_abertura: dataAbertura,
          data_encerramento: dataEncerramento,
          status: 'aberto',
        })
        .select()
        .single();
      if (error) {
        // Corrida: ciclo criado entre o select e o insert — relê e atualiza
        if ((error as any).code === '23505') {
          const { data: criado } = await supabase
            .from('bc_ciclos')
            .select('*')
            .eq('mes_referencia', mesRef)
            .limit(1)
            .maybeSingle();
          if (criado) {
            const { data: atualizado, error: errUpd } = await supabase
              .from('bc_ciclos')
              .update({
                data_abertura: dataAbertura,
                data_encerramento: dataEncerramento,
                status: 'aberto',
              })
              .eq('id', criado.id)
              .select()
              .single();
            if (!errUpd && atualizado) ciclo = atualizado as BcCiclo;
          }
        }
        if (!ciclo) throw new Error(`Falha ao abrir ciclo de intenções: ${error.message}`);
      } else {
        ciclo = data as BcCiclo;
      }
    }

    if (!ciclo) {
      throw new Error('Falha ao abrir ciclo de intenções: ciclo não retornado.');
    }

    const origin = window.location.origin;
    const linkColetivo = `${origin}/bc-intencao?mes=${mesRef}`;

    return { ciclo: ciclo as BcCiclo, linkColetivo };
  },

  /**
   * Buscar ciclo e dados para o Link Coletivo (aberto a todos os BCs via mesRef)
   */
  buscarDadosCicloColetivo: async (mesRef: string): Promise<{
    ciclo: BcCiclo;
    bcsAtivos: Array<{ id: number; name: string; war_name: string | null; role: string | null; rank: string | null }>;
    expirado: boolean;
    diasRestantes: number;
    horasRestantes: number;
    minutosRestantes: number;
  }> => {
    // PR-07: leitura anon via RPC (ciclo + BCs ativos, campos minimos)
    const { data, error } = await supabase.rpc('get_public_bc_ciclo_data', { p_mes: mesRef });
    if (error) throw error;
    if (!data?.ciclo) throw new Error('Ciclo não encontrado.');
    const ciclo = data.ciclo;
    const bcs = data.bcs_ativos;

    // Calcular tempo restante
    const agora = new Date();
    const dataEnc = new Date(ciclo.data_encerramento);
    const expirado = ciclo.status !== 'aberto' || agora > dataEnc;

    const diffMs = Math.max(0, dataEnc.getTime() - agora.getTime());
    const diasRestantes    = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
    const horasRestantes   = Math.floor(diffMs / (1000 * 60 * 60));
    const minutosRestantes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

    return {
      ciclo: ciclo as BcCiclo,
      bcsAtivos: (bcs || []) as any,
      expirado,
      diasRestantes,
      horasRestantes,
      minutosRestantes,
    };
  },

  /**
   * Valida bombeiro pelo ID e CPF (aceita com ou sem formatação, ou os últimos 4 dígitos)
   */
  validarBombeiroPorCPF: async (
    bombeiroId: number,
    cpfDigitado: string,
    mesRef: string
  ): Promise<{ valido: boolean; bombeiro: Personnel; intencoes: BcIntencao[] }> => {
    // PR-07: validacao de CPF no servidor via RPC (CPF nunca sai do banco)
    const { data, error } = await supabase.rpc('validar_bombeiro_bc', {
      p_bombeiro_id: String(bombeiroId),
      p_cpf: cpfDigitado,
      p_mes: mesRef,
    });
    if (error) throw new Error(error.message || 'CPF incorreto para o bombeiro selecionado. Confirme seus dados e tente novamente.');
    const bc = data?.bombeiro;
    const intencoes = data?.intencoes;

    // Filtrar intenções reais (não placeholders)
    const intencoesReais = (intencoes || []).filter((i: BcIntencao) =>
      !(i.dia === `${mesRef}-01` && i.horario_inicio === '07:00' && i.horario_fim === '19:00')
    );

    return {
      valido: true,
      bombeiro: bc as Personnel,
      intencoes: intencoesReais as BcIntencao[],
    };
  },

  /**
   * Salva intenções do bombeiro autenticado por CPF no link coletivo
   */
  salvarIntencoesColetivo: async (
    bombeiroId: number,
    mesRef: string,
    novasIntencoes: Array<{ dia: string; horario_inicio: string; horario_fim: string }>,
    cpfDigitado: string
  ): Promise<{ ok: boolean; quantidade: number }> => {
    // Validar horários (mensagens imediatas na tela; o servidor revalida)
    for (const item of novasIntencoes) {
      const v = bcEscalaService.validarHoras(item.horario_inicio, item.horario_fim);
      if (!v.valido) {
        throw new Error(`Dia ${item.dia}: ${v.mensagem}`);
      }
    }

    // PR-07: gravacao via RPC (revalida CPF, prazo e duracoes no servidor)
    const { data, error } = await supabase.rpc('salvar_intencoes_bc_coletivo', {
      p_bombeiro_id: String(bombeiroId),
      p_cpf: cpfDigitado,
      p_mes: mesRef,
      p_intencoes: novasIntencoes,
    });

    if (error) throw new Error(error.message || 'Erro ao salvar intenções.');
    return { ok: true, quantidade: data?.quantidade ?? novasIntencoes.length };
  },

  /**
   * Busca os links JÁ gerados para um mês sem recriar nada.
   * Primeiro tenta bc_access_tokens (nova tabela).
   * Fallback: extrai tokens únicos de bc_intencoes (retrocompatibilidade).
   */
  buscarLinksExistentes: async (
    mesRef: string
  ): Promise<Array<{ bombeiro: Personnel; token: string; link: string; whatsappEnviado: boolean }>> => {
    const origin = window.location.origin;

    // 1. Tentar bc_access_tokens (nova tabela)
    try {
      const { data: tokens, error } = await supabase
        .from('bc_access_tokens')
        .select('*, personnel(*)')
        .eq('mes_referencia', mesRef);

      if (!error && tokens && tokens.length > 0) {
        const resultado: Array<{ bombeiro: Personnel; token: string; link: string; whatsappEnviado: boolean }> = [];
        for (const tk of tokens as any[]) {
          if (tk.token) {
            resultado.push({
              bombeiro:        tk.personnel as Personnel,
              token:           tk.token,
              link:            `${origin}/bc-intencao?token=${tk.token}`,
              whatsappEnviado: tk.whatsapp_enviado || false,
            });
          } else {
            // Linha hash-only: o texto puro nao pode ser recuperado do hash.
            // Gera um token novo e atualiza a linha (link antigo, se houve, e substituido).
            const token = bcEscalaService.gerarToken();
            const { error: upError } = await supabase
              .from('bc_access_tokens')
              .update({
                token: null,
                token_hash: await sha256HexBc(token),
                expires_at: expiracaoTokenBc(mesRef),
                whatsapp_enviado: false,
                whatsapp_enviado_em: null,
              })
              .eq('id', tk.id);
            if (!upError) {
              resultado.push({
                bombeiro:        tk.personnel as Personnel,
                token,
                link:            `${origin}/bc-intencao?token=${token}`,
                whatsappEnviado: false,
              });
            }
          }
        }
        if (resultado.length > 0) return resultado;
      }
    } catch {
      // tabela ainda não existe — usa fallback abaixo
    }

    // 2. Fallback: buscar tokens únicos em bc_intencoes (tokens legados)
    const { data: intencoes } = await supabase
      .from('bc_intencoes')
      .select('bombeiro_id, token_acesso, mes_referencia')
      .eq('mes_referencia', mesRef)
      .not('token_acesso', 'is', null);

    if (intencoes && intencoes.length > 0) {
      // Pegar 1 token por bombeiro (pode haver múltiplas intenções com mesmo token)
      const tokenPorBombeiro = new Map<number, string>();
      intencoes.forEach((i: any) => {
        if (!tokenPorBombeiro.has(i.bombeiro_id) && i.token_acesso) {
          tokenPorBombeiro.set(i.bombeiro_id, i.token_acesso);
        }
      });

      const resultado: Array<{ bombeiro: Personnel; token: string; link: string; whatsappEnviado: boolean }> = [];
      for (const [bombeiroId, token] of tokenPorBombeiro.entries()) {
        const { data: bc } = await supabase
          .from('personnel')
          .select('*')
          .eq('id', bombeiroId)
          .maybeSingle();

        if (bc) {
          resultado.push({
            bombeiro:        bc as Personnel,
            token,
            link:            `${origin}/bc-intencao?token=${token}`,
            whatsappEnviado: false, // legado — não rastreado
          });
        }
      }
      return resultado;
    }

    // 3. Fallback inteligente: se não há tokens em bc_access_tokens nem bc_intencoes,
    // buscar os Bombeiros Comunitários ativos da tabela 'personnel' e gerar tokens para eles
    const { data: bcsAtivos } = await supabase
      .from('personnel')
      .select('*')
      .eq('type', 'BC')
      .eq('status', 'Ativo');

    if (!bcsAtivos || bcsAtivos.length === 0) return [];

    // Buscar ou garantir ciclo
    const { data: ciclo } = await supabase
      .from('bc_ciclos')
      .select('id')
      .eq('mes_referencia', mesRef)
      .maybeSingle();

    const resultadoGerado: Array<{ bombeiro: Personnel; token: string; link: string; whatsappEnviado: boolean }> = [];

    for (const bc of bcsAtivos) {
      const token = bcEscalaService.gerarToken();
      // Tentar persistir se a tabela existir
      if (ciclo) {
        try {
          await supabase.from('bc_access_tokens').insert({
            ciclo_id: ciclo.id,
            bombeiro_id: bc.id,
            mes_referencia: mesRef,
            token_hash: await sha256HexBc(token),
            expires_at: expiracaoTokenBc(mesRef),
          });
        } catch {
          // Fallback silencioso caso a tabela não tenha sido criada
        }
      }
      resultadoGerado.push({
        bombeiro: bc as Personnel,
        token,
        link: `${origin}/bc-intencao?token=${token}`,
        whatsappEnviado: false,
      });
    }

    return resultadoGerado;
  },

  /**
   * Re-dispara os links WhatsApp existentes sem recriar ciclo ou tokens.
   * Tenta via Edge Function (Z-API automático) com timeout de 15s.
   * Fallback: retorna links para envio manual via WhatsApp Web (modoManual=true).
   */
  dispararLinksExistentesWhatsApp: async (
    mesRef: string
  ): Promise<{ total: number; enviados: number; modoManual: boolean; links: Array<{ bombeiro: Personnel; token: string; link: string; enviado: boolean }> }> => {
    const edgeUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/processar-ciclo-bc`;
    const origin = window.location.origin;

    // ── Tentativa 1: Edge Function com Z-API (envio automático) ────────────
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 60000); // 60s timeout para processar todos os envios

      // Tenta primeiro abrir_ciclo_manual (garante ciclo, tokens e envio)
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      // Fail-closed: sem sessão de usuário, não usa a anon key como credencial —
      // cai no catch e segue para o fallback manual (links p/ WhatsApp Web).
      if (!accessToken) throw new Error('Sem sessão de usuário para chamar a Edge Function');
      const resp = await fetch(edgeUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ action: 'abrir_ciclo_manual', mesRef }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (resp.ok) {
        const resultado = await resp.json().catch(() => null);
        if (resultado?.ok && resultado.links && resultado.links.length > 0) {
          const linksList: Array<{ bombeiro: Personnel; token: string; link: string; enviado: boolean }> = [];
          for (const item of resultado.links) {
            const { data: bc } = await supabase
              .from('personnel')
              .select('*')
              .eq('id', item.bombeiro_id)
              .maybeSingle();
            if (bc) {
              linksList.push({
                bombeiro: bc as Personnel,
                token:    item.token,
                link:     `${origin}/bc-intencao?token=${item.token}`,
                enviado:  true, // Edge function abriu e enviou
              });
            }
          }
          return {
            total: resultado.links.length,
            enviados: resultado.mensagensEnviadas || 0,
            modoManual: false,
            links: linksList
          };
        }
      }
    } catch (errEdge) {
      // Edge Function indisponível ou timeout — usa modo manual
      console.warn('[BC] Edge Function indisponível, usando modo manual:', errEdge);
    }

    // ── Fallback: buscar links existentes para envio manual via WhatsApp Web ─
    const linksExistentes = await bcEscalaService.buscarLinksExistentes(mesRef);
    const linksList = linksExistentes.map(l => ({ ...l, enviado: false }));
    return { total: linksList.length, enviados: 0, modoManual: true, links: linksList };
  },

  /**
   * BLOCO 4 — Busca de Dados por Token Acesso
   * Primeiro consulta bc_access_tokens (nova tabela).
   * Fallback em bc_intencoes (retrocompatibilidade com tokens legados).
   */
  buscarDadosPorToken: async (token: string): Promise<{
    bombeiro: Personnel;
    ciclo: BcCiclo;
    intencoes: BcIntencao[];
    expirado: boolean;
    diasRestantes: number;
    horasRestantes: number;
    minutosRestantes: number;
  }> => {
    if (!token) throw new Error('Link inválido. Verifique se o link recebido está completo.');

    // PR-07: resolucao do token e leituras via RPC (sem acesso anon direto)
    const { data, error } = await supabase.rpc('get_bc_dados_por_token', { p_token: token });
    if (error || !data?.bombeiro) {
      throw new Error(error?.message || 'Link não encontrado ou expirado. Solicite ao gestor que gere um novo link de intenção.');
    }
    const bombeiro = data.bombeiro;
    const ciclo = data.ciclo;
    const intencoes: BcIntencao[] = (data.intencoes || []).filter((i: BcIntencao) =>
      !(i.dia === `${ciclo.mes_referencia}-01` && i.horario_inicio === '07:00' && i.horario_fim === '19:00')
    );

    // Calcular expiração detalhada
    const agora = new Date();
    const dataEnc = new Date(ciclo.data_encerramento);
    const expirado = ciclo.status !== 'aberto' || agora > dataEnc;

    const diffMs = Math.max(0, dataEnc.getTime() - agora.getTime());
    const diasRestantes    = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
    const horasRestantes   = Math.floor(diffMs / (1000 * 60 * 60));
    const minutosRestantes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

    return {
      bombeiro:        bombeiro as Personnel,
      ciclo:           ciclo as BcCiclo,
      intencoes:       intencoes as BcIntencao[],
      expirado,
      diasRestantes,
      horasRestantes,
      minutosRestantes,
    };
  },

  /**
   * BLOCO 4 — Salvar / Editar Intenções
   */
  salvarIntencoesPorToken: async (
    token: string,
    novasIntencoes: Array<{ dia: string; horario_inicio: string; horario_fim: string }>
  ): Promise<{ ok: boolean; quantidade: number }> => {
    // Validar todas as intenções antes de salvar (o servidor revalida)
    for (const item of novasIntencoes) {
      const v = bcEscalaService.validarHoras(item.horario_inicio, item.horario_fim);
      if (!v.valido) {
        throw new Error(`Dia ${item.dia}: ${v.mensagem}`);
      }
    }

    // PR-07: gravacao via RPC (resolve token, prazo e duracoes no servidor)
    const { data, error } = await supabase.rpc('salvar_intencoes_bc_token', {
      p_token: token,
      p_intencoes: novasIntencoes,
    });

    if (error) throw new Error(error.message || 'Erro ao salvar intenções.');
    return { ok: true, quantidade: data?.quantidade ?? novasIntencoes.length };
  },

  /**
   * BLOCO 5 & 6 — Motor de Seleção com 6 Critérios
   *
   * Critérios em ordem de prioridade:
   * 1. Menor nº de dias selecionados no mês corrente
   * 2. CNH categoria D, AD, E ou AE dentro da validade E CVE dentro da validade
   * 3. Graduação BC (bc_graduacao_ordem maior = mais antigo = preferido)
   * 4. Solicitação de turno 24h
   * 5. Data de última promoção mais antiga
   * 6. Data de inclusão mais antiga
   */
  rodarMotorSelecao: async (mesRef: string): Promise<{ processados: number; diasComEscala: number }> => {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    // 1. Buscar todas as intenções do mês (a marcação 'processado' ocorre só ao final)
    const { data: intencoesBrutas, error: errInt } = await supabase
      .from('bc_intencoes')
      .select('*')
      .eq('mes_referencia', mesRef);

    if (errInt) throw errInt;
    if (!intencoesBrutas || intencoesBrutas.length === 0) {
      return { processados: 0, diasComEscala: 0 };
    }

    // Buscar todos os bombeiros em personnel para fazer o merge em memória
    const { data: todosBcs, error: errBcs } = await supabase
      .from('personnel')
      .select('*');
    if (errBcs) throw errBcs;

    const personnelMap = new Map<string, Personnel>();
    (todosBcs || []).forEach(p => {
      personnelMap.set(String(p.id), p);
    });

    const intencoes = intencoesBrutas.map(item => ({
      ...item,
      personnel: personnelMap.get(String(item.bombeiro_id)) || null,
    }));

    // 3. Buscar configurações de vagas/horas do ciclo e exceções diárias via obterConfigVagas
    const cfgVagas = await bcEscalaService.obterConfigVagas(mesRef);
    const horasPadraoDia = cfgVagas.horasPadraoDia;

    const excecoesMap = new Map<string, number>();
    Object.entries(cfgVagas.excecoes).forEach(([dia, h]) => {
      excecoesMap.set(dia, h);
    });

    // 4. Limpar seleções anteriores do mês (re-processamento seguro)
    const diasUnicos = Array.from(new Set(intencoes.map(i => i.dia as string))).sort();

    if (diasUnicos.length > 0) {
      const { error: errDelSel } = await supabase
        .from('bc_selecionados')
        .delete()
        .in('dia', diasUnicos);
      if (errDelSel) throw errDelSel;
    }

    // 5. Mapa de contagem de dias selecionados POR bombeiro neste mês
    //    (vai sendo atualizado dinamicamente a cada dia processado)
    const diasSelecionadosNoMes: Record<string, number> = {};

    // Inicializar todos os bombeiros com 0
    intencoes.forEach(i => {
      const bid = String(i.bombeiro_id);
      if (!(bid in diasSelecionadosNoMes)) {
        diasSelecionadosNoMes[bid] = 0;
      }
    });

    let totalSelecionados = 0;

    // Critério 2: CNH válida = categorias D, AD, E ou AE (whitelist do quadro BC)
    // Definido UMA vez fora do loop para não recriar o Set a cada dia
    const CNH_CATEGORIAS_VALIDAS = new Set(['D', 'AD', 'E', 'AE']);

    const temCnhDValida = (p?: Personnel) => {
      const categoria = (p?.cnh_category || '').toUpperCase().replace(/\s/g, '');
      if (!CNH_CATEGORIAS_VALIDAS.has(categoria)) return false;
      if (!p!.cnh_expiry_date) return true;
      return new Date(p!.cnh_expiry_date) >= hoje;
    };

    const temCveValido = (p?: Personnel) => {
      const ativo = ['SIM', 'ATIVO'].includes((p?.cve_active || '').toUpperCase());
      if (!ativo) return false;
      if (!p!.cve_expiry_date) return true;
      return new Date(p!.cve_expiry_date) >= hoje;
    };

    const temAmbosValidos = (p?: Personnel) => temCnhDValida(p) && temCveValido(p);

    // 6. Processar cada dia em ordem cronológica respeitando a capacidade de horas
    for (const dia of diasUnicos) {
      const intencoesDoDia = intencoes.filter(i => i.dia === dia);
      if (intencoesDoDia.length === 0) continue;

      // Capacidade máxima de horas para este dia específico
      const limiteHorasDia = excecoesMap.has(dia) ? excecoesMap.get(dia)! : horasPadraoDia;

      // Ordenar candidatos pelos 6 critérios
      const candidatosOrdenados = [...intencoesDoDia].sort((a, b) => {
        const bombA: Personnel = a.personnel;
        const bombB: Personnel = b.personnel;
        const bidA = String(a.bombeiro_id);
        const bidB = String(b.bombeiro_id);

        // ── CRITÉRIO 1: Menor número de dias já selecionados no mês ──
        const diasA = diasSelecionadosNoMes[bidA] ?? 0;
        const diasB = diasSelecionadosNoMes[bidB] ?? 0;
        if (diasA !== diasB) return diasA - diasB;

        // ── CRITÉRIO 2: CNH D/AD/E/AE válida E CVE válido simultaneamente ──
        const ambosA = temAmbosValidos(bombA);
        const ambosB = temAmbosValidos(bombB);
        if (ambosA !== ambosB) return ambosA ? -1 : 1;

        // ── CRITÉRIO 3: Graduação BC — MAIOR ordem = mais antigo = preferido ──
        // 10º grau (bc_graduacao_ordem=10) vem antes de 1º grau (bc_graduacao_ordem=1)
        // Bombeiros sem ordem (BM) ficam no final com valor 0
        const ordA = typeof bombA?.bc_graduacao_ordem === 'number' ? bombA.bc_graduacao_ordem : 0;
        const ordB = typeof bombB?.bc_graduacao_ordem === 'number' ? bombB.bc_graduacao_ordem : 0;
        if (ordA !== ordB) return ordB - ordA; // DECRESCENTE: maior ordem primeiro

        // ── CRITÉRIO 4: Solicitação de 24h ──
        const h24A = (a.total_horas ?? 0) >= 24;
        const h24B = (b.total_horas ?? 0) >= 24;
        if (h24A !== h24B) return h24A ? -1 : 1;

        // ── CRITÉRIO 5: Data de última promoção mais antiga ──
        const dtPromA = bombA?.data_ultima_promocao ? new Date(bombA.data_ultima_promocao).getTime() : Infinity;
        const dtPromB = bombB?.data_ultima_promocao ? new Date(bombB.data_ultima_promocao).getTime() : Infinity;
        if (dtPromA !== dtPromB) return dtPromA - dtPromB;

        // ── CRITÉRIO 6: Data de inclusão mais antiga ──
        const dtIncA = bombA?.data_inclusao ? new Date(bombA.data_inclusao).getTime() : Infinity;
        const dtIncB = bombB?.data_inclusao ? new Date(bombB.data_inclusao).getTime() : Infinity;
        return dtIncA - dtIncB;
      });

      // Snapshot dos dias ANTES de alocar (para que a descrição seja fiel ao estado do sort)
      const snapshotDias: Record<string, number> = { ...diasSelecionadosNoMes };

      // Alocar candidatos sem estourar o limite de horas do dia
      let horasAlocadas = 0;
      const selecionadosDoDia: typeof candidatosOrdenados = [];

      for (const cand of candidatosOrdenados) {
        const horasCand = cand.total_horas || 12;
        if (horasAlocadas + horasCand <= limiteHorasDia) {
          selecionadosDoDia.push(cand);
          horasAlocadas += horasCand;
          // Contabilizar para o ranking dinâmico do mês
          const bid = String(cand.bombeiro_id);
          diasSelecionadosNoMes[bid] = (diasSelecionadosNoMes[bid] ?? 0) + 1;
        }
      }

      // Gera a descrição do critério que efetivamente elegeu o bombeiro:
      // compara o selecionado com TODOS os outros candidatos do dia usando o
      // snapshot dos dias (antes da alocação), percorrendo os critérios em ordem
      // até encontrar o primeiro que o diferencia de pelo menos um concorrente.
      const gerarDescCriterio = (item: typeof candidatosOrdenados[0]): string => {
        const bomb: Personnel = item.personnel;
        const bid = String(item.bombeiro_id);
        const diasSel = snapshotDias[bid] ?? 0;

        const outros = candidatosOrdenados.filter(o => String(o.bombeiro_id) !== bid);
        if (outros.length === 0) return `Critério 1 — Único Candidato`;

        // Critério 1: Menor número de dias no mês
        const diasOutros = outros.map(o => snapshotDias[String(o.bombeiro_id)] ?? 0);
        if (diasOutros.some(d => d !== diasSel)) return `Critério 1 — Menos Dias no Mês`;

        // Critério 2: CNH D/AD/E/AE válida E CVE válido simultaneamente
        const ambosA = temAmbosValidos(bomb);
        if (outros.some(o => temAmbosValidos(o.personnel) !== ambosA)) return `Critério 2 — CNH e CVE Válidos`;

        // Critério 3: Graduação BC (maior ordem = mais antigo = preferido)
        const ordA = typeof bomb?.bc_graduacao_ordem === 'number' ? bomb.bc_graduacao_ordem : 0;
        if (outros.some(o => {
          const ordO = typeof o.personnel?.bc_graduacao_ordem === 'number' ? o.personnel.bc_graduacao_ordem : 0;
          return ordO !== ordA;
        })) return `Critério 3 — Graduação BC`;

        // Critério 4: Solicitação de 24h
        const h24A = (item.total_horas ?? 0) >= 24;
        if (outros.some(o => ((o.total_horas ?? 0) >= 24) !== h24A)) return `Critério 4 — Solicitação de 24h`;

        // Critério 5: Data de última promoção mais antiga
        const dtPromA = bomb?.data_ultima_promocao ? new Date(bomb.data_ultima_promocao).getTime() : Infinity;
        if (outros.some(o => {
          const dtO = o.personnel?.data_ultima_promocao ? new Date(o.personnel.data_ultima_promocao).getTime() : Infinity;
          return dtO !== dtPromA;
        })) return `Critério 5 — Data de Promoção`;

        // Critério 6: Data de inclusão mais antiga
        return `Critério 6 — Data de Inclusão`;
      };

      const registrosSelecionados = selecionadosDoDia.map((item, index) => {
        const desc = gerarDescCriterio(item);
        return {
          bombeiro_id: String(item.bombeiro_id),
          ciclo_id: item.ciclo_id,
          dia: item.dia,
          horario_inicio: item.horario_inicio,
          horario_fim: item.horario_fim,
          total_horas: item.total_horas,
          criterio_aplicado: desc,
          posicao_ranking: index + 1,
          origem: 'motor',
          notificado: false,
        };
      });

      if (registrosSelecionados.length > 0) {
        const { error: errInsSel } = await supabase
          .from('bc_selecionados')
          .insert(registrosSelecionados);

        if (errInsSel) throw errInsSel;
        totalSelecionados += registrosSelecionados.length;
      }
    }

    const { error: errStatus } = await supabase
      .from('bc_ciclos')
      .update({ status: 'processado' })
      .eq('mes_referencia', mesRef);
    if (errStatus) throw errStatus;

    return { processados: totalSelecionados, diasComEscala: diasUnicos.length };
  },

  /**
   * MÉTODOS DE GESTÃO DE VAGAS / CAPACIDADE DIÁRIA
   */
  obterConfigVagas: async (mesRef: string): Promise<{ horasPadraoDia: number; excecoes: Record<string, number> }> => {
    let horasPadraoDia = 36;

    // Verificar se há salvo em localStorage primeiro como fallback rápido
    try {
      const cached = localStorage.getItem(`bc_horas_padrao_${mesRef}`);
      if (cached && !isNaN(Number(cached))) {
        horasPadraoDia = Number(cached);
      }
    } catch { /* cache local indisponível */ }

    try {
      const { data: ciclo } = await supabase
        .from('bc_ciclos')
        .select('*')
        .eq('mes_referencia', mesRef)
        .maybeSingle();

      if (ciclo && (ciclo as any).horas_padrao_dia !== undefined && (ciclo as any).horas_padrao_dia !== null) {
        horasPadraoDia = Number((ciclo as any).horas_padrao_dia) || horasPadraoDia;
      }
    } catch (e) {
      console.warn('Coluna horas_padrao_dia ainda não migrada na tabela bc_ciclos:', e);
    }

    const { data: excecoes } = await supabase
      .from('bc_config_vagas')
      .select('*')
      .eq('mes_referencia', mesRef);

    const mapExcecoes: Record<string, number> = {};
    (excecoes || []).forEach(e => {
      mapExcecoes[e.dia] = e.horas_disponiveis;
    });

    return {
      horasPadraoDia,
      excecoes: mapExcecoes,
    };
  },

  salvarConfigVagas: async (
    mesRef: string,
    horasPadraoDia: number,
    excecoes: Record<string, number>
  ) => {
    // 0. Salvar em localStorage para persistência garantida no frontend
    try {
      localStorage.setItem(`bc_horas_padrao_${mesRef}`, String(horasPadraoDia));
    } catch { /* cache local indisponível */ }

    // 1. Garantir que o ciclo exista
    const cicloObj = await bcEscalaService.obterOuCriarCiclo(mesRef);

    // 2. Atualizar horas padrão no ciclo (com tolerância se a coluna ainda não tiver sido criada no DB remoto)
    try {
      const { error: errCiclo } = await supabase
        .from('bc_ciclos')
        .update({ horas_padrao_dia: horasPadraoDia })
        .eq('id', cicloObj.id);

      if (errCiclo && !errCiclo.message?.includes('horas_padrao_dia')) {
        console.warn('Aviso ao atualizar horas_padrao_dia no Supabase:', errCiclo.message);
      }
    } catch (e: any) {
      console.warn('Alerta: Coluna horas_padrao_dia pendente de execução de migration no banco remoto Supabase.', e);
    }

    // 3. Limpar exceções anteriores do mês
    await supabase
      .from('bc_config_vagas')
      .delete()
      .eq('mes_referencia', mesRef);

    // 4. Inserir novas exceções
    const records = Object.entries(excecoes).map(([dia, horas]) => ({
      ciclo_id: cicloObj.id,
      mes_referencia: mesRef,
      dia,
      horas_disponiveis: horas,
    }));

    if (records.length > 0) {
      const { error } = await supabase
        .from('bc_config_vagas')
        .insert(records);

      if (error) throw error;
    }
  },

  /**
   * BLOCO 2-EXTRA — Gerar Ciclo de Teste manualmente
   * Cria um ciclo com status 'aberto' e datas de hoje + 5 dias,
   * gerando tokens em bc_access_tokens para todos os BCs ativos.
   * NÃO cria intenções placeholder em bc_intencoes.
   */
  gerarCicloTeste: async (mesRef: string): Promise<{
    ciclo: BcCiclo;
    tokensGerados: number;
    links: Array<{ bombeiro: Personnel; token: string; link: string }>;
  }> => {
    // Limpar tokens de teste anteriores
    const { data: cicloAnt } = await supabase
      .from('bc_ciclos')
      .select('id')
      .eq('mes_referencia', mesRef)
      .maybeSingle();

    if (cicloAnt) {
      await supabase.from('bc_access_tokens').delete().eq('ciclo_id', cicloAnt.id);
      await supabase.from('bc_ciclos').delete().eq('id', cicloAnt.id);
    }

    const hoje = new Date();
    const encerramento = new Date(hoje);
    encerramento.setDate(encerramento.getDate() + 5);

    const { data: novoCiclo, error: errCiclo } = await supabase
      .from('bc_ciclos')
      .insert({
        mes_referencia:    mesRef,
        data_abertura:     hoje.toISOString(),
        data_encerramento: encerramento.toISOString(),
        status:            'aberto',
      })
      .select()
      .single();

    if (errCiclo || !novoCiclo) throw errCiclo || new Error('Falha ao criar ciclo de teste.');

    // Buscar BCs ativos
    const { data: bcsBrutos, error: errBcs } = await supabase
      .from('personnel')
      .select('*')
      .eq('status', 'Ativo');

    if (errBcs) throw errBcs;

    let bcs = (bcsBrutos || []).filter(b => b.type === 'BC');
    if (bcs.length === 0) {
      bcs = (bcsBrutos || []).slice(0, 10);
    }

    const origin = window.location.origin;

    const linksList: Array<{ bombeiro: Personnel; token: string; link: string }> = [];

    for (const bc of bcs || []) {
      const token = bcEscalaService.gerarToken();

      // Inserir em bc_access_tokens (sem criar intenção placeholder)
      await supabase.from('bc_access_tokens').insert({
        ciclo_id:      novoCiclo.id,
        bombeiro_id:   bc.id,
        mes_referencia: mesRef,
        token_hash: await sha256HexBc(token),
        expires_at: expiracaoTokenBc(mesRef),
      });

      linksList.push({
        bombeiro: bc as Personnel,
        token,
        link: `${origin}/bc-intencao?token=${token}`,
      });
    }

    return {
      ciclo:         novoCiclo as BcCiclo,
      tokensGerados: linksList.length,
      links:         linksList,
    };
  },

  /**
   * BLOCO 7 — Painel de Revisão para o Gestor
   */
  buscarDadosPainelGestor: async (mesRef: string) => {
    // Buscar ciclo
    const { data: ciclo } = await supabase
      .from('bc_ciclos')
      .select('*')
      .eq('mes_referencia', mesRef)
      .maybeSingle();

    // Buscar todos os bombeiros do efetivo (para não perder bombeiros cujo type possa variar)
    const { data: todosMilitares } = await supabase
      .from('personnel')
      .select('*')
      .order('name');

    const bcsAtivos = (todosMilitares || []).filter(p => p.type === 'BC' && p.status === 'Ativo');

    // Buscar intenções do mês
    const { data: intencoesBrutas } = await supabase
      .from('bc_intencoes')
      .select('*')
      .eq('mes_referencia', mesRef);

    // Buscar selecionados
    const { data: selecionadosBrutos } = await supabase
      .from('bc_selecionados')
      .select('*')
      .order('dia')
      .order('posicao_ranking');

    const personnelMap = new Map<string, Personnel>();
    (todosMilitares || []).forEach(p => {
      personnelMap.set(String(p.id), p);
    });

    const intencoes = (intencoesBrutas || []).map(i => ({
      ...i,
      personnel: personnelMap.get(String(i.bombeiro_id)),
    }));

    const selecionadosMes = (selecionadosBrutos || [])
      .filter(s => s.dia.startsWith(mesRef))
      .map(s => ({
        ...s,
        personnel: personnelMap.get(String(s.bombeiro_id)),
      }));

    return {
      ciclo: ciclo as BcCiclo | null,
      bcsAtivos: (bcsAtivos || []) as Personnel[],
      intencoes: intencoes as BcIntencao[],
      selecionados: selecionadosMes as (BcSelecionado & { personnel?: Personnel })[],
    };
  },

  /**
   * BLOCO 7 — Ações Manuais do Gestor
   */
  substituirBombeiro: async (
    selecionadoId: string,
    novoBombeiroId: number,
    motivo: string
  ) => {
    const { data: atual } = await supabase
      .from('bc_selecionados')
      .select('*')
      .eq('id', selecionadoId)
      .single();

    if (!atual) throw new Error('Registro não encontrado');

    const { error } = await supabase
      .from('bc_selecionados')
      .update({
        bombeiro_id: String(novoBombeiroId),
        criterio_aplicado: `Substituição Manual Gestor: ${motivo}`,
        substituido_por_gestor: true,
        motivo_substituicao: motivo,
      })
      .eq('id', selecionadoId);

    if (error) throw error;
  },

  adicionarExcecaoBombeiro: async (
    dia: string,
    bombeiroId: number,
    horarioInicio: string,
    horarioFim: string
  ) => {
    const v = bcEscalaService.validarHoras(horarioInicio, horarioFim);
    if (!v.valido) throw new Error(v.mensagem);

    const mesRef = dia.substring(0, 7);
    const { data: ciclo } = await supabase
      .from('bc_ciclos')
      .select('id')
      .eq('mes_referencia', mesRef)
      .maybeSingle();

    const record = {
      bombeiro_id: String(bombeiroId),
      ciclo_id: ciclo?.id || null,
      dia,
      horario_inicio: horarioInicio,
      horario_fim: horarioFim,
      total_horas: v.totalHoras,
      criterio_aplicado: 'Inserção Manual Gestor (Exceção)',
      posicao_ranking: 99,
      origem: 'excecao_manual',
      motivo_excecao: 'Inserção Manual Gestor (Exceção)',
      notificado: false,
      substituido_por_gestor: true,
    };

    const { error } = await supabase
      .from('bc_selecionados')
      .insert(record);

    if (error) throw error;
  },

  removerSelecionado: async (selecionadoId: string) => {
    const { error } = await supabase
      .from('bc_selecionados')
      .delete()
      .eq('id', selecionadoId);

    if (error) throw error;
  },

  /**
   * BLOCO 7 & 8 — Publicar Escala & Disparar Notificações WhatsApp
   * Alias publicarEscalaDefinitiva mantido para compatibilidade retroativa.
   */
  publicarEscalaDefinitiva: async (mesRef: string, orgInfo?: OrgEmailInfo): Promise<{ publicadas: number }> =>
    bcEscalaService.publicarEscala(mesRef, orgInfo),

  publicarEscala: async (mesRef: string, orgInfo?: OrgEmailInfo): Promise<{ publicadas: number; emailsEnviados: number; jaPublicado?: boolean }> => {
    // 1. Buscar selecionados do mês (a marcação 'publicado' ocorre só após gravar as escalas)
    const { data: selecionados, error: errSel } = await supabase
      .from('bc_selecionados')
      .select('*')
      .order('dia');
    if (errSel) throw errSel;

    const selecionadosMes = (selecionados || []).filter(s => s.dia.startsWith(mesRef));

    if (selecionadosMes.length === 0) {
      return { publicadas: 0, emailsEnviados: 0 };
    }

    // Trava anti-repetição (RPC 20261251): reivindica o ciclo ANTES de
    // qualquer efeito. Ja publicado/em andamento = não repete nada.
    const { data: claimRes, error: claimErr } = await supabase.rpc('reivindicar_publicacao_bc', { p_mes_referencia: mesRef });
    if (claimErr) throw claimErr;
    const claim = claimRes as string;
    if (claim === 'ja_publicado') {
      return { publicadas: 0, emailsEnviados: 0, jaPublicado: true };
    }
    if (claim === 'em_andamento') {
      throw new Error('A publicação deste ciclo já está em andamento. Aguarde concluir e tente novamente.');
    }
    const reivindicado = claim === 'reivindicado';

    // 3. Inserir ou atualizar na tabela `escalas` do sistema para cada dia
    // Buscar todos os IDs de bombeiros com tipo = 'BC' para fazer reconciliação limpa
    const { data: todosBCs, error: errTodosBCs } = await supabase
      .from('personnel')
      .select('id')
      .eq('type', 'BC');
    if (errTodosBCs) throw errTodosBCs;
    const todosBcIds = new Set((todosBCs || []).map(b => Number(b.id)));

    // Agrupar selecionados por dia
    const porDia: Record<string, number[]> = {};
    selecionadosMes.forEach(s => {
      if (!porDia[s.dia]) porDia[s.dia] = [];
      const numId = Number(s.bombeiro_id);
      if (!isNaN(numId) && !porDia[s.dia].includes(numId)) {
        porDia[s.dia].push(numId);
      }
    });

    try {
    for (const [dia, militarIds] of Object.entries(porDia)) {
      const { data: escalaExistente, error: errEscExist } = await supabase
        .from('escalas')
        .select('*')
        .eq('data', dia)
        .maybeSingle();
      if (errEscExist) throw errEscExist;

      if (escalaExistente) {
        // Reconciliação limpa: preserva os militares que NÃO são BC (ex: militares estaduais BM)
        // e substitui o contingente BC exatamente pelos BCs selecionados para o dia
        const efetivoBM = (escalaExistente.militares || []).filter((id: number) => !todosBcIds.has(Number(id)));
        const novosMils = Array.from(new Set([...efetivoBM, ...militarIds]));

        const { error: updEscErr } = await supabase
          .from('escalas')
          .update({ militares: novosMils, updated_at: new Date().toISOString() })
          .eq('id', escalaExistente.id);
        if (updEscErr) throw updEscErr;
      } else {
        const { error: insEscErr } = await supabase
          .from('escalas')
          .insert({
            data: dia,
            equipe: 'BC',
            militares: militarIds,
            shift_type: '12x36',
          });
        if (insEscErr) throw insEscErr;
      }
    }
    } catch (escErr) {
      // Falha ao gravar as escalas: devolve o ciclo p/ 'processado' e libera
      // nova tentativa (a trava não fica presa em 'publicando').
      if (reivindicado) {
        try {
          await supabase.rpc('liberar_publicacao_bc', { p_mes_referencia: mesRef, p_novo_status: 'processado' });
        } catch { /* best-effort: trava vence sozinha na proxima abertura do ciclo */ }
      }
      throw escErr;
    }

    // Trava liberada como 'publicado' DEPOIS de gravar as escalas e ANTES dos
    // e-mails: repetir a publicação não reenvia nada (RPC 20261251).
    if (reivindicado) {
      const { error: libErr } = await supabase.rpc('liberar_publicacao_bc', { p_mes_referencia: mesRef, p_novo_status: 'publicado' });
      if (libErr) throw libErr;
    } else {
      const { error: errStatusPub } = await supabase
        .from('bc_ciclos')
        .update({ status: 'publicado' })
        .eq('mes_referencia', mesRef);
      if (errStatusPub) throw errStatusPub;
    }

    // 4. Agrupar selecionados por bombeiro e disparar notificação por e-mail com as datas e link do calendário
    let emailsEnviados = 0;
    const militaresNotificados = new Set<number>();
    try {
      // P0/F4-01: e-mail via Edge apps-script-proxy (URL/segredo só no servidor).
      const baseUrl = window.location.origin;
      const identidadeOrg = resolverIdentidadeEmailOrg(orgInfo);
      const { nomeOrg, nomeEstacao, assinatura, orgQuery, senderName } = identidadeOrg;
      const linkPublico = `${baseUrl}/escala-publica?mes=${mesRef}${orgQuery}`;

      // Buscar dados de contato dos bombeiros
      const { data: personnelList } = await supabase
        .from('personnel')
        .select('id, name, war_name, email');

      const militarMap = new Map<number, { name: string; war_name: string; email: string }>();
      (personnelList || []).forEach(p => militarMap.set(p.id, p));

      // Agrupar dias por militar
      const diasPorMilitar: Record<number, string[]> = {};
      selecionadosMes.forEach(s => {
        const mId = Number(s.bombeiro_id);
        if (!isNaN(mId)) {
          if (!diasPorMilitar[mId]) diasPorMilitar[mId] = [];
          if (!diasPorMilitar[mId].includes(s.dia)) {
            diasPorMilitar[mId].push(s.dia);
          }
        }
      });

      // Formatar mês para cabeçalho
      const [anoStr, mesStr] = mesRef.split('-');
      const nomesMeses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
      const mesExtenso = `${nomesMeses[parseInt(mesStr, 10) - 1] || mesStr}/${anoStr}`;

      for (const [mIdStr, dias] of Object.entries(diasPorMilitar)) {
        const mId = Number(mIdStr);
        const militar = militarMap.get(mId);

        if (!militar || !militar.email) continue;

        // Ordenar os dias em ordem cronológica
        const diasOrdenados = dias.sort();
        const diasFormatadosTexto = diasOrdenados.map(d => {
          const partes = d.split('-');
          return partes.length === 3 ? `${partes[2]}/${partes[1]}` : d;
        });

        const nomeExibicao = militar.war_name || militar.name.split(' ')[0];

        const subject = `🚒 Escala Publicada - ${nomeOrg} (${mesExtenso})`;
        const body = `Olá, ${nomeExibicao}!

Você foi escalado para o serviço operacional do ${nomeOrg} no mês de ${mesExtenso}.

📅 SEUS DIAS DE ESCALA:
${diasFormatadosTexto.map(d => `• ${d}`).join('\n')}

Para visualizar o calendário completo da escala oficial e consultar todas as equipes e horários, acesse:
${linkPublico}

Atenciosamente,
${assinatura}`;

        const htmlBody = `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
            <div style="background-color: #991b1b; padding: 15px; border-radius: 8px; text-align: center; color: white;">
              <h2 style="margin: 0; font-size: 20px;">${nomeOrg.toUpperCase()}</h2>
              <p style="margin: 4px 0 0 0; font-size: 13px; opacity: 0.9;">${nomeEstacao ? `${nomeEstacao} - ` : ''}Notificação de Escala Operacional</p>
            </div>
            <div style="padding: 20px 10px; color: #1e293b;">
              <p style="font-size: 16px;">Olá, <strong>${nomeExibicao}</strong>!</p>
              <p style="font-size: 14px; line-height: 1.5;">A escala oficial para o mês de <strong>${mesExtenso}</strong> foi publicada e você foi escalado para os seguintes plantões:</p>
              <div style="background-color: #f8fafc; border-left: 4px solid #dc2626; padding: 12px 16px; margin: 15px 0; border-radius: 4px;">
                <p style="margin: 0 0 8px 0; font-weight: bold; font-size: 14px; color: #991b1b;">📅 Seus Dias de Serviço:</p>
                <ul style="margin: 0; padding-left: 20px; font-size: 15px; font-weight: 600; color: #334155;">
                  ${diasFormatadosTexto.map(d => `<li style="margin-bottom: 4px;">${d}</li>`).join('')}
                </ul>
              </div>
              <p style="font-size: 14px; line-height: 1.5;">Você pode consultar o calendário completo de serviço e acompanhar todas as guarnições pelo link abaixo:</p>
              <div style="text-align: center; margin: 25px 0;">
                <a href="${linkPublico}" style="background-color: #dc2626; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 14px; display: inline-block;">
                  📅 Ver Calendário da Escala Completa
                </a>
              </div>
              <p style="font-size: 12px; color: #64748b; margin-top: 25px; border-top: 1px solid #e2e8f0; padding-top: 15px;">
                Link direto: <a href="${linkPublico}" style="color: #dc2626;">${linkPublico}</a>
              </p>
            </div>
          </div>
        `;

        try {
          const { data: mailData, error: mailError } = await supabase.functions.invoke('apps-script-proxy', {
            body: {
              action: 'sendEmail',
              recipient: militar.email,
              senderName,
              subject,
              body,
              htmlBody,
            },
          });
          if (!mailError && mailData?.success) {
            emailsEnviados++;
            militaresNotificados.add(mId);
          } else {
            console.warn(`Falha ao enviar e-mail para ${militar.email}:`, mailError?.message || mailData?.error || 'resposta sem success');
          }
        } catch (mailErr) {
          console.warn(`Falha ao disparar webhook para ${militar.email}:`, mailErr);
        }
      }
    } catch (e) {
      console.error('Erro ao processar notificações por e-mail:', e);
    }

    // 5. Marcar como notificado apenas os selecionados cujo e-mail foi confirmado
    const idsSel = selecionadosMes
      .filter(s => militaresNotificados.has(Number(s.bombeiro_id)))
      .map(s => s.id);
    if (idsSel.length > 0) {
      const { error: errNotif } = await supabase
        .from('bc_selecionados')
        .update({ notificado: true })
        .in('id', idsSel);
      if (errNotif) throw errNotif;
    }

    return { publicadas: selecionadosMes.length, emailsEnviados };
  }
};

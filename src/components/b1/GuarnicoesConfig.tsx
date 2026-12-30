import { useState, useEffect } from 'react';
import { supabase } from '../../services/supabase';
import { ModalEdicao } from '../shared/ModalEdicao';
import { ActionButton } from '../ui/Icons';
import { PersonnelSelect } from '../shared/PersonnelSelect';
import { useAuth } from '../../context/AuthContext';
import { toast } from 'sonner';
import { mapNomeToCodigo } from '../../utils/escalaProjection';


interface Militar {
  id: number;
  nome_completo: string;
  nome_guerra: string;
  posto_graduacao: string;
}

interface Guarnicao {
  id: string;
  nome: string;
  codigo: string; // 'A', 'B', 'C', 'D'
  membros: Militar[];
}

const CORES: Record<string, { bg: string; text: string; hex: string }> = {
  A: { bg: 'bg-green-600', text: 'text-green-700', hex: '#16a34a' }, // VERDE
  B: { bg: 'bg-blue-600', text: 'text-blue-700', hex: '#2563eb' },   // AZUL
  C: { bg: 'bg-yellow-500', text: 'text-yellow-700', hex: '#ca8a04' },// AMARELO
  D: { bg: 'bg-red-600', text: 'text-red-700', hex: '#dc2626' },    // VERMELHO
};

export function GuarnicoesConfig({ onDataChange }: { onDataChange?: (totalGuarnicoes: number, totalMembros: number) => void }) {
  const { organization } = useAuth();
  const [guarnicoes, setGuarnicoes] = useState<Guarnicao[]>([]);
  const [militaresDisponiveis, setMilitares] = useState<Militar[]>([]);
  const [carregando, setCarregando] = useState(true);

  // Modal de edição para mover militar
  const [militarTransferindo, setMilitarTransferindo] = useState<{ militar: Militar; guarnicaoOrigemId: string } | null>(null);
  const [guarnicaoDestinoId, setGuarnicaoDestinoId] = useState<string>('');
  const [salvandoTransferencia, setSalvandoTransferencia] = useState(false);
  const [erroTransferencia, setErroTransferencia] = useState<string | null>(null);

  useEffect(() => {
    carregarDados();
  }, []);

  async function carregarDados() {
    setCarregando(true);
    try {
      const [gRes, mRes] = await Promise.all([
        supabase
          .from('guarnicoes')
          .select('id, nome, data_ancora, guarnicao_membros( militar_id )')
          .order('nome'),
        supabase
          .from('personnel')
          .select('id, name, war_name, rank, graduation')
          .eq('status', 'Ativo')
          .order('name'),
      ]);

      if (gRes.error) {
        console.error('Supabase gError:', gRes.error);
        toast.error('Erro ao carregar guarnições: ' + gRes.error.message);
        onDataChange?.(0, 0);
        return;
      }
      if (mRes.error) {
        console.error('Supabase mError:', mRes.error);
        toast.error('Erro ao carregar efetivo ativo: ' + mRes.error.message);
      }

      const porId = new Map<number, any>((mRes.data || []).map((p: any) => [Number(p.id), p]));
      let guarnicoesList = gRes.data || [];
      if (guarnicoesList.length === 0 && organization?.id) {
        const base = new Date();
        const datasAncora = [0, 1, 2, 3].map(offset => {
          const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        });
        const defaultGuarnicoes = [
          { nome: 'Guarnição A', cor: 'green', cor_hex: '#16a34a', data_ancora: datasAncora[0], organization_id: organization.id },
          { nome: 'Guarnição B', cor: 'blue', cor_hex: '#2563eb', data_ancora: datasAncora[1], organization_id: organization.id },
          { nome: 'Guarnição C', cor: 'yellow', cor_hex: '#ca8a04', data_ancora: datasAncora[2], organization_id: organization.id },
          { nome: 'Guarnição D', cor: 'red', cor_hex: '#dc2626', data_ancora: datasAncora[3], organization_id: organization.id },
        ];
        const { data: insertedG, error: insErr } = await supabase
          .from('guarnicoes')
          .insert(defaultGuarnicoes)
          .select('id, nome, data_ancora');
        if (insErr) {
          console.error('Erro ao criar guarnições padrão:', insErr);
          toast.error('Erro ao criar guarnições padrão: ' + insErr.message);
        } else if (insertedG) {
          guarnicoesList = insertedG.map((g: any) => ({ ...g, guarnicao_membros: [] }));
        }
      }

      const formatadas: Guarnicao[] = guarnicoesList
        .map((g: any) => {
          const codigo = mapNomeToCodigo(g.nome);
          if (!codigo) return null;
          return {
            id: g.id,
            nome: g.nome,
            codigo,
            membros: (g.guarnicao_membros || [])
              .map((m: any) => porId.get(Number(m.militar_id)))
              .filter(Boolean)
              .map((p: any) => ({
                id: p.id,
                nome_completo: p.name,
                nome_guerra: p.war_name,
                posto_graduacao: p.graduation || p.rank
              })),
          } as Guarnicao;
        })
        .filter((g): g is Guarnicao => g !== null)
        .sort((a, b) => a.codigo.localeCompare(b.codigo));

      setGuarnicoes(formatadas);
      if (onDataChange) {
        const totalMembers = formatadas.reduce((acc, g) => acc + g.membros.length, 0);
        onDataChange(formatadas.length, totalMembers);
      }
      setMilitares((mRes.data || []).map((p: any) => ({
        id: p.id,
        nome_completo: p.name,
        nome_guerra: p.war_name,
        posto_graduacao: p.graduation || p.rank
      })));
    } finally {
      setCarregando(false);
    }
  }

  async function adicionarMilitar(guarnicaoId: string, militarId: number) {
    const jaEscalado = guarnicoes.some(g =>
      g.membros.some(m => m.id === militarId)
    );

    if (jaEscalado) {
      toast.error('Este militar já pertence a uma guarnição. Remova-o primeiro antes de transferir.');
      return;
    }

    const { error } = await supabase
      .from('guarnicao_membros')
      .insert({
        guarnicao_id: guarnicaoId,
        militar_id: militarId
      });

    if (!error) carregarDados();
    else {
      console.error(error);
      toast.error('Erro ao adicionar militar à guarnição: ' + error.message);
    }
  }

  async function removerMilitar(guarnicaoId: string, militarId: number) {
    const confirmou = window.confirm('Remover este militar da guarnição?');
    if (!confirmou) return;

    const { error } = await supabase
      .from('guarnicao_membros')
      .delete()
      .eq('guarnicao_id', guarnicaoId)
      .eq('militar_id', militarId);

    if (!error) carregarDados();
    else {
      console.error(error);
      toast.error('Erro ao remover militar da guarnição: ' + error.message);
    }
  }

  async function handleSalvarTransferencia() {
    if (!militarTransferindo || !guarnicaoDestinoId) return;
    setSalvandoTransferencia(true);
    setErroTransferencia(null);

    try {
      // 1. Remova da guarnição atual
      const { error: errorDel } = await supabase
        .from('guarnicao_membros')
        .delete()
        .eq('guarnicao_id', militarTransferindo.guarnicaoOrigemId)
        .eq('militar_id', militarTransferindo.militar.id);

      if (errorDel) throw errorDel;

      // 2. Insira na nova guarnição (se selecionada)
      if (guarnicaoDestinoId !== 'none') {
        const { error: errorIns } = await supabase
          .from('guarnicao_membros')
          .insert({
            guarnicao_id: guarnicaoDestinoId,
            militar_id: militarTransferindo.militar.id
          });
        if (errorIns) throw errorIns;
      }

      setMilitarTransferindo(null);
      setGuarnicaoDestinoId('');
      carregarDados();
    } catch (err: any) {
      setErroTransferencia(err.message || 'Erro ao transferir militar');
    } finally {
      setSalvandoTransferencia(false);
    }
  }

  function getMilitaresLivres() {
    const idsEscalados = guarnicoes.flatMap(g => g.membros.map(m => m.id));
    return militaresDisponiveis.filter(m => !idsEscalados.includes(m.id));
  }

  if (carregando) return <div className="p-4 text-center">Carregando guarnições...</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px]">groups</span>
          Configurar Guarnições
        </h3>
        {getMilitaresLivres().length > 0 && (
          <span className="text-sm text-amber-600 bg-amber-50 px-3 py-1 rounded-full border border-amber-200">
            ⚠️ {getMilitaresLivres().length} militar(es) sem guarnição
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {guarnicoes.map(guarnicao => (
          <div key={guarnicao.id} className="border rounded-lg overflow-hidden bg-white">
            <div className="p-3 text-white font-bold text-sm flex items-center justify-between"
              style={{ backgroundColor: CORES[guarnicao.codigo]?.hex || '#16a34a' }}>
              <span>Guarnição {guarnicao.codigo}</span>
              <span className="text-xs opacity-75 bg-white/20 px-2 py-0.5 rounded-full">
                {guarnicao.membros.length} mil.
              </span>
            </div>

            <div className="p-2 min-h-[120px] bg-white">
              {guarnicao.membros.length === 0 ? (
                <p className="text-xs text-gray-400 text-center mt-4">Nenhum militar</p>
              ) : (
                guarnicao.membros.map(m => (
                  <div key={m.id} className="flex items-center justify-between py-1 px-2 hover:bg-gray-50 rounded text-xs">
                    <span className="truncate">
                      <span className="text-gray-400 mr-1">{m.posto_graduacao}</span>
                      {m.nome_guerra || m.nome_completo.split(' ')[0]}
                    </span>
                    <div className="flex items-center gap-1">
                      <ActionButton
                        variant="alteration"
                        size="sm"
                        onClick={() => {
                          setMilitarTransferindo({ militar: m, guarnicaoOrigemId: guarnicao.id });
                          setGuarnicaoDestinoId(guarnicao.id);
                          setErroTransferencia(null);
                        }}
                        title="Alterar/Mover Guarnição"
                      />
                      <button
                        onClick={() => removerMilitar(guarnicao.id, m.id)}
                        className="text-red-400 hover:text-red-600 flex-shrink-0 flex items-center justify-center p-1 rounded hover:bg-red-50"
                        title="Remover da guarnição"
                      >
                        <span className="material-symbols-outlined text-[14px]">close</span>
                      </button>
                    </div>

                  </div>
                ))
              )}
            </div>

            <div className="p-2 border-t bg-gray-50">
              <PersonnelSelect
                personnelList={getMilitaresLivres().map(m => ({
                  id: m.id,
                  name: m.nome_completo,
                  war_name: m.nome_guerra,
                  rank: m.posto_graduacao,
                  graduation: m.posto_graduacao,
                } as any))}
                value=""
                onChange={val => {
                  if (val) {
                    adicionarMilitar(guarnicao.id, Number(val));
                  }
                }}
                placeholder="+ Adicionar militar..."
                size="sm"
                allowEmpty={false}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-800">
        <strong>Legenda de cores:</strong>
        {guarnicoes.map(g => (
          <span key={g.id} className="inline-flex items-center gap-1 ml-3">
            <span className="w-3 h-3 rounded-full inline-block" style={{ backgroundColor: CORES[g.codigo]?.hex }} />
            Guarnição {g.codigo}
          </span>
        ))}
      </div>

      {/* Modal de Edição de Guarnição de Militar */}
      <ModalEdicao
        titulo={`Mover Guarnição: ${militarTransferindo?.militar.posto_graduacao || ''} ${militarTransferindo?.militar.nome_guerra || militarTransferindo?.militar.nome_completo || ''}`}
        aberto={!!militarTransferindo}
        salvando={salvandoTransferencia}
        erro={erroTransferencia}
        onSalvar={handleSalvarTransferencia}
        onCancelar={() => setMilitarTransferindo(null)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '6px', color: '#64748b' }}>
              Selecione a nova Guarnição
            </label>
            <select
              value={guarnicaoDestinoId}
              onChange={e => setGuarnicaoDestinoId(e.target.value)}
              style={{
                width: '100%',
                padding: '10px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                fontSize: '14px',
                backgroundColor: 'white'
              }}
            >
              {guarnicoes.map(g => (
                <option key={g.id} value={g.id}>
                  Guarnição {g.codigo} ({g.nome})
                </option>
              ))}
              <option value="none">Nenhuma (Remover de Guarnições)</option>
            </select>
          </div>
        </div>
      </ModalEdicao>
    </div>
  );
}

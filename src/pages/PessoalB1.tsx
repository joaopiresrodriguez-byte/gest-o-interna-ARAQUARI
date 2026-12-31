import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ATIVIDADES_B4, getAtividadeMeta } from '../config/atividadesB4';
import { toast } from 'sonner';
import { Personnel, DocumentB1, Vacation, AlertItem, RankHistory, ServiceSwap, DisciplinaryRecord, SigrhExport, Escala, B1Course, EpiDelivery, InternalNotification, BcSelecionado } from '../services/types';
import { PersonnelService } from '../services/personnelService';
import { supabase } from '../services/supabase';
import { formatLocalDate, parseLocalDate } from '../utils/dateUtils';
import { useEdicao } from '../hooks/useEdicao';
import { ModalEdicao } from '../components/shared/ModalEdicao';
import { ActionButton, EmptyState } from '../components/ui';


import { ScaleAdjustmentService } from '../services/scaleAdjustmentService';
import { ResolvedLink } from '../components/shared/ResolvedMedia';
import { ScaleReportingService } from '../services/scaleReportingService';
import { aggregateEscalasByDate, projetarEscalaMes } from '../utils/escalaProjection';
import AlertsDashboard from '../components/b1/AlertsDashboard';
import DisciplinarySection from '../components/b1/DisciplinarySection';
import PersonnelProfile from '../components/b1/PersonnelProfile';
import ExportSection from '../components/b1/ExportSection';
import CursosB1 from '../components/b1/CursosB1';
import NotificacoesB1 from '../components/b1/NotificacoesB1';
import ScaleConfigPanel from '../components/b1/ScaleConfigPanel';
import ScaleCalendar from '../components/b1/ScaleCalendar';
import PainelAfastamentos from '../components/b1/PainelAfastamentos';
import RankingAcesso from '../components/b1/RankingAcesso';
import PainelDinossauros from '../components/b1/PainelDinossauros';
import ModalCadastroMilitar, { BC_RANKS_CONFIG } from '../components/b1/ModalCadastroMilitar';
import ModalEdicaoFerias from '../components/b1/ModalEdicaoFerias';
import { SecaoAlteracoesEscala } from '../components/b1/SecaoAlteracoesEscala';
import { PainelRevisaoEscalaBC } from '../components/b1/PainelRevisaoEscalaBC';
import { PersonnelSelect } from '../components/shared/PersonnelSelect';
import { useAuth } from '../context/AuthContext';

type Tab = 'EFETIVO' | 'CADASTRO' | 'ESCALA' | 'BC_ESCALA' | 'FERIAS' | 'DISCIPLINA' | 'PERFIL' | 'EXTRATOS' | 'DOCUMENTOS' | 'CURSOS' | 'DASHBOARD';

const tabIcons: Record<Tab, string> = { EFETIVO: 'groups', CADASTRO: 'person_add', ESCALA: 'calendar_month', BC_ESCALA: 'volunteer_activism', FERIAS: 'beach_access', DISCIPLINA: 'gavel', PERFIL: 'badge', EXTRATOS: 'upload_file', DOCUMENTOS: 'folder', CURSOS: 'school', DASHBOARD: 'dashboard' };


const RANKS_BM = ['Sd', 'Cb', '3º Sgt', '2º Sgt', '1º Sgt', 'Sub Ten', 'Asp Of', '2º Ten', '1º Ten', 'Cap', 'Maj', 'Ten Cel', 'Cel'];
// Mapa de posição hierárquica (0 = mais antigo/alto, índice cresce para mais novo)
const RANK_ORDEM: Record<string, number> = Object.fromEntries(
  [...RANKS_BM].reverse().map((r, i) => [r, i])
);
const STATUS_OPTIONS = ['Ativo', 'Férias', 'Licença', 'Afastado', 'Cedido'];
const LEAVE_TYPES = [{ value: 'ferias', label: 'Férias' }, { value: 'desconto_ferias', label: 'Desconto de Férias' }, { value: 'licenca_medica', label: 'Licença Médica' }, { value: 'licenca_especial', label: 'Licença Especial' }, { value: 'afastamento', label: 'Afastamento' }, { value: 'cedido', label: 'Cedido' }, { value: 'outros', label: 'Outros' }];

const formatCpf = (value: string): string => {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  return digits
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
};


const validateCpf = (cpf: string): boolean => {
  const cleaned = cpf.replace(/\D/g, '');
  if (cleaned.length !== 11 || /^(\d)\1+$/.test(cleaned)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += parseInt(cleaned[i]) * (10 - i);
  let d1 = 11 - (sum % 11);
  if (d1 >= 10) d1 = 0;
  if (parseInt(cleaned[9]) !== d1) return false;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += parseInt(cleaned[i]) * (11 - i);
  let d2 = 11 - (sum % 11);
  if (d2 >= 10) d2 = 0;
  return parseInt(cleaned[10]) === d2;
};

const calcExpiry = (issueDate: string, years: number): string => {
  const d = new Date(issueDate);
  d.setFullYear(d.getFullYear() + years);
  return d.toISOString().split('T')[0];
};


const emptyForm = (): Partial<Personnel> => ({
  name: '', war_name: '', rank: 'Sd', role: '', status: 'Ativo' as const, type: 'BM' as const,
  address: '', email: '', birth_date: '', phone: '', blood_type: '', cnh: '', weapon_permit: false,
  education_level: '', cnh_category: '', cnh_number: '', cnh_expiry_date: '', cpf: '',
  emergency_phone: '', emergency_contact_name: '', cve_active: '', cve_issue_date: '', cve_expiry_date: '',
  toxicological_date: '', toxicological_expiry_date: '', graduation: '',
  matricula: '', cidade_residencia: '', data_inclusao: '', data_ultima_promocao: '',
  atividades_responsavel: [],
});

interface CursoLocal {
  id: string;
  nome_curso: string;
  sigla_curso: string;
  data_realizacao: string;
}


const PessoalB1: React.FC = () => {
  const { organization, profile } = useAuth();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>('DASHBOARD');
  useEffect(() => {
    const t = searchParams.get('tab') as Tab | null;
    if (t && ['EFETIVO', 'CADASTRO', 'ESCALA', 'BC_ESCALA', 'FERIAS', 'DISCIPLINA', 'PERFIL', 'EXTRATOS', 'DOCUMENTOS', 'CURSOS', 'DASHBOARD'].includes(t)) {
      setTab(t);
    }
  }, [searchParams]);
  const [personnelList, setPersonnelList] = useState<Personnel[]>([]);
  const [documents, setDocuments] = useState<DocumentB1[]>([]);
  const [vacations, setVacations] = useState<Vacation[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [formData, setFormData] = useState<Partial<Personnel>>(emptyForm());
  const [editId, setEditId] = useState<number | null>(null);

  // Modal de cadastro de militar em janela sobreposta
  const [showModalCadastro, setShowModalCadastro] = useState(false);
  const [militarModalData, setMilitarModalData] = useState<Partial<Personnel> | null>(null);

  // Modal de edição de férias
  const [showModalFerias, setShowModalFerias] = useState(false);
  const [feriasModalData, setFeriasModalData] = useState<Vacation | null>(null);

  // Filtros funcionais da seção Efetivo
  const [filterGraduation, setFilterGraduation] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterType, setFilterType] = useState('');

  // Documentos: Opções de Upload ou Link Externo
  const [docSourceType, setDocSourceType] = useState<'upload' | 'link'>('upload');
  const [docExternalUrl, setDocExternalUrl] = useState('');
  const [docExternalName, setDocExternalName] = useState('');

  // Hook de edição universal para Militares B1
  const {
    itemEditando: militarEditando,
    salvando: salvandoMilitar,
    erro: erroMilitar,
    abrirEdicao: abrirEdicaoMilitar,
    cancelarEdicao: cancelarEdicaoMilitar,
    atualizarCampo: atualizarCampoMilitar,
    salvarEdicao: salvarEdicaoMilitar,
    editando: editandoMilitar,
  } = useEdicao<Personnel>('personnel');

  const handleSalvarEdicaoMilitar = async () => {
    const ok = await salvarEdicaoMilitar();
    if (ok) {
      toast.success('Militar atualizado com sucesso!');
      loadData();
    }
  };

  // Vacation form
  const [vacPersonnelId, setVacPersonnelId] = useState<number | ''>('');
  const [vacStart, setVacStart] = useState('');
  const [vacEnd, setVacEnd] = useState('');
  const [vacType, setVacType] = useState('ferias');
  const [vacNotes, setVacNotes] = useState('');

  // Vacation Sub-Tabs & Balances
  const [vacationSubTab, setVacationSubTab] = useState<'lancamentos' | 'saldos'>('lancamentos');
  const [selectedBalanceYear, setSelectedBalanceYear] = useState(new Date().getFullYear());
  const [balanceSearchQuery, setBalanceSearchQuery] = useState('');
  const [expandedPersonnelId, setExpandedPersonnelId] = useState<number | null>(null);

  const today = new Date();
  const isDateExpired = (dateStr: string | undefined | null): boolean => {
    if (!dateStr) return false;
    const d = parseLocalDate(dateStr);
    return d ? d <= today : false;
  };

  const getVacationStats = (personnelId: number, year: number) => {
    const personVacations = vacations.filter(v => {
      if (v.personnel_id !== personnelId) return false;
      if (!v.start_date) return false;
      const startDate = parseLocalDate(v.start_date);
      return startDate ? startDate.getFullYear() === year : false;
    });

    const todayNoon = new Date();
    todayNoon.setHours(12, 0, 0, 0);

    let gozadas = 0;      // férias whose end_date has already passed
    let planejadas = 0;   // férias scheduled for the future (not yet consumed)
    let descontos = 0;    // discount days always count immediately

    personVacations.forEach(v => {
      if (v.leave_type === 'ferias') {
        const endDate = v.end_date ? parseLocalDate(v.end_date) : null;
        const alreadyTaken = endDate ? endDate <= todayNoon : false;
        if (alreadyTaken) {
          gozadas += v.day_count || 0;
        } else {
          planejadas += v.day_count || 0;
        }
      } else if (v.leave_type === 'desconto_ferias') {
        descontos += v.day_count || 0;
      }
    });

    const totalRight = 30;
    // Balance = total - days already taken - discounts
    // Planned future vacations don't reduce the balance yet
    const balance = totalRight - gozadas - descontos;

    return {
      gozadas,
      planejadas,
      descontos,
      balance,
      details: personVacations
    };
  };

  // Scale state



  // Profile view
  const [profilePerson, setProfilePerson] = useState<Personnel | null>(null);
  const [profileRankHistory, setProfileRankHistory] = useState<RankHistory[]>([]);
  const [profileSwaps, setProfileSwaps] = useState<ServiceSwap[]>([]);
  const [profileDisciplinary, setProfileDisciplinary] = useState<DisciplinaryRecord[]>([]);
  const [profileVacations, setProfileVacations] = useState<Vacation[]>([]);
  const [profileDocs, setProfileDocs] = useState<DocumentB1[]>([]);

  // Sub-section data
  const [disciplinaryRecords, setDisciplinaryRecords] = useState<DisciplinaryRecord[]>([]);
  const [sigrhExports, setSigrhExports] = useState<SigrhExport[]>([]);

  // New modules state
  const [_courses, setCourses] = useState<B1Course[]>([]);
  const [_epiDeliveries, setEpiDeliveries] = useState<EpiDelivery[]>([]);
  const [notifications, setNotifications] = useState<InternalNotification[]>([]);
  const [escalas, setEscalas] = useState<Escala[]>([]);

  const [scaleAnchorDate, setScaleAnchorDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [scaleConfig, setScaleConfig] = useState<any | null>(null);
  const [scaleMonth, setScaleMonth] = useState(() => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`; });

  const escalasParaCalendario = React.useMemo(() => {
    const hasMonth = escalas.some((e: any) => (e.data || '').startsWith(scaleMonth));
    if (hasMonth) return escalas;
    const cfg = scaleConfig;
    if (!cfg || !Array.isArray(cfg.teams) || cfg.teams.length === 0) return escalas;
    const projected = projetarEscalaMes(scaleMonth, { startDate: cfg.anchorDate || scaleAnchorDate, teams: cfg.teams });
    return [...escalas, ...(projected as any)];
  }, [escalas, scaleMonth, scaleConfig, scaleAnchorDate]);
  const [bcSelecionados, setBcSelecionados] = useState<BcSelecionado[]>([]);

  const [showAdjustmentModal, setShowAdjustmentModal] = useState(false);
  const [selectedDayInfo, setSelectedDayInfo] = useState<{ date: string, personId: number } | null>(null);
  const [exceptionReason, setExceptionReason] = useState('');

  const [rankChangeNewRank, setRankChangeNewRank] = useState('');
  const [rankChangeLegalBasis, setRankChangeLegalBasis] = useState('');
  const [rankChangeDate, setRankChangeDate] = useState(() => new Date().toISOString().split('T')[0]);

  // Course state for registration form (kept for handleSavePersonnel compatibility)
  const [cursosForm, setCursosForm] = useState<CursoLocal[]>([]);

  // Document upload
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docType, setDocType] = useState('');
  const [docPersonId, setDocPersonId] = useState<number | ''>('');
  const [docNotes, setDocNotes] = useState('');

  // Cache para o Dashboard B1
  const [b1Cache, setB1Cache] = useState<{ timestamp: number; data: any } | null>(null);

  const loadData = useCallback(async (forceRefresh = false) => {
    // Verificar cache de 5 minutos (300.000 ms)
    if (!forceRefresh && b1Cache && Date.now() - b1Cache.timestamp < 5 * 60 * 1000) {
      const c = b1Cache.data;
      setPersonnelList(c.pList);
      setVacations(c.vList);
      setDocuments(c.dList);
      setAlerts(c.alerts);
      setCourses(c.courseList);
      setEpiDeliveries(c.epiList);
      setNotifications(c.notifList);
      setEscalas(c.escalas);
      if (c.anchorDate) setScaleAnchorDate(c.anchorDate);
      return;
    }

    setLoading(true);
    try {
      // 1. Executar TODAS as queries independentes em paralelo com Promise.all
      const [
        pList,
        vList,
        dList,
        courseList,
        epiList,
        notifList,
        escalasRes,
        configs,
        bcSelRes
      ] = await Promise.all([
        PersonnelService.getPersonnel(),
        PersonnelService.getVacations(),
        PersonnelService.getDocumentsB1(),
        PersonnelService.getCourses(),
        PersonnelService.getEpiDeliveries(),
        PersonnelService.getNotifications(),
        supabase.from('escalas').select('*').order('data', { ascending: true }),
        PersonnelService.getScaleConfigs(),
        supabase.from('bc_selecionados').select('*').order('dia', { ascending: true }),
      ]);

      setPersonnelList(pList);
      setVacations(vList);
      setDocuments(dList);
      setCourses(courseList);
      setEpiDeliveries(epiList);
      setNotifications(notifList);
      setBcSelecionados((bcSelRes.data || []) as BcSelecionado[]);

      const escalasData = aggregateEscalasByDate((escalasRes.data || []) as Escala[]);
      setEscalas(escalasData);

      let anchorDate = new Date().toISOString().split('T')[0];
      let activeConfig: any = null;
      if (configs && configs.length > 0) {
        activeConfig = configs[0];
        anchorDate = configs[0].anchorDate;
      }
      setScaleConfig(activeConfig);
      setScaleAnchorDate(anchorDate);

      // 2. Buscar trocas em lote/paralelo para os alertas
      const currentMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
      const swapCounts = new Map<number, number>();
      
      const swapPromises = pList
        .filter(p => p.id)
        .map(async p => {
          const count = await PersonnelService.getSwapCountThisMonth(p.id!, currentMonth);
          return { id: p.id!, count };
        });

      const swapResults = await Promise.all(swapPromises);
      swapResults.forEach(r => {
        if (r.count > 0) swapCounts.set(r.id, r.count);
      });

      const generatedAlerts = PersonnelService.generateAlerts(pList, vList, swapCounts);
      setAlerts(generatedAlerts);

      // Salvar em cache
      setB1Cache({
        timestamp: Date.now(),
        data: {
          pList,
          vList,
          dList,
          courseList,
          epiList,
          notifList,
          escalas: escalasData,
          anchorDate,
          alerts: generatedAlerts,
        }
      });
    } catch (err: any) {
      toast.error('Erro ao carregar dados: ' + (err.message || 'Desconhecido'));
    } finally {
      setLoading(false);
    }
  }, [b1Cache]);

  const canManagePortalLink = !!(profile?.is_super_admin || profile?.is_manager || profile?.p_pessoal === 'editor');

  // Link pronto p/ WhatsApp Web/app: abre a conversa já preenchida; quem
  // envia é a pessoa (sem provedor automático). Retorna null sem telefone.
  const urlWhatsAppPortal = (p: Personnel): string | null => {
    const fone = (p.phone || p.emergency_phone || '').replace(/\D/g, '');
    if (!p.portal_token || !fone) return null;
    const foneIntl = fone.startsWith('55') ? fone : `55${fone}`;
    const url = `${window.location.origin}/meu-plantao?token=${p.portal_token}`;
    const msg = encodeURIComponent(`Olá, ${p.war_name || p.name}! Segue seu link pessoal do Meu Plantão (CBMSC Araquari) — válido por 90 dias:\n${url}`);
    return `https://wa.me/${foneIntl}?text=${msg}`;
  };

  const handleGerarLinkPortal = async (p: Personnel) => {
    const { data: novoToken, error } = await supabase.rpc('gerar_portal_token', { p_personnel_id: Number(p.id), p_validade_dias: 90 });
    if (error || !novoToken) {
      toast.error('Erro ao gerar link: ' + (error?.message || 'desconhecido'));
      return;
    }
    const url = `${window.location.origin}/meu-plantao?token=${novoToken}`;
    await navigator.clipboard?.writeText(url).catch(() => {});
    toast.success(`Novo link do portal de ${p.war_name || p.name} gerado (válido por 90 dias) e copiado!`);
    loadData(true);
  };

  const handleRevogarLinkPortal = async (p: Personnel) => {
    if (!confirm(`Revogar o link do portal de ${p.war_name || p.name}? O link atual para de funcionar imediatamente.`)) return;
    const { error } = await supabase.rpc('revogar_portal_token', { p_personnel_id: Number(p.id) });
    if (error) {
      toast.error('Erro ao revogar link: ' + error.message);
      return;
    }
    toast.success(`Link do portal de ${p.war_name || p.name} revogado.`);
    loadData(true);
  };

  const loadDisciplinary = async () => {
    try { setDisciplinaryRecords(await PersonnelService.getDisciplinaryRecords()); } catch { /* ignore */ }
  };
  const loadExports = async () => {
    try { setSigrhExports(await PersonnelService.getSigrhExports()); } catch { /* ignore */ }
  };

  useEffect(() => { loadData(); }, [loadData]);

  // Calendar auth is now handled server-side (Service Account via Edge Function)

  useEffect(() => {
    if (tab === 'DISCIPLINA') loadDisciplinary();
    if (tab === 'EXTRATOS') loadExports();
  }, [tab]);

  // ===== CRUD Handlers =====
  const handleSavePersonnel = async () => {
    if (!formData.name) return toast.error('Nome é obrigatório!');
    if (!formData.matricula) return toast.error('Matrícula é obrigatória para sincronização com o Sheets!');
    if (formData.cpf && !validateCpf(formData.cpf)) return toast.error('CPF inválido!');

    // Auto-calculate expiry dates
    const cleanedData = { ...formData };
    if (cleanedData.cve_issue_date) cleanedData.cve_expiry_date = calcExpiry(cleanedData.cve_issue_date, 5);
    cleanedData.last_cadastro_review = new Date().toISOString().split('T')[0];

    // Remove empty strings and non-updatable fields for DB
    Object.keys(cleanedData).forEach(k => { if ((cleanedData as any)[k] === '') delete (cleanedData as any)[k]; });
    delete (cleanedData as any).id;
    delete (cleanedData as any).created_at;

    try {
      let savedId: number | undefined;
      if (editId) {
        await PersonnelService.updatePersonnel(editId, cleanedData);
        savedId = editId;
        toast.success('Militar atualizado!');
      } else {
        const saved = await PersonnelService.addPersonnel(cleanedData as Personnel);
        savedId = saved.id;
        toast.success('Militar cadastrado!');
      }

      // Save courses if any were added in the form
      if (cursosForm.length > 0 && savedId) {
        const cursosPayload = cursosForm.map(c => ({
          personnel_id: savedId as number,
          course_name: c.nome_curso,
          sigla_curso: c.sigla_curso,
          institution: 'CBMSC',
          completion_date: c.data_realizacao,
          category: 'Operacional' as const,
        }));
        const results = await Promise.allSettled(
          cursosPayload.map(c => PersonnelService.addCourse(c))
        );
        const failed = results.filter(r => r.status === 'rejected').length;
        if (failed > 0) toast.warning(`Militar salvo, mas ${failed} curso(s) falharam.`);
        else toast.success(`${cursosForm.length} curso(s) registrado(s)!`);
        setCursosForm([]);
      }

      // Sync via Edge Function is triggered automatically by personnelService.addPersonnel / updatePersonnel
      setFormData(emptyForm());
      setEditId(null);
      loadData();
      setTab('EFETIVO');
    } catch (err: any) {
      toast.error('Erro ao salvar: ' + (err.message || ''));
    }
  };


  const handleDeletePersonnel = async (id: number) => {
    if (!confirm('Remover militar?')) return;
    try { await PersonnelService.deletePersonnel(id); toast.success('Removido!'); loadData(); } catch (err: any) { toast.error('Erro: ' + err.message); }
  };

  const handleEdit = (p: Personnel) => {
    setFormData(p);
    setEditId(p.id || null);
    setTab('CADASTRO');
  };

  const handleViewProfile = async (person: Personnel) => {
    setProfilePerson(person);
    if (person.id) {
      const [rh, sw, dc, vc, docs] = await Promise.all([
        PersonnelService.getRankHistory(person.id),
        PersonnelService.getServiceSwaps(person.id),
        PersonnelService.getDisciplinaryRecords(person.id),
        PersonnelService.getVacations(person.id),
        PersonnelService.getDocumentsB1(person.id),
      ]);
      setProfileRankHistory(rh);
      setProfileSwaps(sw);
      setProfileDisciplinary(dc);
      setProfileVacations(vc);
      setProfileDocs(docs);
    }
    setTab('PERFIL');
  };

  // Save Vacation
  const handleSaveVacation = async () => {
    if (!vacPersonnelId || !vacStart || !vacEnd) return toast.error('Preencha todos os campos!');
    const person = personnelList.find(p => p.id === vacPersonnelId);
    
    const start = parseLocalDate(vacStart);
    const end = parseLocalDate(vacEnd);
    if (!start || !end) return toast.error('Datas inválidas!');
    
    const dayCount = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
    
    try {
      await PersonnelService.addVacation({ 
        personnel_id: vacPersonnelId as number, 
        full_name: person?.name || '', 
        start_date: vacStart, 
        end_date: vacEnd, 
        day_count: dayCount, 
        leave_type: vacType, 
        status: 'planejado', 
        notes: vacNotes 
      });
      PersonnelService.addNotification({
        title: 'Férias/Licença Registrada',
        message: `${person?.name || 'Militar'}: ${LEAVE_TYPES.find(lt => lt.value === vacType)?.label || vacType} de ${formatLocalDate(vacStart)} a ${formatLocalDate(vacEnd)}.`,
        source_event: 'vacation_registered', is_read: false,
        target_personnel_id: vacPersonnelId as number,
      }).catch(() => { });
      toast.success('Período registrado!');
      setVacPersonnelId(''); setVacStart(''); setVacEnd(''); setVacNotes('');
      loadData();
    } catch (err: any) { toast.error('Erro: ' + err.message); }
  };

  // Handle rank change
  const handleRankChange = async (person: Personnel) => {
    if (!rankChangeNewRank || !rankChangeLegalBasis) return toast.error('Informe a nova graduação e base legal!');
    const promoDate = rankChangeDate || new Date().toISOString().split('T')[0];
    try {
      const bcMatch = BC_RANKS_CONFIG.find(bc => bc.label === rankChangeNewRank);

      await PersonnelService.addRankHistory({
        personnel_id: person.id!,
        previous_rank: person.graduation || person.rank || '—',
        new_rank: rankChangeNewRank,
        change_date: promoDate,
        legal_basis: rankChangeLegalBasis
      });

      await PersonnelService.updatePersonnel(person.id!, {
        graduation: rankChangeNewRank,
        rank: rankChangeNewRank,
        data_ultima_promocao: promoDate,
        ...(bcMatch ? { type: 'BC', bc_graduacao_ordem: bcMatch.ordem } : {})
      });

      toast.success('Promoção registrada e histórico atualizado com sucesso!');
      setRankChangeNewRank('');
      setRankChangeLegalBasis('');
      setRankChangeDate(new Date().toISOString().split('T')[0]);
      loadData();
    } catch (err: any) { toast.error('Erro: ' + err.message); }
  };

  // Handle document upload / external link
  const handleUploadDoc = async () => {
    if (!docType || !docPersonId) return toast.error('Selecione o militar e o tipo de documento!');
    try {
      let finalUrl = '';
      let fileName = '';
      let fileSize = 0;

      if (docSourceType === 'upload') {
        if (!docFile) return toast.error('Selecione um arquivo do seu computador!');
        const path = `b1/${docPersonId}/${Date.now()}_${docFile.name}`;
        const { error: uploadError } = await supabase.storage.from('documentos-b1').upload(path, docFile);
        if (uploadError) throw uploadError;
        finalUrl = `storage://documentos-b1/${path}`;
        fileName = docFile.name;
        fileSize = Math.round(docFile.size / 1024);
      } else {
        if (!docExternalUrl.trim()) return toast.error('Informe a URL / Link de Acesso do documento!');
        finalUrl = docExternalUrl.trim();
        fileName = docExternalName.trim() || `${docType} - Link Externo`;
        fileSize = 0;
      }

      await PersonnelService.addDocumentB1({
        file_name: fileName,
        document_type: docType,
        file_url: finalUrl,
        size_kb: fileSize,
        personnel_id: docPersonId as number,
        upload_date: new Date().toISOString(),
        notes: docNotes
      });

      toast.success('Documento registrado com sucesso!');
      setDocFile(null);
      setDocType('');
      setDocNotes('');
      setDocExternalUrl('');
      setDocExternalName('');
      loadData();
    } catch (err: any) {
      toast.error('Erro ao salvar documento: ' + err.message);
    }
  };

  // Handler para modal de salvar militar
  const handleSaveModalMilitar = async (data: Omit<Personnel, 'id'> | Personnel) => {
    if ('id' in data && data.id) {
      await PersonnelService.updatePersonnel(data.id, data);
    } else {
      await PersonnelService.addPersonnel(data as Omit<Personnel, 'id'>);
    }
    await loadData();
  };

  // Handler para modal de férias
  const handleSaveModalFerias = async (id: string, updates: Partial<Vacation>) => {
    await PersonnelService.updateVacation(id, updates);
    await loadData();
  };

  // Scale helpers

  const handlePublishScale = async (
    month: string,
    _shiftType: string,
    anchorDate: string,
    monthsToPublish?: { mes: number; ano: number }[]
  ) => {
    try {
      setLoading(true);

      // FIX: buscar militar_id diretamente — a FK 'personnel' não existe na tabela guarnicao_membros
      const { data: gData, error } = await supabase
        .from('guarnicoes')
        .select(`
          id, nome,
          guarnicao_membros( militar_id )
        `)
        .order('nome');

      if (error || !gData) throw new Error('Não foi possível carregar as guarnições.');

      const mapNomeToCodigo = (nome: string): string => {
        const normalizado = nome.trim().toUpperCase();
        if (normalizado.includes('ALPHA')   || normalizado.includes('AZUL'))     return 'A';
        if (normalizado.includes('BRAVO')   || normalizado.includes('VERMELH'))  return 'B';
        if (normalizado.includes('CHARLIE') || normalizado.includes('AMAREL'))   return 'C';
        if (normalizado.includes('DELTA')   || normalizado.includes('BRANC'))    return 'D';
        const ultimaPalavra = normalizado.split(/\s+/).pop() || '';
        if (['A', 'B', 'C', 'D'].includes(ultimaPalavra)) return ultimaPalavra;
        const ultimoChar = normalizado.slice(-1);
        if (['A', 'B', 'C', 'D'].includes(ultimoChar)) return ultimoChar;
        return 'A';
      };

      const guarnicoesFormatadas = gData.map(g => ({
        id: g.id,
        codigo: mapNomeToCodigo(g.nome),
        membrosIds: (g.guarnicao_membros as Array<{ militar_id: number }> | null)
          ?.map(m => m.militar_id)
          .filter(Boolean) || []
      })).sort((a, b) => a.codigo.localeCompare(b.codigo));

      if (guarnicoesFormatadas.length === 0) throw new Error('Nenhuma guarnição encontrada no banco.');

      const targetMonths = monthsToPublish && monthsToPublish.length > 0
        ? monthsToPublish
        : (() => {
            const [y, m] = month.split('-').map(Number);
            return [{ mes: m, ano: y }];
          })();

      const [ay, am, ad] = anchorDate.split('-').map(Number);
      const anchorUtc = Date.UTC(ay, am - 1, ad);

      const allEntries: Omit<Escala, 'id' | 'created_at'>[] = [];

      // Buscar alterações e trocas registradas para reaplicar sobre a escala publicada
      const { data: alteracoesData } = await supabase.from('escala_alteracoes').select('*');
      const { data: swapsData } = await supabase.from('service_swaps').select('*').eq('approval_status', 'Aprovado');

      for (const target of targetMonths) {
        const { mes, ano } = target;
        const daysInMonth = new Date(ano, mes, 0).getDate();

        for (let d = 1; d <= daysInMonth; d++) {
          const dStr = `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const targetUtc = Date.UTC(ano, mes - 1, d);
          const diffDays = Math.floor((targetUtc - anchorUtc) / (1000 * 60 * 60 * 24));
          const servicoIdx = ((diffDays % 4) + 4) % 4; // 0=A, 1=B, 2=C, 3=D

          const guarnicaoDaVez = guarnicoesFormatadas.find(g => {
            const codigos = ['A', 'B', 'C', 'D'];
            return g.codigo === codigos[servicoIdx];
          }) || guarnicoesFormatadas[servicoIdx % guarnicoesFormatadas.length];

          let diaMilitars = [...(guarnicaoDaVez.membrosIds || [])];
          let manualOverride = false;
          let overrideReason = undefined;

          // Reaplicar trocas de escala_alteracoes
          if (alteracoesData && alteracoesData.length > 0) {
            alteracoesData.forEach(alt => {
              if (alt.tipo_alteracao === 'troca_militares') {
                if (alt.dia_original_a === dStr) {
                  diaMilitars = diaMilitars.map(id => id === Number(alt.militar_a_id) ? Number(alt.militar_b_id) : id);
                  manualOverride = true;
                  overrideReason = alt.detalhes || 'Troca Mútua';
                } else if (alt.dia_original_b === dStr) {
                  diaMilitars = diaMilitars.map(id => id === Number(alt.militar_b_id) ? Number(alt.militar_a_id) : id);
                  manualOverride = true;
                  overrideReason = alt.detalhes || 'Troca Mútua';
                }
              } else if (alt.tipo_alteracao === 'troca_individual') {
                if (alt.dia_original_a === dStr) {
                  diaMilitars = diaMilitars.filter(id => id !== Number(alt.militar_a_id));
                  manualOverride = true;
                  overrideReason = alt.detalhes || 'Troca Individual (Saída)';
                }
                if (alt.dia_original_b === dStr) {
                  if (alt.militar_b_id) {
                    diaMilitars = diaMilitars.map(id => id === Number(alt.militar_b_id) ? Number(alt.militar_a_id) : id);
                  } else if (!diaMilitars.includes(Number(alt.militar_a_id))) {
                    diaMilitars.push(Number(alt.militar_a_id));
                  }
                  manualOverride = true;
                  overrideReason = alt.detalhes || 'Troca Individual (Entrada)';
                }
              } else if (alt.tipo_alteracao === 'desligamento_transferencia') {
                if (alt.data_vigencia && dStr >= alt.data_vigencia && alt.militar_a_id) {
                  if (diaMilitars.includes(Number(alt.militar_a_id))) {
                    diaMilitars = diaMilitars.filter(id => id !== Number(alt.militar_a_id));
                    manualOverride = true;
                    overrideReason = alt.detalhes || `Desligamento a partir de ${alt.data_vigencia}`;
                  }
                }
              }
            });
          }

          // Reaplicar service_swaps
          if (swapsData && swapsData.length > 0) {
            swapsData.forEach(swap => {
              if (swap.date_a_gives_to_b === dStr) {
                diaMilitars = diaMilitars.filter(id => id !== Number(swap.personnel_id));
                if (swap.swap_with_personnel_id && !diaMilitars.includes(Number(swap.swap_with_personnel_id))) {
                  diaMilitars.push(Number(swap.swap_with_personnel_id));
                }
                manualOverride = true;
                overrideReason = `Troca: ${swap.reason}`;
              }
              if (swap.date_b_gives_to_a === dStr) {
                diaMilitars = diaMilitars.filter(id => id !== Number(swap.swap_with_personnel_id));
                if (!diaMilitars.includes(Number(swap.personnel_id))) {
                  diaMilitars.push(Number(swap.personnel_id));
                }
                manualOverride = true;
                overrideReason = `Troca: ${swap.reason}`;
              }
            });
          }

          allEntries.push({
            data: dStr,
            equipe: `Turma ${guarnicaoDaVez.codigo}`,
            militares: diaMilitars,
            shift_type: _shiftType as "24x72" | "12x36" | "administrative" | undefined,
            is_folga: false,
            manual_override: manualOverride,
            override_reason: overrideReason,
            turma: guarnicaoDaVez.codigo
          });
        }
      }

      await PersonnelService.saveEscalasBatch(allEntries);

      // Save configuration back to DB
      const CORES: Record<string, string> = {
        A: '#2563EB',
        B: '#DC2626',
        C: '#EAB308',
        D: '#9CA3AF',
      };
      const configTeams = guarnicoesFormatadas.map(g => ({
        name: g.codigo,
        color: CORES[g.codigo] || '#9CA3AF',
        personnelIds: g.membrosIds
      }));
      const currentConfigs = await PersonnelService.getScaleConfigs();
      const configId = currentConfigs.length > 0 ? currentConfigs[0].id : undefined;
      await PersonnelService.saveScaleConfig({
        id: configId,
        anchorDate,
        teams: configTeams,
        shiftStartTime: '07:30'
      });

      await loadData();
      toast.success(`Escala de ${targetMonths.length} mês(es) (${allEntries.length} dias) publicada com sucesso!`);
    } catch (error: any) {
      toast.error('Erro na publicação: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleManualAdjustment = async (type: 'ADD' | 'REMOVE') => {
    if (!selectedDayInfo || !exceptionReason) {
      return toast.error('Selecione o dia/militar e informe a justificativa.');
    }

    try {
      await ScaleAdjustmentService.addException({
        date: selectedDayInfo.date,
        personnel_id: selectedDayInfo.personId,
        type: type,
        reason: exceptionReason,
        performed_by: 'B1 Admin'
      });

      toast.success('Ajuste manual registrado com sucesso!');

      setShowAdjustmentModal(false);
      setExceptionReason('');
      await loadData();
    } catch (err: any) {
      toast.error('Erro ao registrar ajuste: ' + err.message);
    }
  };

  const normalizeGraduation = (val?: string) => {
    if (!val) return '';
    return val.trim().replace(/(\d+)[°º]\s*Sgt/i, '$1º Sgt');
  };

  // Helper para identificar se o registro é Bombeiro Comunitário ou extrair seu grau (1 a 10)
  const getBcDegreeOrder = (p: Personnel): number => {
    if (typeof p.bc_graduacao_ordem === 'number' && p.bc_graduacao_ordem > 0) {
      return p.bc_graduacao_ordem;
    }
    const text = (p.graduation || p.rank || '').toString();
    const match = text.match(/(\d+)[°º]?\s*Grau/i);
    if (match) {
      return parseInt(match[1], 10);
    }
    if (p.type === 'BC' || text.toUpperCase().includes('BC') || text.toUpperCase().includes('COMUNITÁRIO')) {
      return 1;
    }
    return 0; // 0 indica militar regular
  };

  // Militares Regulares (sem grau de BC)
  const regularPersonnel = personnelList
    .filter(p => getBcDegreeOrder(p) === 0)
    .filter(p => {
      const matchesSearch = !search ||
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        (p.war_name || '').toLowerCase().includes(search.toLowerCase()) ||
        (p.graduation || '').toLowerCase().includes(search.toLowerCase());

      const matchesGrad = !filterGraduation || (p.graduation || p.rank) === filterGraduation;
      const matchesStatus = !filterStatus || p.status === filterStatus;
      const matchesType = !filterType || p.type === filterType;

      return matchesSearch && matchesGrad && matchesStatus && matchesType;
    })
    .sort((a, b) => {
      const gradA = normalizeGraduation(a.graduation || a.rank);
      const gradB = normalizeGraduation(b.graduation || b.rank);
      const rankA = RANK_ORDEM[gradA] ?? 999;
      const rankB = RANK_ORDEM[gradB] ?? 999;
      if (rankA !== rankB) return rankA - rankB;

      const dateA = a.data_ultima_promocao ? new Date(a.data_ultima_promocao + 'T00:00:00').getTime() : Infinity;
      const dateB = b.data_ultima_promocao ? new Date(b.data_ultima_promocao + 'T00:00:00').getTime() : Infinity;
      if (dateA !== dateB) return dateA - dateB;

      const incA = a.data_inclusao ? new Date(a.data_inclusao + 'T00:00:00').getTime() : Infinity;
      const incB = b.data_inclusao ? new Date(b.data_inclusao + 'T00:00:00').getTime() : Infinity;
      if (incA !== incB) return incA - incB;

      return (a.name || '').localeCompare(b.name || '', 'pt-BR');
    });

  // Bombeiros Comunitários (com grau de BC), ordenados do 10º ao 1º grau (decrescente)
  const bcPersonnel = personnelList
    .filter(p => getBcDegreeOrder(p) > 0)
    .filter(p => {
      const matchesSearch = !search ||
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        (p.war_name || '').toLowerCase().includes(search.toLowerCase()) ||
        (p.graduation || '').toLowerCase().includes(search.toLowerCase());

      const matchesGrad = !filterGraduation || (p.graduation || p.rank) === filterGraduation;
      const matchesStatus = !filterStatus || p.status === filterStatus;
      const matchesType = !filterType || p.type === filterType;

      return matchesSearch && matchesGrad && matchesStatus && matchesType;
    })
    .sort((a, b) => {
      const ordA = getBcDegreeOrder(a);
      const ordB = getBcDegreeOrder(b);
      if (ordA !== ordB) return ordB - ordA; // Ordem decrescente (10º ao 1º grau)
      return (a.name || '').localeCompare(b.name || '', 'pt-BR');
    });

  // ===== RENDER =====
  const formField = (label: string, field: keyof Personnel, type = 'text', options?: string[]) => (
    <div key={field}>
      <label className="text-[10px] font-black uppercase tracking-wider text-gray-500 block mb-1">{label}</label>
      {options ? (
        <select value={(formData as any)[field] || ''} onChange={e => setFormData(prev => ({ ...prev, [field]: e.target.value }))} className="w-full h-11 px-4 rounded-lg border border-rustic-border bg-stone-50 text-sm">
          <option value="">Selecionar...</option>
          {options.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : type === 'checkbox' ? (
        <input type="checkbox" checked={!!(formData as any)[field]} onChange={e => setFormData(prev => ({ ...prev, [field]: e.target.checked }))} className="h-5 w-5" />
      ) : (
        <input type={type} value={(formData as any)[field] || ''} onChange={e => setFormData(prev => ({ ...prev, [field]: e.target.value }))} className="w-full h-11 px-4 rounded-lg border border-rustic-border bg-stone-50 text-sm" />
      )}
    </div>
  );

  return (
    <div className="h-full flex flex-col overflow-hidden bg-gray-100 relative text-rustic-brown">
      {/* Header - Fixed at top */}
      <div className="p-3 md:p-6 flex-shrink-0">
        <div className="bg-white p-3 md:p-6 rounded-2xl border border-rustic-border shadow-sm">
          <div className="flex items-center justify-between mb-3 md:mb-4">
            <div className="flex items-center gap-2 md:gap-3">
              <div className="w-9 h-9 md:w-12 md:h-12 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0"><span className="material-symbols-outlined text-primary text-xl md:text-2xl">military_tech</span></div>
              <div>
                <h1 className="text-lg md:text-2xl font-black leading-tight">Seção B1 — Pessoal</h1>
                <p className="text-xs text-gray-400 hidden sm:block">Gestão completa de efetivo, escalas, documentos e exportações</p>
              </div>
            </div>
            <div className="hidden sm:flex items-center gap-4 text-xs">
              <div className="text-center"><span className="text-2xl font-black text-primary block">{personnelList.length}</span><span className="text-gray-400">Total</span></div>
              <div className="text-center"><span className="text-2xl font-black text-green-600 block">{personnelList.filter(p => p.status === 'Ativo').length}</span><span className="text-gray-400">Ativos</span></div>
              {alerts.filter(a => a.severity === 'critical').length > 0 && <div className="text-center"><span className="text-2xl font-black text-gray-600 block">{alerts.filter(a => a.severity === 'critical').length}</span><span className="text-gray-400">⚠ Alertas</span></div>}
            </div>
            {/* Stats compactos mobile */}
            <div className="flex sm:hidden items-center gap-2 text-xs">
              <div className="text-center"><span className="text-lg font-black text-primary block">{personnelList.length}</span><span className="text-gray-400 text-[10px]">Total</span></div>
              <div className="text-center"><span className="text-lg font-black text-green-600 block">{personnelList.filter(p => p.status === 'Ativo').length}</span><span className="text-gray-400 text-[10px]">Ativos</span></div>
            </div>
          </div>

          {/* Tabs — scroll horizontal no mobile */}
          <div className="tabs-mobile-scroll border-t border-rustic-border pt-3 md:pt-4">
            <div className="flex gap-1 w-max md:w-auto md:flex-wrap">
              {(() => {
                const urlTab = (searchParams.get('tab') || 'DASHBOARD').toUpperCase();
                let visibleTabs: Tab[] = ['DASHBOARD'];
                if (['EFETIVO', 'DOCUMENTOS', 'DISCIPLINA', 'CURSOS'].includes(urlTab)) {
                  visibleTabs = ['EFETIVO', 'DOCUMENTOS', 'DISCIPLINA', 'CURSOS'];
                } else if (urlTab === 'ESCALA') {
                  visibleTabs = ['ESCALA'];
                } else if (urlTab === 'BC_ESCALA') {
                  visibleTabs = ['BC_ESCALA'];
                } else if (urlTab === 'FERIAS') {
                  visibleTabs = ['FERIAS'];
                } else if (urlTab === 'EXTRATOS') {
                  visibleTabs = ['EXTRATOS'];
                }
                return visibleTabs;
              })().map(t => (
                <button key={t} onClick={() => setTab(t)} className={`flex items-center gap-1.5 px-3 md:px-4 py-2 md:py-2.5 rounded-xl text-xs font-black uppercase transition-all whitespace-nowrap flex-shrink-0 ${tab === t ? 'bg-primary/10 text-primary border-b-2 border-primary' : 'text-gray-500 hover:bg-stone-50'}`}>
                  <span className="material-symbols-outlined text-[16px]">{tabIcons[t]}</span>{t.replace('BC_ESCALA', 'ESCALA BC').replace('FERIAS', 'AFASTAMENTOS').replace('DASHBOARD', 'DASHBOARD')}
                  {t === 'DASHBOARD' && (alerts.filter(a => a.severity === 'critical').length + notifications.filter(n => !n.is_read).length) > 0 && <span className="w-5 h-5 rounded-full bg-gray-600 text-white text-[9px] flex items-center justify-center ml-1">{alerts.filter(a => a.severity === 'critical').length + notifications.filter(n => !n.is_read).length}</span>}
                </button>
              ))}
            </div>
          </div>

        </div>
      </div>

      {/* Scrollable Content Area */}
      <div className="flex-1 overflow-y-auto px-3 md:px-6 pb-8">
        <div className="max-w-[1400px] mx-auto">
          {loading && (
            <div className="space-y-6 animate-pulse py-4">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map(i => (
                  <div key={i} className="bg-stone-200/70 h-28 rounded-2xl"></div>
                ))}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-stone-200/70 h-64 rounded-2xl"></div>
                <div className="bg-stone-200/70 h-64 rounded-2xl"></div>
              </div>
              <div className="bg-stone-200/70 h-48 rounded-2xl"></div>
            </div>
          )}

          {!loading && (
            <div className="space-y-6">


              {/* TAB: EFETIVO */}
              {tab === 'EFETIVO' && (
                <div className="bg-white p-6 rounded-2xl border border-rustic-border shadow-sm space-y-4">
                  {/* Filtros e Busca */}
                  <div className="flex flex-col md:flex-row items-center gap-3">
                    <div className="flex-1 w-full relative">
                      <span className="material-symbols-outlined absolute left-3 top-2.5 text-gray-400 text-[18px]">search</span>
                      <input
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        className="w-full h-10 pl-10 pr-4 rounded-xl border border-rustic-border text-sm focus:outline-none focus:ring-1 focus:ring-primary bg-stone-50"
                        placeholder="Buscar por nome, guerra ou graduação..."
                      />
                    </div>

                    <div className="flex items-center gap-2 w-full md:w-auto flex-wrap">
                      <select
                        value={filterGraduation}
                        onChange={e => setFilterGraduation(e.target.value)}
                        className="h-10 px-3 rounded-xl border border-rustic-border text-xs font-bold bg-stone-50 text-gray-700"
                      >
                        <option value="">Todas Graduações</option>
                        {RANKS_BM.map(r => <option key={r} value={r}>{r}</option>)}
                      </select>

                      <select
                        value={filterStatus}
                        onChange={e => setFilterStatus(e.target.value)}
                        className="h-10 px-3 rounded-xl border border-rustic-border text-xs font-bold bg-stone-50 text-gray-700"
                      >
                        <option value="">Todos Status</option>
                        {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>

                      <select
                        value={filterType}
                        onChange={e => setFilterType(e.target.value)}
                        className="h-10 px-3 rounded-xl border border-rustic-border text-xs font-bold bg-stone-50 text-gray-700"
                      >
                        <option value="">Todos Tipos</option>
                        <option value="BM">BM (Militar)</option>
                        <option value="BC">BC (Comunitário)</option>
                      </select>

                      <button
                        onClick={() => { setFormData(emptyForm()); setEditId(null); setCursosForm([]); setTab('CADASTRO'); }}
                        className="px-4 py-2.5 bg-primary text-white text-xs font-black rounded-xl flex items-center gap-2 shadow-md hover:brightness-110 shrink-0"
                      >
                        <span className="material-symbols-outlined text-[16px]">add</span>
                        NOVO EFETIVO
                      </button>
                    </div>
                  </div>
                  {/* Tabela de efetivo — visível apenas no desktop */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm"><thead className="bg-stone-50"><tr className="text-[10px] font-black uppercase text-gray-400"><th className="px-4 py-3 text-left">Efetivo</th><th className="px-4 py-3">Graduação</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">E-mail</th><th className="px-4 py-3">CVE Val.</th><th className="px-4 py-3">CNH Val.</th><th className="px-4 py-3">Ações</th></tr></thead>
                      <tbody className="divide-y">
                        {/* Militares Regulares */}
                        {regularPersonnel.map(p => {
                          const statusColors: Record<string, string> = { Ativo: 'bg-green-100 text-green-700', Férias: 'bg-blue-100 text-blue-700', Licença: 'bg-amber-100 text-amber-700', Afastado: 'bg-orange-100 text-orange-700', Cedido: 'bg-teal-100 text-teal-700' };
                          return (
                            <tr key={p.id} className="hover:bg-stone-50/50 cursor-pointer" onClick={() => handleViewProfile(p)}>
                              <td className="px-4 py-3"><div className="flex items-center gap-3"><div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center"><span className="material-symbols-outlined text-primary text-[16px]">person</span></div><div><span className="font-bold block">{p.name}</span>{p.war_name && <span className="text-[10px] text-gray-400">({p.war_name})</span>}</div></div></td>
                              <td className="px-4 py-3 text-center">
                                {(() => {
                                  const grad = p.graduation || p.rank || '—';
                                  const pos = RANK_ORDEM[grad];
                                  const isOficial = typeof pos === 'number' && pos <= RANK_ORDEM['Cap'];
                                  const isSub = grad === 'Sub Ten' || grad === 'Asp Of';
                                  const bgColor = isOficial ? 'bg-blue-100 text-blue-800' : isSub ? 'bg-amber-100 text-amber-800' : 'bg-stone-100 text-stone-700';
                                  return (
                                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${bgColor}`}>
                                      {grad}
                                    </span>
                                  );
                                })()}
                              </td>
                              <td className="px-4 py-3 text-center"><span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${statusColors[p.status] || 'bg-gray-100'}`}>{p.status}</span></td>
                              <td className="px-4 py-3 text-center text-[10px] text-gray-500">{p.email || '—'}</td>
                              <td className="px-4 py-3 text-center text-[10px]">{p.cve_expiry_date ? <span className={isDateExpired(p.cve_expiry_date) ? 'text-red-600 font-black' : ''}>{formatLocalDate(p.cve_expiry_date)}</span> : '—'}</td>
                              <td className="px-4 py-3 text-center text-[10px]">{p.cnh_expiry_date ? <span className={isDateExpired(p.cnh_expiry_date) ? 'text-red-600 font-black' : ''}>{formatLocalDate(p.cnh_expiry_date)}</span> : '—'}</td>
                              <td className="px-4 py-3 text-center" onClick={e => e.stopPropagation()}>
                                <div className="flex gap-1 justify-center items-center">
                                  {p.portal_token && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const url = `${window.location.origin}/meu-plantao?token=${p.portal_token}`;
                                        navigator.clipboard?.writeText(url);
                                        toast.success(`Link do portal de ${p.war_name || p.name} copiado!`);
                                      }}
                                      className="p-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors"
                                      title="Copiar link individual do Portal do Colaborador"
                                    >
                                      <span className="material-symbols-outlined text-[15px]">badge</span>
                                    </button>
                                  )}
                                  {p.portal_token && urlWhatsAppPortal(p) && (
                                    <a
                                      href={urlWhatsAppPortal(p) || undefined}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="p-1.5 rounded-lg bg-green-50 text-green-700 hover:bg-green-100 transition-colors"
                                      title="Enviar o link pelo WhatsApp (abre o app/site já preenchido; você confere e envia)"
                                    >
                                      <span className="material-symbols-outlined text-[15px]">chat</span>
                                    </a>
                                  )}
                                  {canManagePortalLink && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleGerarLinkPortal(p)}
                                        className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors"
                                        title="Gerar novo link do Portal (vale 90 dias e copia na hora)"
                                      >
                                        <span className="material-symbols-outlined text-[15px]">link</span>
                                      </button>
                                      {p.portal_token_expires_at && (
                                        <button
                                          type="button"
                                          onClick={() => handleRevogarLinkPortal(p)}
                                          className="p-1.5 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 transition-colors"
                                          title="Revogar link atual do Portal"
                                        >
                                          <span className="material-symbols-outlined text-[15px]">block</span>
                                        </button>
                                      )}
                                    </>
                                  )}
                                  <ActionButton
                                    variant="alteration"
                                    size="sm"
                                    onClick={() => abrirEdicaoMilitar(p)}
                                    title="Alterar dados rápidos do Efetivo"
                                  />
                                  <ActionButton
                                    variant="edit"
                                    size="sm"
                                    onClick={() => handleEdit(p)}
                                    title="Editar perfil completo"
                                  />
                                  <ActionButton
                                    variant="delete"
                                    size="sm"
                                    onClick={() => handleDeletePersonnel(p.id!)}
                                    title="Excluir Efetivo"
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}

                        {/* Divisor Visual para Bombeiros Comunitários */}
                        {bcPersonnel.length > 0 && (
                          <tr className="bg-orange-50/70 border-y-2 border-orange-200">
                            <td colSpan={7} className="px-4 py-2.5">
                              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-orange-900">
                                <span className="material-symbols-outlined text-base">volunteer_activism</span>
                                Bombeiros Comunitários ({bcPersonnel.length})
                              </div>
                            </td>
                          </tr>
                        )}

                        {/* Bombeiros Comunitários */}
                        {bcPersonnel.map(p => {
                          const statusColors: Record<string, string> = { Ativo: 'bg-green-100 text-green-700', Férias: 'bg-blue-100 text-blue-700', Licença: 'bg-amber-100 text-amber-700', Afastado: 'bg-orange-100 text-orange-700', Cedido: 'bg-teal-100 text-teal-700' };
                          return (
                            <tr key={p.id} className="hover:bg-orange-50/30 cursor-pointer bg-stone-50/30" onClick={() => handleViewProfile(p)}>
                              <td className="px-4 py-3"><div className="flex items-center gap-3"><div className="w-9 h-9 rounded-lg bg-orange-100 text-orange-700 flex items-center justify-center"><span className="material-symbols-outlined text-[16px]">person</span></div><div><span className="font-bold block">{p.name}</span>{p.war_name && <span className="text-[10px] text-gray-400">({p.war_name})</span>}</div></div></td>
                              <td className="px-4 py-3 text-center">
                                <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-900 border border-orange-200">
                                  {p.graduation || p.rank || 'BC'}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-center"><span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${statusColors[p.status] || 'bg-gray-100'}`}>{p.status}</span></td>
                              <td className="px-4 py-3 text-center text-[10px] text-gray-500">{p.email || '—'}</td>
                              <td className="px-4 py-3 text-center text-[10px]">{p.cve_expiry_date ? <span className={isDateExpired(p.cve_expiry_date) ? 'text-red-600 font-black' : ''}>{formatLocalDate(p.cve_expiry_date)}</span> : '—'}</td>
                              <td className="px-4 py-3 text-center text-[10px]">{p.cnh_expiry_date ? <span className={isDateExpired(p.cnh_expiry_date) ? 'text-red-600 font-black' : ''}>{formatLocalDate(p.cnh_expiry_date)}</span> : '—'}</td>
                              <td className="px-4 py-3 text-center" onClick={e => e.stopPropagation()}>
                                <div className="flex gap-1 justify-center items-center">
                                  {p.portal_token && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const url = `${window.location.origin}/meu-plantao?token=${p.portal_token}`;
                                        navigator.clipboard?.writeText(url);
                                        toast.success(`Link do portal de ${p.war_name || p.name} copiado!`);
                                      }}
                                      className="p-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors"
                                      title="Copiar link individual do Portal do Colaborador"
                                    >
                                      <span className="material-symbols-outlined text-[15px]">badge</span>
                                    </button>
                                  )}
                                  {p.portal_token && urlWhatsAppPortal(p) && (
                                    <a
                                      href={urlWhatsAppPortal(p) || undefined}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="p-1.5 rounded-lg bg-green-50 text-green-700 hover:bg-green-100 transition-colors"
                                      title="Enviar o link pelo WhatsApp (abre o app/site já preenchido; você confere e envia)"
                                    >
                                      <span className="material-symbols-outlined text-[15px]">chat</span>
                                    </a>
                                  )}
                                  {canManagePortalLink && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleGerarLinkPortal(p)}
                                        className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors"
                                        title="Gerar novo link do Portal (vale 90 dias e copia na hora)"
                                      >
                                        <span className="material-symbols-outlined text-[15px]">link</span>
                                      </button>
                                      {p.portal_token_expires_at && (
                                        <button
                                          type="button"
                                          onClick={() => handleRevogarLinkPortal(p)}
                                          className="p-1.5 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 transition-colors"
                                          title="Revogar link atual do Portal"
                                        >
                                          <span className="material-symbols-outlined text-[15px]">block</span>
                                        </button>
                                      )}
                                    </>
                                  )}
                                  <ActionButton
                                    variant="alteration"
                                    size="sm"
                                    onClick={() => abrirEdicaoMilitar(p)}
                                    title="Alterar dados rápidos do Efetivo"
                                  />
                                  <ActionButton
                                    variant="edit"
                                    size="sm"
                                    onClick={() => handleEdit(p)}
                                    title="Editar perfil completo"
                                  />
                                  <ActionButton
                                    variant="delete"
                                    size="sm"
                                    onClick={() => handleDeletePersonnel(p.id!)}
                                    title="Excluir Efetivo"
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {(regularPersonnel.length === 0 && bcPersonnel.length === 0) && <EmptyState icon="groups" title="Nenhum efetivo encontrado." variant="minimal" />}
                  </div>

                  {/* Lista de cards — apenas no mobile */}
                  <div className="md:hidden space-y-2 pt-2">
                    {/* Militares Regulares */}
                    {regularPersonnel.map(p => {
                      const statusColors: Record<string, string> = { Ativo: 'bg-green-100 text-green-700', Férias: 'bg-blue-100 text-blue-700', Licença: 'bg-amber-100 text-amber-700', Afastado: 'bg-orange-100 text-orange-700', Cedido: 'bg-teal-100 text-teal-700' };
                      const grad = p.graduation || p.rank || '—';
                      return (
                        <div
                          key={p.id}
                          onClick={() => handleViewProfile(p)}
                          className="bg-white rounded-xl border border-rustic-border shadow-sm p-3 flex items-center gap-3 active:bg-stone-50 cursor-pointer"
                        >
                          <div className="w-11 h-11 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                            {p.image ? (
                              <img src={p.image} alt={p.name} className="w-full h-full rounded-lg object-cover" />
                            ) : (
                              <span className="material-symbols-outlined text-primary text-[18px]">person</span>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-bold text-sm text-gray-900 truncate">{p.war_name || p.name}</p>
                            <p className="text-[10px] text-gray-500 truncate">{p.name}</p>
                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-stone-100 text-stone-700">{grad}</span>
                          </div>
                          <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                            <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${statusColors[p.status] || 'bg-gray-100'}`}>{p.status}</span>
                            <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                              <ActionButton variant="alteration" size="sm" onClick={() => abrirEdicaoMilitar(p)} title="Alterar dados" />
                              <ActionButton variant="edit" size="sm" onClick={() => handleEdit(p)} title="Editar perfil" />
                              <ActionButton variant="delete" size="sm" onClick={() => handleDeletePersonnel(p.id!)} title="Excluir" />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {/* Bombeiros Comunitários */}
                    {bcPersonnel.length > 0 && (
                      <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-orange-900 bg-orange-50 border border-orange-200 rounded-xl px-3 py-2 mt-3">
                        <span className="material-symbols-outlined text-base">volunteer_activism</span>
                        Bombeiros Comunitários ({bcPersonnel.length})
                      </div>
                    )}
                    {bcPersonnel.map(p => {
                      const statusColors: Record<string, string> = { Ativo: 'bg-green-100 text-green-700', Férias: 'bg-blue-100 text-blue-700', Licença: 'bg-amber-100 text-amber-700', Afastado: 'bg-orange-100 text-orange-700', Cedido: 'bg-teal-100 text-teal-700' };
                      return (
                        <div
                          key={p.id}
                          onClick={() => handleViewProfile(p)}
                          className="bg-stone-50/50 rounded-xl border border-orange-100 shadow-sm p-3 flex items-center gap-3 active:bg-orange-50/30 cursor-pointer"
                        >
                          <div className="w-11 h-11 rounded-lg bg-orange-100 flex items-center justify-center flex-shrink-0">
                            {p.image ? (
                              <img src={p.image} alt={p.name} className="w-full h-full rounded-lg object-cover" />
                            ) : (
                              <span className="material-symbols-outlined text-orange-700 text-[18px]">person</span>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-bold text-sm text-gray-900 truncate">{p.war_name || p.name}</p>
                            <p className="text-[10px] text-gray-500 truncate">{p.name}</p>
                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-900 border border-orange-200">{p.graduation || p.rank || 'BC'}</span>
                          </div>
                          <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                            <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${statusColors[p.status] || 'bg-gray-100'}`}>{p.status}</span>
                            <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                              <ActionButton variant="alteration" size="sm" onClick={() => abrirEdicaoMilitar(p)} title="Alterar dados" />
                              <ActionButton variant="edit" size="sm" onClick={() => handleEdit(p)} title="Editar perfil" />
                              <ActionButton variant="delete" size="sm" onClick={() => handleDeletePersonnel(p.id!)} title="Excluir" />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {(regularPersonnel.length === 0 && bcPersonnel.length === 0) && (
                      <p className="text-center py-12 text-gray-300">Nenhum efetivo encontrado.</p>
                    )}
                  </div>
                </div>
              )}


              {/* TAB: CADASTRO */}
              {tab === 'CADASTRO' && (
                <div className="bg-white p-6 rounded-2xl border border-rustic-border shadow-sm">
                  <h2 className="font-black text-xl mb-6">{editId ? 'Editar Efetivo' : 'Novo Cadastro de Efetivo'}</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
                    {formField('Nome Completo', 'name')}
                    {formField('Nome de Guerra', 'war_name')}
                    {/* Posto / Graduação */}
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-wider text-gray-500 block mb-1">Posto / Graduação</label>
                      <select
                        value={formData.graduation || formData.rank || ''}
                        onChange={e => {
                          const val = e.target.value;
                          const bcMatch = BC_RANKS_CONFIG.find(bc => bc.label === val);
                          setFormData(prev => ({
                            ...prev,
                            graduation: val,
                            rank: val,
                            type: bcMatch ? 'BC' : (prev.type || 'BM'),
                            bc_graduacao_ordem: bcMatch ? bcMatch.ordem : null
                          }));
                        }}
                        className="w-full h-11 px-4 rounded-lg border border-rustic-border bg-stone-50 text-sm"
                      >
                        <option value="">Selecionar...</option>
                        <optgroup label="Bombeiro Militar (Regular)">
                          {RANKS_BM.map(r => <option key={r} value={r}>{r}</option>)}
                        </optgroup>
                        <optgroup label="Bombeiro Comunitário">
                          {BC_RANKS_CONFIG.map(bc => <option key={bc.label} value={bc.label}>{bc.label}</option>)}
                        </optgroup>
                      </select>
                    </div>
                    {formField('Tipo', 'type', 'text', ['BM', 'BC'])}
                    {formField('Status', 'status', 'text', STATUS_OPTIONS)}
                    {formField('Função', 'role')}
                    {/* Matrícula */}
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-wider text-gray-500 block mb-1">
                        Matrícula <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={formData.matricula || ''}
                        onChange={e => setFormData(prev => ({ ...prev, matricula: e.target.value }))}
                        className={`w-full h-11 px-4 rounded-lg border bg-stone-50 text-sm ${
                          !formData.matricula ? 'border-red-300 focus:border-red-500' : 'border-rustic-border'
                        }`}
                        placeholder="Ex: 12345 (obrigatório)"
                      />
                      {!formData.matricula && (
                        <p className="text-[10px] text-red-500 mt-1">Matrícula é obrigatória para sincronização com Google Sheets.</p>
                      )}
                    </div>
                    {/* CPF com máscara */}
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-wider text-gray-500 block mb-1">CPF</label>
                      <input type="text" value={formData.cpf || ''} onChange={e => setFormData(prev => ({ ...prev, cpf: formatCpf(e.target.value) }))} className="w-full h-11 px-4 rounded-lg border border-rustic-border bg-stone-50 text-sm" placeholder="000.000.000-00" maxLength={14} />
                    </div>
                    {formField('Data Nascimento', 'birth_date', 'date')}
                    {/* Cidade de Residência */}
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-wider text-gray-500 block mb-1">Cidade de Residência</label>
                      <input type="text" value={formData.cidade_residencia || ''} onChange={e => setFormData(prev => ({ ...prev, cidade_residencia: e.target.value }))} className="w-full h-11 px-4 rounded-lg border border-rustic-border bg-stone-50 text-sm" placeholder="Ex: Araquari" />
                    </div>
                    {/* Data de Inclusão */}
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-wider text-gray-500 block mb-1">Data de Inclusão</label>
                      <input type="date" value={formData.data_inclusao || ''} onChange={e => setFormData(prev => ({ ...prev, data_inclusao: e.target.value }))} className="w-full h-11 px-4 rounded-lg border border-rustic-border bg-stone-50 text-sm" />
                    </div>
                    {/* Última Promoção */}
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-wider text-gray-500 block mb-1">Última Promoção</label>
                      <input type="date" value={formData.data_ultima_promocao || ''} onChange={e => setFormData(prev => ({ ...prev, data_ultima_promocao: e.target.value }))} className="w-full h-11 px-4 rounded-lg border border-rustic-border bg-stone-50 text-sm" />
                    </div>
                    {formField('Email', 'email', 'email')}
                    {formField('Telefone', 'phone', 'tel')}
                    {formField('Nível de Instrução', 'education_level', 'text', ['Ensino Fundamental', 'Ensino Médio', 'Ensino Superior', 'Pós-Graduação', 'Mestrado', 'Doutorado'])}
                    {formField('Tipo Sanguíneo', 'blood_type', 'text', ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'])}
                    {formField('Endereço', 'address')}
                    {formField('Nome do Contato de Emergência', 'emergency_contact_name')}
                    {formField('Tel. Emergência', 'emergency_phone', 'tel')}
                  </div>

                  <h3 className="font-black text-sm uppercase text-gray-500 mb-4 border-t pt-4">Documentos & Habilitações</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
                    {formField('Possui CVE Ativo', 'cve_active', 'text', ['Sim', 'Não'])}
                    {formField('Data Emissão CVE', 'cve_issue_date', 'date')}
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-wider text-gray-500 block mb-1">Validade CVE (auto: +5 anos)</label>
                      <input type="date" value={formData.cve_issue_date ? calcExpiry(formData.cve_issue_date, 5) : formData.cve_expiry_date || ''} readOnly className="w-full h-11 px-4 rounded-lg border border-rustic-border bg-gray-100 text-sm" />
                    </div>
                    {formField('Cat. CNH', 'cnh_category', 'text', ['A', 'B', 'AB', 'C', 'D', 'E', 'AD', 'AE'])}
                    {formField('Nº CNH', 'cnh_number')}
                    {formField('Validade CNH', 'cnh_expiry_date', 'date')}
                    {formField('Vencimento do Toxicológico', 'toxicological_expiry_date', 'date')}
                    {formField('Porte de Arma', 'weapon_permit', 'checkbox')}
                  </div>

                  {/* Rank Change Section (edit mode only) */}
                  {editId && (
                    <div className="mb-6 p-4 bg-amber-50/80 rounded-xl border border-amber-200/80 shadow-xs">
                      <h4 className="font-black text-sm mb-3 text-amber-800 flex items-center gap-2">
                        <span className="material-symbols-outlined text-base">military_tech</span>
                        Promoção / Alteração de Graduação / Grau
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <div>
                          <label className="text-[10px] font-black uppercase text-amber-900 block mb-1">Nova Graduação / Grau</label>
                          <select
                            value={rankChangeNewRank}
                            onChange={e => setRankChangeNewRank(e.target.value)}
                            className="w-full h-10 px-3 rounded-lg border border-amber-300 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                          >
                            <option value="">Selecionar posto/graduação...</option>
                            <optgroup label="Bombeiro Militar (BM)">
                              {RANKS_BM.map(r => <option key={r} value={r}>{r}</option>)}
                            </optgroup>
                            <optgroup label="Bombeiro Comunitário (BC)">
                              {BC_RANKS_CONFIG.map(bc => <option key={bc.label} value={bc.label}>{bc.label}</option>)}
                            </optgroup>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-black uppercase text-amber-900 block mb-1">Data da Promoção</label>
                          <input
                            type="date"
                            value={rankChangeDate}
                            onChange={e => setRankChangeDate(e.target.value)}
                            className="w-full h-10 px-3 rounded-lg border border-amber-300 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-black uppercase text-amber-900 block mb-1">Base Legal / Portaria</label>
                          <input
                            value={rankChangeLegalBasis}
                            onChange={e => setRankChangeLegalBasis(e.target.value)}
                            className="w-full h-10 px-3 rounded-lg border border-amber-300 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                            placeholder="Ex: Portaria nº 123/CBMSC, Art. 5º"
                          />
                        </div>
                        <div className="flex items-end">
                          <button
                            type="button"
                            onClick={() => handleRankChange(formData as Personnel)}
                            className="w-full h-10 px-4 bg-amber-600 hover:bg-amber-700 text-white text-xs font-black rounded-lg transition-all shadow-xs flex items-center justify-center gap-1.5"
                          >
                            <span className="material-symbols-outlined text-sm">workspace_premium</span>
                            REGISTRAR PROMOÇÃO
                          </button>
                        </div>
                      </div>
                    </div>
                  )}



                  {/* ── Atividades B4 Responsáveis ── */}
                  <div className="mb-6 p-4 bg-red-50/60 rounded-xl border border-red-200/80">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="font-black text-sm uppercase text-red-900 flex items-center gap-2">
                        <span className="material-symbols-outlined text-base">local_fire_department</span>
                        Responsabilidades B4 — Atividades Operacionais
                      </h3>
                      {(formData.atividades_responsavel?.length ?? 0) > 0 && (
                        <span className="text-[11px] font-bold bg-red-100 text-red-700 border border-red-300 px-2 py-0.5 rounded-full">
                          {formData.atividades_responsavel!.length} atribuída{formData.atividades_responsavel!.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-red-700/70 mb-3">
                      Selecione as atividades operacionais pelas quais este militar é responsável no módulo B4.
                      Os itens dessas atividades aparecerão em destaque quando ele acessar a listagem.
                    </p>
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-1.5">
                      {ATIVIDADES_B4.map(at => {
                        const selected = (formData.atividades_responsavel || []).includes(at);
                        const meta = getAtividadeMeta(at);
                        return (
                          <button
                            key={at}
                            type="button"
                            onClick={() => {
                              setFormData(prev => ({
                                ...prev,
                                atividades_responsavel: selected
                                  ? (prev.atividades_responsavel || []).filter(x => x !== at)
                                  : [...(prev.atividades_responsavel || []), at],
                              }));
                            }}
                            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold text-left transition-all ${
                              selected
                                ? 'bg-primary text-white border-primary shadow-sm'
                                : 'bg-white text-stone-600 border-stone-300 hover:border-primary/50 hover:bg-primary-tint'
                            }`}
                          >
                            <span className={`w-3.5 h-3.5 rounded-sm border-2 flex items-center justify-center flex-shrink-0 transition-all ${
                              selected ? 'bg-white border-white' : 'border-stone-400'
                            }`}>
                              {selected && <span className="text-primary text-[9px] font-black">✓</span>}
                            </span>
                            <span className="text-[13px] leading-none">{meta.emoji}</span>
                            {at}
                          </button>
                        );
                      })}
                    </div>
                    {(formData.atividades_responsavel?.length ?? 0) === 0 && (
                      <p className="text-[11px] text-stone-400 text-center py-2 mt-1">Nenhuma atividade atribuída</p>
                    )}
                  </div>

                  <div className="flex gap-3 pt-4 border-t">
                    <button onClick={handleSavePersonnel} className="px-6 py-3 bg-primary text-white font-black rounded-xl hover:brightness-110">{editId ? 'ATUALIZAR' : 'CADASTRAR'}</button>
                    <button onClick={() => { setFormData(emptyForm()); setEditId(null); setCursosForm([]); setTab('EFETIVO'); }} className="px-6 py-3 bg-gray-100 text-gray-600 font-bold rounded-xl">CANCELAR</button>
                  </div>
                </div>
              )}


              {/* TAB: DOCUMENTOS */}
              {tab === 'DOCUMENTOS' && (
                <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
                  <div className="bg-white p-6 rounded-2xl border border-rustic-border shadow-sm h-fit space-y-4">
                    <h3 className="font-black text-lg text-gray-800">Cadastrar Documento</h3>

                    {/* Seleção da Origem do Documento */}
                    <div className="space-y-2 border-b border-stone-100 pb-3">
                      <label className="text-[10px] font-black uppercase text-gray-400 block">Origem do Arquivo</label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setDocSourceType('upload')}
                          className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                            docSourceType === 'upload' ? 'bg-primary text-white shadow-sm' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                          }`}
                        >
                          <span className="material-symbols-outlined text-base">upload_file</span>
                          Upload
                        </button>
                        <button
                          type="button"
                          onClick={() => setDocSourceType('link')}
                          className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                            docSourceType === 'link' ? 'bg-primary text-white shadow-sm' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                          }`}
                        >
                          <span className="material-symbols-outlined text-base">link</span>
                          Link Externo
                        </button>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label className="text-[10px] font-black uppercase text-gray-400 block mb-1">Militar Vinculado</label>
                        <PersonnelSelect
                          personnelList={personnelList}
                          value={docPersonId}
                          onChange={val => setDocPersonId(val ? Number(val) : '')}
                          placeholder="Selecionar militar..."
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-black uppercase text-gray-400 block mb-1">Tipo de Documento</label>
                        <select value={docType} onChange={e => setDocType(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-rustic-border text-xs bg-white">
                          <option value="">Tipo de documento...</option>
                          {['Certidão', 'Atestado', 'Requerimento', 'Ofício', 'Portaria', 'Outro'].map(o => <option key={o} value={o}>{o}</option>)}
                        </select>
                      </div>

                      {docSourceType === 'upload' ? (
                        <div>
                          <label className="text-[10px] font-black uppercase text-gray-400 block mb-1">Arquivo do Computador</label>
                          <input type="file" onChange={e => setDocFile(e.target.files?.[0] || null)} className="w-full text-xs" />
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div>
                            <label className="text-[10px] font-black uppercase text-gray-400 block mb-1">URL / Link de Acesso</label>
                            <input
                              type="url"
                              value={docExternalUrl}
                              onChange={e => setDocExternalUrl(e.target.value)}
                              placeholder="https://drive.google.com/... ou SharePoint"
                              className="w-full h-10 px-3 rounded-lg border border-rustic-border text-xs bg-white"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-black uppercase text-gray-400 block mb-1">Título / Nome do Documento</label>
                            <input
                              type="text"
                              value={docExternalName}
                              onChange={e => setDocExternalName(e.target.value)}
                              placeholder="Ex: Certificado Curso X"
                              className="w-full h-10 px-3 rounded-lg border border-rustic-border text-xs bg-white"
                            />
                          </div>
                        </div>
                      )}

                      <div>
                        <label className="text-[10px] font-black uppercase text-gray-400 block mb-1">Observações</label>
                        <textarea value={docNotes} onChange={e => setDocNotes(e.target.value)} className="w-full h-20 p-3 rounded-lg border border-rustic-border text-xs focus:outline-none focus:ring-1 focus:ring-primary" placeholder="Observações..." />
                      </div>

                      <button onClick={handleUploadDoc} className="w-full py-3 bg-primary text-white font-black text-xs rounded-xl hover:brightness-110 shadow-md transition-all">
                        {docSourceType === 'upload' ? 'ENVIAR ARQUIVO' : 'SALVAR LINK DE ACESSO'}
                      </button>
                    </div>
                  </div>

                  <div className="xl:col-span-2 bg-white p-6 rounded-2xl border border-rustic-border shadow-sm">
                    <h3 className="font-black text-lg mb-4 text-gray-800">Documentos Registrados ({documents.length})</h3>
                    <div className="space-y-2.5">
                      {documents.map(d => {
                        const person = personnelList.find(p => p.id === d.personnel_id);
                        const isExternalLink = d.file_url.startsWith('http') && !d.file_url.includes('supabase');

                        return (
                          <div key={d.id} className="flex items-center gap-3 p-3.5 rounded-xl border border-rustic-border hover:border-primary/30 transition-all bg-stone-50/50">
                            <span className={`material-symbols-outlined ${isExternalLink ? 'text-blue-600' : 'text-primary'}`}>
                              {isExternalLink ? 'link' : 'description'}
                            </span>
                            <div className="flex-1 min-w-0">
                              <span className="font-bold text-sm block truncate text-gray-800">{d.file_name}</span>
                              <span className="text-[10px] text-gray-500 block mt-0.5">
                                {d.document_type} {person ? `• ${person.name}` : ''} {d.upload_date ? `• ${formatLocalDate(d.upload_date)}` : ''}
                                {isExternalLink && <span className="ml-1 text-blue-600 font-bold">(Link Externo)</span>}
                              </span>
                            </div>
                            <ResolvedLink
                              stored={d.file_url}
                              target="_blank"
                              rel="noreferrer"
                              className="px-3 py-1.5 bg-stone-100 hover:bg-blue-50 text-blue-600 rounded-lg text-xs font-bold flex items-center gap-1 border border-stone-200"
                            >
                              <span className="material-symbols-outlined text-sm">{isExternalLink ? 'open_in_new' : 'download'}</span>
                              {isExternalLink ? 'Acessar' : 'Baixar'}
                            </ResolvedLink>
                          </div>
                        );
                      })}
                      {documents.length === 0 && <p className="text-center py-12 text-gray-300 italic">Nenhum documento anexado.</p>}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: ESCALA */}
              {tab === 'ESCALA' && (
                <div className="space-y-6">
                  <div className="bg-white p-6 rounded-2xl border border-rustic-border shadow-sm">
                    <div className="flex items-center justify-between mb-6">
                      <h2 className="font-black text-xl flex items-center gap-2">
                        <span className="material-symbols-outlined text-primary">calendar_view_month</span>
                        Painel de Escalas
                      </h2>
                    </div>

                    <div className="space-y-8">
                      <ScaleConfigPanel
                        personnelList={personnelList}
                        initialAnchorDate={scaleAnchorDate}
                        onPublish={handlePublishScale}
                      />

                      <div className="pt-6 border-t border-stone-100">
                        <div className="flex justify-between items-center mb-6">
                          <h3 className="font-black text-sm uppercase text-stone-400">Escala Publicada — {scaleMonth}</h3>
                          <button
                            onClick={() => {
                              const orgParam = organization?.slug && organization.slug !== 'cbmsc-araquari'
                                ? `&org=${encodeURIComponent(organization.slug)}`
                                : '';
                              const publicUrl = `${window.location.origin}/escala-publica?mes=${scaleMonth}${orgParam}`;
                              if (navigator.clipboard) {
                                navigator.clipboard.writeText(publicUrl).then(() => {
                                  toast.success('Link público da escala copiado com sucesso!');
                                }).catch(() => {
                                  window.open(publicUrl, '_blank');
                                });
                              } else {
                                window.open(publicUrl, '_blank');
                              }
                            }}
                            className="flex items-center gap-2 px-4 py-3 bg-blue-700 text-white font-black rounded-xl text-xs hover:bg-blue-800 transition-colors shadow-lg shadow-blue-200"
                            title="Copiar link público sempre atualizado da escala deste mês"
                          >
                            <span className="material-symbols-outlined text-[18px]">share</span>
                            LINK PÚBLICO
                          </button>
                          <button
                            onClick={() => { void ScaleReportingService.generateMonthlyScalePDF(scaleMonth, escalasParaCalendario, personnelList, vacations).catch(() => toast.error('Falha ao gerar o PDF. Tente novamente.')); }}
                            className="flex items-center gap-2 px-6 py-3 bg-red-600 text-white font-black rounded-xl text-xs hover:bg-red-700 transition-colors shadow-lg shadow-red-200"
                          >
                            <span className="material-symbols-outlined text-[18px]">picture_as_pdf</span>
                            GERAR PDF OFICIAL
                          </button>
                        </div>
                        <ScaleCalendar
                          month={scaleMonth}
                          escalas={escalasParaCalendario}
                          personnelList={personnelList}
                          vacations={vacations}
                          bcSelecionados={bcSelecionados}
                          onMonthChange={setScaleMonth}
                          onDayClick={(date, personId) => {
                            setSelectedDayInfo({ date, personId });
                            setShowAdjustmentModal(true);
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Seção Alterações de Escala Publicada — 3 Modalidades & Histórico */}
                  <SecaoAlteracoesEscala
                    personnelList={personnelList}
                    escalas={escalas}
                    vacations={vacations}
                    onReload={loadData}
                  />
                </div>
              )}

              {/* TAB: ESCALA BOMBEIROS COMUNITÁRIOS */}
              {tab === 'BC_ESCALA' && (
                <PainelRevisaoEscalaBC />
              )}

              {/* TAB: FERIAS */}
              {tab === 'FERIAS' && (
                <div className="space-y-6">
                  {/* Sub-tab navigation */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-rustic-border pb-4">
                    <div className="flex gap-2">
                      <button
                        onClick={() => setVacationSubTab('lancamentos')}
                        className={`px-4 py-2 text-xs font-black rounded-lg transition-all flex items-center gap-2 ${
                          vacationSubTab === 'lancamentos'
                            ? 'bg-primary text-white shadow-sm'
                            : 'bg-stone-50 text-gray-500 hover:bg-stone-100 border border-rustic-border'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[16px]">event_note</span>
                        Lançamentos e Registro
                      </button>
                      <button
                        onClick={() => setVacationSubTab('saldos')}
                        className={`px-4 py-2 text-xs font-black rounded-lg transition-all flex items-center gap-2 ${
                          vacationSubTab === 'saldos'
                            ? 'bg-primary text-white shadow-sm'
                            : 'bg-stone-50 text-gray-500 hover:bg-stone-100 border border-rustic-border'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[16px]">equalizer</span>
                        Painel de Saldos Anuais
                      </button>
                    </div>

                    <button
                      onClick={() => {
                        setTab('ESCALA');
                        setTimeout(() => {
                          window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
                        }, 100);
                      }}
                      className="px-4 py-2 text-xs font-black rounded-lg bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 transition-all flex items-center gap-2 shadow-xs"
                      title="Excluir militar definitivamente da escala e cancelar férias futuras após data de transferência"
                    >
                      <span className="material-symbols-outlined text-[16px] text-red-600">person_remove</span>
                      Excluir Militar por Transferência
                    </button>
                  </div>

                  {vacationSubTab === 'lancamentos' && (
                    <div className="grid grid-cols-1 xl:grid-cols-3 gap-8 animate-fadeIn">
                      <div className="bg-white p-6 rounded-2xl border border-rustic-border shadow-sm h-fit">
                        <h3 className="font-black text-lg mb-4 text-gray-800">Registrar Férias / Licença</h3>
                        <div className="space-y-4">
                          <div>
                            <label className="text-[10px] uppercase font-black text-gray-400 block mb-1">Militar</label>
                            <PersonnelSelect
                              personnelList={personnelList}
                              value={vacPersonnelId}
                              onChange={val => setVacPersonnelId(val ? Number(val) : '')}
                              placeholder="Selecionar militar..."
                              filterFn={p => !p.bc_graduacao_ordem}
                            />
                          </div>
                          <div>
                            <label className="text-[10px] uppercase font-black text-gray-400 block mb-1">Tipo de Afastamento</label>
                            <select value={vacType} onChange={e => setVacType(e.target.value)} className="w-full h-11 px-4 rounded-lg border border-rustic-border text-sm bg-white">{LEAVE_TYPES.map(lt => <option key={lt.value} value={lt.value}>{lt.label}</option>)}</select>
                          </div>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <label className="text-[10px] uppercase font-black text-gray-400 block mb-1">Início</label>
                              <input type="date" value={vacStart} onChange={e => setVacStart(e.target.value)} className="w-full h-11 px-4 rounded-lg border border-rustic-border text-sm" />
                            </div>
                            <div>
                              <label className="text-[10px] uppercase font-black text-gray-400 block mb-1">Fim</label>
                              <input type="date" value={vacEnd} onChange={e => setVacEnd(e.target.value)} className="w-full h-11 px-4 rounded-lg border border-rustic-border text-sm" />
                            </div>
                          </div>
                          <div>
                            <label className="text-[10px] uppercase font-black text-gray-400 block mb-1">Observações</label>
                            <textarea value={vacNotes} onChange={e => setVacNotes(e.target.value)} className="w-full h-20 p-3 rounded-lg border border-rustic-border text-xs focus:outline-none focus:ring-1 focus:ring-primary" placeholder="Descreva detalhes, portarias de desconto, etc." />
                          </div>
                          <button onClick={handleSaveVacation} className="w-full py-3 bg-primary text-white font-black rounded-xl hover:bg-primary/95 transition-all shadow-md">REGISTRAR</button>
                        </div>
                      </div>
                      <div className="xl:col-span-2 bg-white p-6 rounded-2xl border border-rustic-border shadow-sm">
                        <h3 className="font-black text-lg mb-4 text-gray-800">Períodos Registrados ({vacations.filter(v => {
                          const p = personnelList.find(px => px.id === v.personnel_id);
                          return !p?.bc_graduacao_ordem;
                        }).length})</h3>
                        <div className="space-y-2">{vacations.filter(v => {
                          const p = personnelList.find(px => px.id === v.personnel_id);
                          return !p?.bc_graduacao_ordem;
                        }).map(v => {
                          const leaveLabel = LEAVE_TYPES.find(lt => lt.value === v.leave_type)?.label || v.leave_type || 'Férias';
                          const isDiscount = v.leave_type === 'desconto_ferias';
                          return (
                            <div key={v.id} className="flex items-center gap-4 p-4 rounded-xl border border-rustic-border hover:border-primary/30">
                              <span className={`material-symbols-outlined ${isDiscount ? 'text-amber-500' : 'text-blue-500'}`}>
                                {isDiscount ? 'percent' : 'event'}
                              </span>
                              <div className="flex-1">
                                <span className="font-bold text-sm block">{v.full_name}</span>
                                <span className="text-xs text-gray-400">
                                  {leaveLabel} • {formatLocalDate(v.start_date)} — {formatLocalDate(v.end_date)} ({v.day_count}d)
                                </span>
                                {v.notes && <p className="text-[10px] text-gray-400 italic mt-0.5">Obs: {v.notes}</p>}
                              </div>
                              <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${v.status === 'concluido' ? 'bg-green-100 text-green-700' : v.status === 'em_andamento' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-500'} uppercase`}>{v.status || 'planejado'}</span>
                              <button
                                onClick={() => { setFeriasModalData(v); setShowModalFerias(true); }}
                                className="p-1 text-blue-400 hover:text-blue-600"
                                title="Editar período"
                              >
                                <span className="material-symbols-outlined text-[16px]">edit</span>
                              </button>
                              <ActionButton
                                variant="delete"
                                size="sm"
                                onClick={async () => { if (confirm('Remover período de férias?')) { await PersonnelService.deleteVacation(v.id!); loadData(); toast.success('Removido!'); } }}
                                title="Excluir período"
                              />
                            </div>
                          );
                        })}{vacations.length === 0 && <p className="text-center py-12 text-gray-300 italic">Nenhum período registrado.</p>}</div>
                      </div>
                    </div>
                  )}

                  {vacationSubTab === 'saldos' && (
                    <div className="space-y-6 animate-fadeIn">
                      {/* Controls */}
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-stone-50 p-4 rounded-2xl border border-rustic-border">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black uppercase tracking-wider text-gray-400">Ano de Referência:</span>
                          <div className="flex gap-1">
                            {[2024, 2025, 2026, 2027, 2028].map(y => (
                              <button
                                key={y}
                                onClick={() => setSelectedBalanceYear(y)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                                  selectedBalanceYear === y
                                    ? 'bg-primary text-white shadow-sm'
                                    : 'bg-white text-gray-600 hover:bg-gray-100 border border-rustic-border'
                                }`}
                              >
                                {y}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="relative flex-1 max-w-md">
                          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-[18px]">search</span>
                          <input
                            type="text"
                            placeholder="Buscar militar..."
                            value={balanceSearchQuery}
                            onChange={e => setBalanceSearchQuery(e.target.value)}
                            className="w-full h-10 pl-10 pr-4 rounded-xl border border-rustic-border text-sm focus:outline-none focus:ring-1 focus:ring-primary bg-white"
                          />
                        </div>
                      </div>

                      {/* Personnel Balance Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {personnelList
                          .filter(p => !p.bc_graduacao_ordem)
                          .filter(p => p.name.toLowerCase().includes(balanceSearchQuery.toLowerCase()) || (p.war_name && p.war_name.toLowerCase().includes(balanceSearchQuery.toLowerCase())))
                          .map(p => {
                            const stats = getVacationStats(p.id!, selectedBalanceYear);
                            const isExpanded = expandedPersonnelId === p.id;
                            
                            // Color based on balance
                            const balanceColor = stats.balance > 0 
                              ? 'text-green-600' 
                              : stats.balance === 0 
                                ? 'text-gray-500' 
                                : 'text-red-600';

                            return (
                              <div key={p.id} className="bg-white p-5 rounded-2xl border border-rustic-border shadow-sm flex flex-col justify-between hover:shadow-md transition-all">
                                <div>
                                  <div className="flex items-start justify-between mb-3">
                                    <div>
                                      <span className="text-[10px] uppercase font-black tracking-wider text-primary/80 bg-primary/5 px-2 py-0.5 rounded-md">
                                        {p.graduation || p.rank}
                                      </span>
                                      <h4 className="font-black text-gray-800 text-base mt-1">{p.name}</h4>
                                      {p.war_name && <p className="text-[10px] text-gray-400">Nome de guerra: {p.war_name}</p>}
                                    </div>
                                    <div className="text-right">
                                      <span className="text-[10px] text-gray-400 block uppercase font-bold">Saldo</span>
                                      <span className={`text-xl font-black ${balanceColor}`}>{stats.balance}d</span>
                                    </div>
                                  </div>

                                  {/* Progress Bar — 4 segments */}
                                  <div className="h-3 w-full bg-gray-100 rounded-full overflow-hidden flex mb-4 border border-gray-100 shadow-inner">
                                    {/* Gozadas (Blue) */}
                                    {stats.gozadas > 0 && (
                                      <div
                                        className="bg-blue-500 h-full transition-all duration-500"
                                        style={{ width: `${Math.min(100, (stats.gozadas / 30) * 100)}%` }}
                                        title={`Férias Gozadas: ${stats.gozadas} dias`}
                                      />
                                    )}
                                    {/* Planejadas (Indigo, striped) */}
                                    {stats.planejadas > 0 && (
                                      <div
                                        className="bg-indigo-400 h-full transition-all duration-500 opacity-60"
                                        style={{ width: `${Math.min(100, (stats.planejadas / 30) * 100)}%` }}
                                        title={`Férias Planejadas (futuras): ${stats.planejadas} dias`}
                                      />
                                    )}
                                    {/* Descontos (Amber) */}
                                    {stats.descontos > 0 && (
                                      <div
                                        className="bg-amber-500 h-full transition-all duration-500"
                                        style={{ width: `${Math.min(100, (stats.descontos / 30) * 100)}%` }}
                                        title={`Descontos de Férias: ${stats.descontos} dias`}
                                      />
                                    )}
                                    {/* Saldo disponível (Green) */}
                                    {stats.balance > 0 && (
                                      <div
                                        className="bg-green-400 h-full transition-all duration-500 flex-1"
                                        title={`Saldo Disponível: ${stats.balance} dias`}
                                      />
                                    )}
                                  </div>

                                  {/* Breakdown badges — 4 columns */}
                                  <div className="grid grid-cols-4 gap-1.5 text-center text-xs mb-4">
                                    <div className="bg-blue-50/50 p-2 rounded-xl border border-blue-100/50">
                                      <span className="text-gray-400 text-[9px] uppercase font-bold block">Gozado</span>
                                      <span className="font-bold text-blue-700">{stats.gozadas}d</span>
                                    </div>
                                    <div className="bg-indigo-50/50 p-2 rounded-xl border border-indigo-100/50">
                                      <span className="text-gray-400 text-[9px] uppercase font-bold block">Planejado</span>
                                      <span className="font-bold text-indigo-500">{stats.planejadas}d</span>
                                    </div>
                                    <div className="bg-amber-50/50 p-2 rounded-xl border border-amber-100/50">
                                      <span className="text-gray-400 text-[9px] uppercase font-bold block">Desconto</span>
                                      <span className="font-bold text-amber-700">{stats.descontos}d</span>
                                    </div>
                                    <div className="bg-green-50/50 p-2 rounded-xl border border-green-100/50">
                                      <span className="text-gray-400 text-[9px] uppercase font-bold block">Disponível</span>
                                      <span className="font-bold text-green-700">{Math.max(0, stats.balance)}d</span>
                                    </div>
                                  </div>
                                </div>

                                {/* Expandable Details */}
                                <div className="border-t border-dashed border-rustic-border pt-3 mt-1">
                                  <button
                                    onClick={() => setExpandedPersonnelId(isExpanded ? null : p.id!)}
                                    className="w-full flex items-center justify-between text-xs font-bold text-gray-500 hover:text-primary transition-colors"
                                  >
                                    <span>{isExpanded ? 'Ocultar lançamentos' : 'Ver lançamentos'}</span>
                                    <span className="material-symbols-outlined text-[16px] transition-transform duration-300" style={{ transform: isExpanded ? 'rotate(180deg)' : 'none' }}>
                                      expand_more
                                    </span>
                                  </button>

                                  {isExpanded && (
                                    <div className="mt-3 space-y-2 max-h-48 overflow-y-auto pr-1">
                                      {stats.details.length === 0 ? (
                                        <p className="text-[10px] text-gray-400 italic text-center py-2 animate-fadeIn">Sem lançamentos neste ano.</p>
                                      ) : (
                                        stats.details.map(v => {
                                          const isDiscount = v.leave_type === 'desconto_ferias';
                                          const isRegularFerias = v.leave_type === 'ferias';
                                          const todayCheck = new Date(); todayCheck.setHours(12,0,0,0);
                                          const endDate = v.end_date ? parseLocalDate(v.end_date) : null;
                                          const isFuture = isRegularFerias && endDate ? endDate > todayCheck : false;
                                          
                                          let cardStyle = 'bg-blue-50/30 border-blue-100';
                                          let labelText = 'Férias Gozadas';
                                          let valueColor = 'text-blue-700';
                                          if (isDiscount) { cardStyle = 'bg-amber-50/30 border-amber-100'; labelText = 'Desconto de Férias'; valueColor = 'text-amber-700'; }
                                          if (isFuture) { cardStyle = 'bg-indigo-50/30 border-indigo-100'; labelText = 'Férias Planejadas'; valueColor = 'text-indigo-500'; }
                                          
                                          return (
                                            <div key={v.id} className={`p-2 rounded-lg text-[10px] border animate-fadeIn ${cardStyle}`}>
                                              <div className="flex justify-between font-bold text-gray-700">
                                                <span className="flex items-center gap-1">
                                                  {isFuture && <span className="text-[8px] bg-indigo-100 text-indigo-600 px-1 rounded font-black uppercase">futuro</span>}
                                                  {labelText}
                                                </span>
                                                <span className={valueColor}>{v.day_count}d</span>
                                              </div>
                                              <p className="text-gray-400 mt-0.5">
                                                {formatLocalDate(v.start_date)} até {formatLocalDate(v.end_date)}
                                              </p>
                                              {v.notes && <p className="text-gray-500 mt-1 italic font-medium">&quot;{v.notes}&quot;</p>}
                                            </div>
                                          );
                                        })
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB: DISCIPLINA */}
              {tab === 'DISCIPLINA' && (
                <DisciplinarySection records={disciplinaryRecords} personnelList={personnelList} onAdd={async (r) => { await PersonnelService.addDisciplinaryRecord(r); loadDisciplinary(); toast.success('Registro adicionado!'); }} onDelete={async (id) => { if (confirm('Remover registro?')) { await PersonnelService.deleteDisciplinaryRecord(id); loadDisciplinary(); toast.success('Removido!'); } }} isEditor={true} />
              )}



              {/* TAB: PERFIL */}
              {tab === 'PERFIL' && profilePerson && (
                <PersonnelProfile person={profilePerson} rankHistory={profileRankHistory} swaps={profileSwaps} disciplinary={profileDisciplinary} vacations={profileVacations} documents={profileDocs} onClose={() => { setProfilePerson(null); setTab('EFETIVO'); }} />
              )}
              {tab === 'PERFIL' && !profilePerson && <div className="text-center py-12 text-gray-300"><p>Selecione um militar na aba Efetivo para ver o perfil completo.</p></div>}

              {/* TAB: EXTRATOS */}
              {tab === 'EXTRATOS' && (
                <ExportSection
                  personnelList={personnelList}
                  vacations={vacations}
                  escalas={escalas}
                  exports={sigrhExports}
                  courses={_courses}
                  disciplinaryRecords={disciplinaryRecords}
                  onAddExport={async (e) => { await PersonnelService.addSigrhExport(e); loadExports(); toast.success('Submissão registrada!'); }}
                />
              )}

              {/* TAB: DASHBOARD */}
              {tab === 'DASHBOARD' && (
                <div className="space-y-6">

                  {/* Linha 1: Alertas */}
                  <AlertsDashboard alerts={alerts} onNavigateToProfile={(id) => { const p = personnelList.find(pp => pp.id === id); if (p) handleViewProfile(p); }} />

                  {/* Linha 2: Avisos Internos */}
                  {notifications.length > 0 && (
                    <div className="bg-white p-6 rounded-2xl border border-rustic-border shadow-sm">
                      <h3 className="font-black text-base mb-4 flex items-center gap-2">
                        <span className="material-symbols-outlined text-gray-500">notifications</span>
                        Avisos Internos
                        {notifications.filter(n => !n.is_read).length > 0 && (
                          <span className="w-5 h-5 rounded-full bg-gray-600 text-white text-[9px] flex items-center justify-center">{notifications.filter(n => !n.is_read).length}</span>
                        )}
                      </h3>
                      <NotificacoesB1 />
                    </div>
                  )}

                  {/* Linha 3: Grid de painéis secundários */}
                  <div className="grid grid-cols-1 2xl:grid-cols-3 gap-6">
                    <PainelAfastamentos vacations={vacations} personnelList={personnelList} />
                    <RankingAcesso personnelList={personnelList} />
                    <PainelDinossauros personnelList={personnelList} />
                  </div>

                </div>
              )}

              {/* TAB: CURSOS */}
              {tab === 'CURSOS' && (
                <div className="bg-white p-6 rounded-2xl border border-rustic-border shadow-sm">
                  <CursosB1 personnelList={personnelList} />
                </div>
              )}


            </div>
          )}

          {/* Manual Adjustment Modal */}
          {showAdjustmentModal && selectedDayInfo && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
              <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-rustic-border">
                <div className="bg-stone-50 p-6 border-b border-stone-200">
                  <h3 className="font-black text-lg flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary">edit_calendar</span>
                    Ajuste Manual de Escala
                  </h3>
                  <p className="text-[10px] text-stone-400 font-bold uppercase mt-1">
                    {new Date(selectedDayInfo.date + 'T12:00:00').toLocaleDateString('pt-BR')} • {personnelList.find(p => p.id === selectedDayInfo.personId)?.war_name || personnelList.find(p => p.id === selectedDayInfo.personId)?.name}
                  </p>
                </div>

                <div className="p-6 space-y-4">
                  <div>
                    <label className="text-[10px] font-black uppercase text-stone-400 block mb-1">Justificativa / Motivo</label>
                    <textarea
                      value={exceptionReason}
                      onChange={e => setExceptionReason(e.target.value)}
                      className="w-full h-24 p-3 rounded-xl border border-stone-200 text-sm focus:ring-2 focus:ring-primary/20 outline-none"
                      placeholder="Ex: Reforço de escala, Permuta administrativa..."
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={() => handleManualAdjustment('ADD')}
                      className="py-3 bg-green-600 text-white font-black rounded-xl text-xs flex items-center justify-center gap-2 hover:bg-green-700 transition-colors"
                    >
                      <span className="material-symbols-outlined text-[18px]">add_circle</span>
                      ADICIONAR
                    </button>
                    <button
                      onClick={() => handleManualAdjustment('REMOVE')}
                      className="py-3 bg-red-600 text-white font-black rounded-xl text-xs flex items-center justify-center gap-2 hover:bg-red-700 transition-colors"
                    >
                      <span className="material-symbols-outlined text-[18px]">do_not_disturb_on</span>
                      REMOVER
                    </button>
                  </div>
                </div>

                <div className="p-4 bg-stone-50 border-t border-stone-100 flex justify-end">
                  <button
                    onClick={() => { setShowAdjustmentModal(false); setExceptionReason(''); }}
                    className="px-6 py-2 text-stone-500 font-bold text-xs uppercase"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal de Edição Universal de Militar */}
      <ModalEdicao
        titulo={`Editar Militar: ${militarEditando?.name || ''}`}
        aberto={editandoMilitar}
        salvando={salvandoMilitar}
        erro={erroMilitar}
        onSalvar={handleSalvarEdicaoMilitar}
        onCancelar={cancelarEdicaoMilitar}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Nome Completo</label>
            <input
              value={militarEditando?.name || ''}
              onChange={e => atualizarCampoMilitar('name', e.target.value)}
              style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Nome de Guerra</label>
              <input
                value={militarEditando?.war_name || ''}
                onChange={e => atualizarCampoMilitar('war_name', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Posto / Graduação</label>
              <select
                value={militarEditando?.graduation || militarEditando?.rank || 'Sd'}
                onChange={e => {
                  const val = e.target.value;
                  const bcMatch = BC_RANKS_CONFIG.find(bc => bc.label === val);
                  atualizarCampoMilitar('graduation', val);
                  atualizarCampoMilitar('rank', val);
                  if (bcMatch) {
                    atualizarCampoMilitar('type', 'BC');
                    atualizarCampoMilitar('bc_graduacao_ordem', bcMatch.ordem);
                  } else {
                    atualizarCampoMilitar('bc_graduacao_ordem', null);
                  }
                }}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              >
                <optgroup label="Bombeiro Militar (Regular)">
                  {RANKS_BM.map(r => <option key={r} value={r}>{r}</option>)}
                </optgroup>
                <optgroup label="Bombeiro Comunitário">
                  {BC_RANKS_CONFIG.map(bc => <option key={bc.label} value={bc.label}>{bc.label}</option>)}
                </optgroup>
              </select>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Status</label>
              <select
                value={militarEditando?.status || 'Ativo'}
                onChange={e => atualizarCampoMilitar('status', e.target.value as any)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              >
                {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>E-mail</label>
              <input
                type="email"
                value={militarEditando?.email || ''}
                onChange={e => atualizarCampoMilitar('email', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Telefone</label>
              <input
                value={militarEditando?.phone || ''}
                onChange={e => atualizarCampoMilitar('phone', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Data Nascimento</label>
              <input
                type="date"
                value={militarEditando?.birth_date || ''}
                onChange={e => atualizarCampoMilitar('birth_date', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>CPF</label>
              <input
                value={militarEditando?.cpf || ''}
                onChange={e => atualizarCampoMilitar('cpf', formatCpf(e.target.value))}
                maxLength={14}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Categoria CNH</label>
              <select
                value={militarEditando?.cnh_category || ''}
                onChange={e => atualizarCampoMilitar('cnh_category', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              >
                <option value="">Nenhuma</option>
                {['A', 'B', 'AB', 'C', 'D', 'E', 'AD', 'AE'].map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Validade CNH</label>
              <input
                type="date"
                value={militarEditando?.cnh_expiry_date || ''}
                onChange={e => atualizarCampoMilitar('cnh_expiry_date', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Vencimento Toxicológico</label>
              <input
                type="date"
                value={militarEditando?.toxicological_expiry_date || ''}
                onChange={e => atualizarCampoMilitar('toxicological_expiry_date', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Possui CVE Ativo</label>
              <select
                value={militarEditando?.cve_active || 'Não'}
                onChange={e => atualizarCampoMilitar('cve_active', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              >
                <option value="Sim">Sim</option>
                <option value="Não">Não</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Validade CVE</label>
              <input
                type="date"
                value={militarEditando?.cve_expiry_date || ''}
                onChange={e => atualizarCampoMilitar('cve_expiry_date', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
          </div>
        </div>
      </ModalEdicao>

      {/* Modal de Cadastro / Edição de Militar */}
      {showModalCadastro && (
        <ModalCadastroMilitar
          open={showModalCadastro}
          onClose={() => { setShowModalCadastro(false); setMilitarModalData(null); }}
          initialData={militarModalData}
          onSave={async (data) => {
            await handleSaveModalMilitar(data);
            setShowModalCadastro(false);
            setMilitarModalData(null);
          }}
        />
      )}

      {/* Modal de Edição de Férias */}
      {showModalFerias && feriasModalData && (
        <ModalEdicaoFerias
          open={showModalFerias}
          vacation={feriasModalData}
          onClose={() => { setShowModalFerias(false); setFeriasModalData(null); }}
          onSave={async (id, updates) => {
            await handleSaveModalFerias(id, updates);
            setShowModalFerias(false);
            setFeriasModalData(null);
          }}
        />
      )}
    </div>
  );
};

export default PessoalB1;
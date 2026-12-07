import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { SupabaseService, MateriaInstrucao, Training, MateriaApresentacao, MateriaVideo, Personnel } from '../services/SupabaseService';
import { toast } from 'sonner';
import { B3CursosService } from '../services/b3CursosService';
import { useEdicao } from '../hooks/useEdicao';
import { ModalEdicao } from '../components/shared/ModalEdicao';
import { ActionButton } from '../components/ui/Icons';
import { FormWindow } from '../components/ui/FormWindow';
import SubmoduloCadastroWhatsapp from '../components/b3/SubmoduloCadastroWhatsapp';
import SubmoduloSolicitacoesApoio from '../components/b3/SubmoduloSolicitacoesApoio';
import { b3SolicitacoesService } from '../services/b3SolicitacoesService';
import { supabase } from '../services/supabase';
import { ModalEditarInstrucao } from '../components/shared/ModalEditarInstrucao';
import { STATUS_INSTRUCAO, STATUS_RESULTADO_INSTRUCAO, atualizarInstrucao } from '../services/instrucoesService';


const InstrucaoB3: React.FC = () => {
  const [isMateriaDrawerOpen, setIsMateriaDrawerOpen] = useState(false);
  const [isAgendamentoDrawerOpen, setIsAgendamentoDrawerOpen] = useState(false);
  const [materias, setMaterias] = useState<MateriaInstrucao[]>([]);
  const [trainings, setTrainings] = useState<Training[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [trainingToEdit, setTrainingToEdit] = useState<Training | null>(null);
  const [trainingResultModal, setTrainingResultModal] = useState<Training | null>(null);
  const [resStatus, setResStatus] = useState<string>('concluida');
  const [resObservacoes, setResObservacoes] = useState<string>('');
  const [resSalvando, setResSalvando] = useState<boolean>(false);

  const { profile, user, tenantSettings } = useAuth();

  // Hook de edição universal para Matérias B3
  const {
    itemEditando: materiaEditando,
    salvando: salvandoMateria,
    erro: erroMateria,
    abrirEdicao: abrirEdicaoMateria,
    cancelarEdicao: cancelarEdicaoMateria,
    atualizarCampo: atualizarCampoMateria,
    salvarEdicao: salvarEdicaoMateria,
    editando: editandoMateria,
  } = useEdicao<MateriaInstrucao>('materias_instrucao');

  const handleSalvarEdicaoMateria = async () => {
    const ok = await salvarEdicaoMateria();
    if (ok) {
      toast.success('Matéria de instrução atualizada!');
      loadData();
    }
  };

  // Main Tab State
  const [searchParams] = useSearchParams();
  const [mainTab, setMainTab] = useState<'acervo' | 'cadastros' | 'formacao' | 'whatsapp' | 'solicitacoes'>('acervo');
  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && ['acervo', 'cadastros', 'formacao', 'whatsapp', 'solicitacoes'].includes(t)) {
      setMainTab(t as any);
    }
  }, [searchParams]);

  // Filtro por mês para o Cronograma de Instrução (Padrão: mês atual YYYY-MM ou 'todos')
  const defaultMonthStr = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  })();
  const [filtroMesCronograma, setFiltroMesCronograma] = useState<string>(defaultMonthStr);

  // Gestor Check (is_manager || p_instrucao === 'editor')
  const isGestorB3 = !!(profile?.is_manager || profile?.p_instrucao === 'editor');

  // Badge de pendências em tempo real para o menu
  const [pendentesCount, setPendentesCount] = useState<number>(0);

  useEffect(() => {
    const carregarPendentes = async () => {
      try {
        const tot = await b3SolicitacoesService.obterTotaisResumo();
        setPendentesCount(tot.pendente);
      } catch (err) {
        console.error('Erro ao buscar resumo pendentes:', err);
      }
    };

    if (isGestorB3) {
      carregarPendentes();

      const channel = supabase
        .channel('realtime_b3_badge')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'b3_solicitacoes_apoio' },
          () => carregarPendentes()
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [isGestorB3]);

  // Formacao State
  const [cursosList, setCursosList] = useState<any[]>([]);
  const [cursosResumo, setCursosResumo] = useState<any>(null);
  const [cursosLoading, setCursosLoading] = useState(false);
  const [filtroMatricula, setFiltroMatricula] = useState("");
  const [filtroSiglaCurso, setFiltroSiglaCurso] = useState("");
  const [filtroCategoria, setFiltroCategoria] = useState("");

  const [personnel, setPersonnel] = useState<Personnel[]>([]);

  const canViewAllCursos = !!(profile?.is_manager || profile?.p_instrucao === 'editor' || profile?.p_instrucao === 'reader');

  const filteredCursos = cursosList.filter(c => {
    if (filtroSiglaCurso && !c.sigla_curso?.toLowerCase().includes(filtroSiglaCurso.toLowerCase())) return false;
    if (filtroCategoria && c.category !== filtroCategoria) return false;
    if (filtroMatricula && !c.personnel_matricula?.toLowerCase().includes(filtroMatricula.toLowerCase())) return false;
    return true;
  });

  // Form State - Materia
  const [nome, setNome] = useState("");
  const [tema, setTema] = useState("");
  const [cargaHoraria, setCargaHoraria] = useState("");
  const [categoria, setCategoria] = useState("Geral");
  const [nivel, setNivel] = useState<'basico' | 'intermediario' | 'avancado'>('basico');
  const [descricao, setDescricao] = useState("");
  const [instrutor, setInstrutor] = useState("");
  const [observacoes, setObservacoes] = useState("");

  // Materials Stage - Links de Slides e Vídeos (Before saving materia)
  const [pendingSlideLinks, setPendingSlideLinks] = useState<{ title: string; url: string }[]>([]);
  const [pendingVideoLinks, setPendingVideoLinks] = useState<{ title: string; url: string }[]>([]);
  const [newSlideTitle, setNewSlideTitle] = useState("");
  const [newSlideUrl, setNewSlideUrl] = useState("");
  const [newVideoTitle, setNewVideoTitle] = useState("");
  const [newVideoUrl, setNewVideoUrl] = useState("");

  // Modal State
  const [selectedMateria, setSelectedMateria] = useState<MateriaInstrucao | null>(null);
  const [activeTab, setActiveTab] = useState<'info' | 'apresentacoes' | 'videos'>('info');
  const [materiaApresentacoes, setMateriaApresentacoes] = useState<MateriaApresentacao[]>([]);
  const [materiaVideos, setMateriaVideos] = useState<MateriaVideo[]>([]);

  // Modal link inputs
  const [modalSlideTitle, setModalSlideTitle] = useState("");
  const [modalSlideUrl, setModalSlideUrl] = useState("");
  const [modalVideoTitle, setModalVideoTitle] = useState("");
  const [modalVideoUrl, setModalVideoUrl] = useState("");

  // Schedule State
  const [trainingDate, setTrainingDate] = useState("");
  const [trainingTime, setTrainingTime] = useState("");
  const [trainingEndTime, setTrainingEndTime] = useState("");
  const [trainingLocation, setTrainingLocation] = useState("");
  const [trainingInstructor, setTrainingInstructor] = useState("");
  const [selectedMateriaId, setSelectedMateriaId] = useState("");

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [m, t, p] = await Promise.all([
        SupabaseService.getMateriasInstrucao(),
        SupabaseService.getTrainings(),
        SupabaseService.getPersonnel()
      ]);
      setMaterias(m);
      setTrainings(t);
      setPersonnel(p);
    } catch (error) {
      console.error('Error loading B3 data:', error);
      toast.error('Erro ao carregar dados de instrução.');
    } finally {
      setLoading(false);
    }
  };

  const loadCursosData = async () => {
    setCursosLoading(true);
    try {
      const filtros: any = {};
      if (filtroSiglaCurso) filtros.sigla_curso = filtroSiglaCurso;
      if (filtroCategoria) filtros.category = filtroCategoria;
      if (filtroMatricula) filtros.matricula = filtroMatricula;

      if (!canViewAllCursos && user?.email) {
        filtros.email = user.email;
      }

      const [list, resumo] = await Promise.all([
        B3CursosService.listarTodosCursos(filtros),
        B3CursosService.resumoCursos()
      ]);
      setCursosList(list);
      setCursosResumo(resumo);
    } catch (error) {
      console.error('Error loading B3 courses data:', error);
      toast.error('Erro ao carregar dados de formação.');
    } finally {
      setCursosLoading(false);
    }
  };

  useEffect(() => {
    if (mainTab === 'formacao') {
      loadCursosData();
    }
  }, [mainTab, filtroSiglaCurso, filtroCategoria, filtroMatricula]);

  const handleAddSlideLink = () => {
    if (!newSlideUrl.trim()) {
      toast.error("Informe a URL/Link do slide.");
      return;
    }
    const formattedUrl = newSlideUrl.trim().startsWith('http://') || newSlideUrl.trim().startsWith('https://') 
      ? newSlideUrl.trim() 
      : `https://${newSlideUrl.trim()}`;
    setPendingSlideLinks([...pendingSlideLinks, { title: newSlideTitle.trim() || 'Slide de Instrução', url: formattedUrl }]);
    setNewSlideTitle("");
    setNewSlideUrl("");
    toast.success("Link de slide adicionado à lista!");
  };

  const handleAddVideoLink = () => {
    if (!newVideoUrl.trim()) {
      toast.error("Informe a URL/Link do vídeo.");
      return;
    }
    const formattedUrl = newVideoUrl.trim().startsWith('http://') || newVideoUrl.trim().startsWith('https://') 
      ? newVideoUrl.trim() 
      : `https://${newVideoUrl.trim()}`;
    setPendingVideoLinks([...pendingVideoLinks, { title: newVideoTitle.trim() || 'Vídeo de Instrução', url: formattedUrl }]);
    setNewVideoTitle("");
    setNewVideoUrl("");
    toast.success("Link de vídeo adicionado à lista!");
  };

  const handleAddModalSlideLink = async () => {
    if (!selectedMateria?.id || !modalSlideUrl.trim()) {
      toast.error("Informe a URL/Link do slide.");
      return;
    }
    const formattedUrl = modalSlideUrl.trim().startsWith('http://') || modalSlideUrl.trim().startsWith('https://') 
      ? modalSlideUrl.trim() 
      : `https://${modalSlideUrl.trim()}`;
    try {
      await SupabaseService.addMateriaApresentacao({
        materia_id: selectedMateria.id,
        title: modalSlideTitle.trim() || 'Slide de Instrução',
        file_url: formattedUrl,
        file_name: 'Link Externo'
      });
      toast.success("Link de slide cadastrado!");
      setModalSlideTitle("");
      setModalSlideUrl("");
      const p = await SupabaseService.getMateriaApresentacoes(selectedMateria.id);
      setMateriaApresentacoes(p);
      loadData();
    } catch {
      toast.error("Erro ao cadastrar link de slide.");
    }
  };

  const handleAddModalVideoLink = async () => {
    if (!selectedMateria?.id || !modalVideoUrl.trim()) {
      toast.error("Informe a URL/Link do vídeo.");
      return;
    }
    const formattedUrl = modalVideoUrl.trim().startsWith('http://') || modalVideoUrl.trim().startsWith('https://') 
      ? modalVideoUrl.trim() 
      : `https://${modalVideoUrl.trim()}`;
    try {
      await SupabaseService.addMateriaVideo({
        materia_id: selectedMateria.id,
        title: modalVideoTitle.trim() || 'Vídeo de Instrução',
        file_url: formattedUrl,
        video_url: formattedUrl,
        file_name: 'Link Externo'
      });
      toast.success("Link de vídeo cadastrado!");
      setModalVideoTitle("");
      setModalVideoUrl("");
      const v = await SupabaseService.getMateriaVideos(selectedMateria.id);
      setMateriaVideos(v);
      loadData();
    } catch {
      toast.error("Erro ao cadastrar link de vídeo.");
    }
  };

  const handleSaveMateria = async () => {
    if (!nome || !cargaHoraria) {
      toast.error("Nome e Carga Horária são obrigatórios.");
      return;
    }

    if (parseInt(cargaHoraria) <= 0) {
      toast.error("Carga horária deve ser um valor positivo.");
      return;
    }

    setUploading(true);
    try {
      // 1. Save Materia Info
      const newMateria: MateriaInstrucao = {
        name: nome,
        credit_hours: parseInt(cargaHoraria),
        category: categoria,
        level: nivel,
        description: descricao,
        instructor: instrutor,
        notes: observacoes,
        status: 'active',
        created_by: "Capitão Instrutor"
      };

      const savedMateria = await SupabaseService.addMateriaInstrucao(newMateria);
      const materiaId = savedMateria.id;

      if (!materiaId) {
        throw new Error("Falha ao obter ID da matéria criada.");
      }

      // 2. Save Slide Links
      for (const slide of pendingSlideLinks) {
        await SupabaseService.addMateriaApresentacao({
          materia_id: materiaId,
          title: slide.title || 'Slide de Instrução',
          file_url: slide.url,
          file_name: 'Link Externo'
        });
      }

      // 3. Save Video Links
      for (const video of pendingVideoLinks) {
        await SupabaseService.addMateriaVideo({
          materia_id: materiaId,
          title: video.title || 'Vídeo de Instrução',
          file_url: video.url,
          video_url: video.url,
          file_name: 'Link Externo'
        });
      }

      toast.success("Matéria e links de materiais cadastrados com sucesso!");
      resetForm();
      loadData();
    } catch (error) {
      console.error("Erro ao salvar matéria:", error);
      toast.error("Erro ao realizar o cadastro.");
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteMateria = async (id: string) => {
    if (!confirm("Excluir esta matéria e TODOS os seus materiais vinculados?")) return;
    try {
      await SupabaseService.deleteMateriaInstrucao(id);
      toast.success('Matéria excluída com sucesso.');
      loadData();
    } catch {
      toast.error("Erro ao excluir matéria.");
    }
  };

  const handleDeleteTraining = async (id: string) => {
    if (!confirm("Remover treinamento do cronograma?")) return;
    try {
      await SupabaseService.deleteTraining(id);
      toast.success('Treinamento removido.');
      loadData();
    } catch {
      toast.error("Erro ao remover treinamento.");
    }
  };

  const handleDeleteApresentacao = async (id: string, materiaId: string) => {
    if (!confirm("Excluir este link de slide?")) return;
    try {
      await SupabaseService.deleteMateriaApresentacao(id, materiaId);
      if (selectedMateria?.id) {
        const p = await SupabaseService.getMateriaApresentacoes(selectedMateria.id);
        setMateriaApresentacoes(p);
      }
      loadData();
    } catch {
      toast.error("Erro ao excluir apresentação.");
    }
  };

  const handleDeleteVideo = async (id: string, materiaId: string) => {
    if (!confirm("Excluir este link de vídeo?")) return;
    try {
      await SupabaseService.deleteMateriaVideo(id, materiaId);
      if (selectedMateria?.id) {
        const v = await SupabaseService.getMateriaVideos(selectedMateria.id);
        setMateriaVideos(v);
      }
      loadData();
    } catch {
      toast.error("Erro ao excluir vídeo.");
    }
  };

  const resetForm = () => {
    setNome("");
    setCargaHoraria("");
    setCategoria("Geral");
    setNivel("basico");
    setDescricao("");
    setInstrutor("");
    setObservacoes("");
    setPendingSlideLinks([]);
    setPendingVideoLinks([]);
    setNewSlideTitle("");
    setNewSlideUrl("");
    setNewVideoTitle("");
    setNewVideoUrl("");
  };

  const handleViewDetails = async (materia: MateriaInstrucao) => {
    setSelectedMateria(materia);
    setActiveTab('info');
    setLoading(true);
    if (materia.id) {
      const [p, v] = await Promise.all([
        SupabaseService.getMateriaApresentacoes(materia.id),
        SupabaseService.getMateriaVideos(materia.id)
      ]);
      setMateriaApresentacoes(p);
      setMateriaVideos(v);
    }
    setLoading(false);
  };

  const handleSchedule = async () => {
    if (!trainingDate || !trainingTime || !selectedMateriaId || !trainingInstructor) {
      toast.error("Preencha os campos obrigatórios do agendamento (Data, Horário de Início, Matéria e Instrutor).");
      return;
    }

    setLoading(true);
    try {
      const newTraining: Training = {
        materia_id: selectedMateriaId,
        date: trainingDate,
        time: trainingTime,
        end_time: trainingEndTime.trim() || undefined,
        location: trainingLocation.trim() || undefined,
        instructor: trainingInstructor,
        tema: tema.trim() || undefined,
        status: 'Scheduled'
      };

      await SupabaseService.addTraining(newTraining);
      toast.success("Treinamento agendado com sucesso!");
      setTrainingDate("");
      setTrainingTime("");
      setTrainingEndTime("");
      setTrainingLocation("");
      setTrainingInstructor("");
      setSelectedMateriaId("");
      setTema("");
      loadData();
    } catch (error) {
      console.error('Error scheduling training:', error);
      toast.error("Erro ao agendar treinamento.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-surface relative font-sans text-[#4A443F]">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-rustic-border bg-white/85 backdrop-blur-md px-4 sm:px-6 md:px-8 py-4 sm:py-6 flex flex-col gap-3 sm:gap-4">
        <div className="flex flex-wrap items-end justify-between gap-2 sm:gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-xl sm:text-2xl md:text-3xl font-black tracking-tight text-brand-dark">Instrução e Treinamento (B3)</h2>
            <p className="text-gray-500 text-xs sm:text-sm md:text-base">
              Portal de materiais didáticos e cronograma de instrução — {tenantSettings?.unit_name || tenantSettings?.station_name || 'Unidade Operacional'}.
            </p>
          </div>
          <button onClick={loadData} className="flex items-center gap-2 rounded-lg border border-rustic-border bg-white px-3 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-[#4A443F] hover:bg-stone-50 transition-all shadow-sm active:scale-95">
            <span className={`material-symbols-outlined text-[18px] sm:text-[20px] ${loading ? 'animate-spin' : ''}`}>refresh</span>
            <span className="hidden sm:inline">Atualizar Base</span>
          </button>
        </div>

        {/* Main Tabs */}
        <div className="flex items-center gap-2 border-t border-stone-100 pt-3 tabs-mobile-scroll">
          {(!searchParams.get('tab') || ['acervo', 'cadastros'].includes(searchParams.get('tab')!)) && (
            <>
              <button 
                onClick={() => setMainTab('acervo')} 
                className={`flex items-center gap-1.5 px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs font-black uppercase transition-all cursor-pointer shrink-0 whitespace-nowrap ${mainTab === 'acervo' ? 'bg-primary text-on-primary shadow-lg' : 'text-gray-500 hover:bg-stone-50 hover:text-brand-dark'}`}
              >
                <span className="material-symbols-outlined text-base">auto_stories</span>
                Acervo e Cronograma
              </button>
              <button 
                onClick={() => setMainTab('cadastros')} 
                className={`flex items-center gap-1.5 px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs font-black uppercase transition-all cursor-pointer shrink-0 whitespace-nowrap ${mainTab === 'cadastros' ? 'bg-primary text-on-primary shadow-lg' : 'text-gray-500 hover:bg-stone-50 hover:text-brand-dark'}`}
              >
                <span className="material-symbols-outlined text-base">edit_calendar</span>
                Cadastros e Agendamentos
              </button>
            </>
          )}
          {searchParams.get('tab') === 'formacao' && (
            <button 
              onClick={() => setMainTab('formacao')} 
              className={`flex items-center gap-1.5 px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs font-black uppercase transition-all cursor-pointer shrink-0 whitespace-nowrap ${mainTab === 'formacao' ? 'bg-primary text-on-primary shadow-lg' : 'text-gray-500 hover:bg-stone-50 hover:text-brand-dark'}`}
            >
              <span className="material-symbols-outlined text-base">school</span>
              Formação e Treinamentos
            </button>
          )}
          {['whatsapp', 'solicitacoes'].includes(searchParams.get('tab') || '') && (
            <>
              <button 
                onClick={() => setMainTab('whatsapp')} 
                className={`flex items-center gap-1.5 px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs font-black uppercase transition-all cursor-pointer shrink-0 whitespace-nowrap ${mainTab === 'whatsapp' ? 'bg-primary text-on-primary shadow-lg' : 'text-gray-500 hover:bg-stone-50 hover:text-brand-dark'}`}
              >
                <span className="material-symbols-outlined text-base">send_to_mobile</span>
                Cadastro WhatsApp
              </button>
              {isGestorB3 && (
                <button 
                  onClick={() => setMainTab('solicitacoes')} 
                  className={`flex items-center gap-1.5 px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs font-black uppercase transition-all relative cursor-pointer shrink-0 whitespace-nowrap ${mainTab === 'solicitacoes' ? 'bg-primary text-on-primary shadow-lg' : 'text-gray-500 hover:bg-stone-50 hover:text-brand-dark'}`}
                >
                  <span className="material-symbols-outlined text-base">inbox_customize</span>
                  Solicitações de Apoio
                  {pendentesCount > 0 && (
                <span className="ml-1 px-2 py-0.5 bg-amber-400 text-stone-900 text-[10px] font-black rounded-full shadow-xs animate-bounce">
                  {pendentesCount}
                </span>
              )}
            </button>
          )}
            </>
          )}
        </div>
      </header>

      {loading && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-white/50 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3">
            <div className="size-10 border-4 border-rustic-brown/30 border-t-rustic-brown rounded-full animate-spin"></div>
            <p className="text-sm font-bold text-rustic-brown animate-pulse">Carregando dados...</p>
          </div>
        </div>
      )}

      <div className="flex-1 p-3 sm:p-6 md:p-8">
        {mainTab === 'whatsapp' && (
          <div className="mx-auto max-w-[1600px]">
            <SubmoduloCadastroWhatsapp />
          </div>
        )}

        {mainTab === 'solicitacoes' && isGestorB3 && (
          <div className="mx-auto max-w-[1600px]">
            <SubmoduloSolicitacoesApoio />
          </div>
        )}

        {mainTab === 'acervo' && (
          <div className="mx-auto max-w-[1600px] space-y-8 animate-in fade-in duration-300">
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="text-2xl font-black text-[#2D2926] flex items-center gap-3">
                  <span className="material-symbols-outlined text-primary text-3xl">folder_managed</span>
                  Acervo Técnico
                </h3>
                {profile?.p_instrucao === 'editor' && (
                  <button
                    onClick={() => setMainTab('cadastros')}
                    className="flex items-center gap-2 self-start px-4 py-2 bg-primary text-on-primary text-xs font-black uppercase rounded-xl shadow-md hover:brightness-90 transition-all"
                  >
                    <span className="material-symbols-outlined text-base">library_add</span>
                    Cadastrar Nova Matéria
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {materias.map(m => (
                  <div key={m.id} className="group flex flex-col rounded-2xl bg-white border border-[#D6CFC7] shadow-lg hover:shadow-2xl transition-all duration-300 overflow-hidden cursor-default">
                    <div className="p-6 flex flex-col h-full">
                      <div className="flex items-start justify-between mb-4">
                        <div className="flex flex-col gap-1">
                          <span className={`self-start px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-widest ${m.level === 'basico' ? 'bg-green-100 text-green-700' :
                            m.level === 'intermediario' ? 'bg-orange-100 text-orange-700' :
                              'bg-red-100 text-red-700'
                            }`}>
                            {m.level}
                          </span>
                          <h4 className="text-xl font-black text-[#2D2926] mt-1 group-hover:text-[#C62828] transition-colors">
                            {m.tema || m.name}
                          </h4>
                          <span className="text-xs font-bold text-[#8C8379] italic">
                            {m.tema ? `${m.name} • ` : ''}{m.category}
                          </span>
                        </div>
                        <div className="flex gap-4 items-center">
                          {profile?.p_instrucao === 'editor' && (
                            <div className="flex items-center gap-1.5">
                              <ActionButton
                                variant="alteration"
                                size="sm"
                                onClick={(e) => { e.stopPropagation(); abrirEdicaoMateria(m); }}
                                title="Alterar/Editar Matéria"
                              />
                              <ActionButton
                                variant="delete"
                                size="sm"
                                onClick={(e) => { e.stopPropagation(); handleDeleteMateria(m.id!); }}
                                title="Excluir Matéria"
                              />
                            </div>
                          )}

                          <div className="flex flex-col items-center">
                            <span className="text-2xl font-black text-[#C62828]">{m.credit_hours}</span>
                            <span className="text-[10px] font-bold text-[#8C8379] uppercase">Horas</span>
                          </div>
                        </div>
                      </div>

                      <p className="text-sm text-[#5C564F] mb-6 line-clamp-2 italic">{m.description || "Sem ementa cadastrada."}</p>

                      <div className="mt-auto pt-6 border-t border-[#F2EFE9] flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="flex items-center gap-1.5 text-[#C62828]">
                            <span className="material-symbols-outlined text-[18px]">picture_as_pdf</span>
                            <span className="text-xs font-bold">{m.total_presentations || 0}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[#2E7D32]">
                            <span className="material-symbols-outlined text-[18px]">movie</span>
                            <span className="text-xs font-bold">{m.total_videos || 0}</span>
                          </div>
                        </div>
                        <button
                          onClick={() => handleViewDetails(m)}
                          className="px-4 py-2 rounded-xl bg-brand-dark text-white text-xs font-black uppercase tracking-wider hover:bg-primary transition-all shadow-md active:scale-90"
                        >
                          Explorar
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                {materias.length === 0 && <div className="col-span-full py-20 text-center text-[#8C8379] font-medium italic border-2 border-dashed border-[#D6CFC7] rounded-3xl">Nenhuma matéria no acervo.</div>}
              </div>
            </section>

            <section className="rounded-2xl border border-black/10 bg-brand-dark text-white shadow-xl overflow-hidden">
              <div className="px-6 py-4 bg-white/5 border-b border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#C62828] text-2xl">schedule</span>
                  <div>
                    <h3 className="text-lg font-black leading-tight">Cronograma de Instrução</h3>
                    <p className="text-xs text-stone-400">Planejamento e histórico das instruções ministradas</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {/* Seletor / Filtro por Mês */}
                  <div className="flex items-center gap-2 bg-white/10 px-3 py-1.5 rounded-xl border border-white/10">
                    <span className="text-xs font-bold text-stone-300 uppercase">Mês Ref:</span>
                    <input
                      type="month"
                      value={filtroMesCronograma === 'todos' ? '' : filtroMesCronograma}
                      onChange={e => setFiltroMesCronograma(e.target.value || 'todos')}
                      className="bg-transparent font-black text-xs text-white focus:outline-none cursor-pointer"
                    />
                    {filtroMesCronograma !== 'todos' && (
                      <button
                        onClick={() => setFiltroMesCronograma('todos')}
                        className="text-[10px] uppercase font-black px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 text-white transition-all"
                        title="Ver todas as instruções"
                      >
                        Ver Todas
                      </button>
                    )}
                  </div>

                  {profile?.p_instrucao === 'editor' && (
                    <button
                      onClick={() => setMainTab('cadastros')}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-[#2E7D32] hover:bg-[#205722] text-white rounded-xl text-xs font-black uppercase transition-all shadow-md"
                    >
                      <span className="material-symbols-outlined text-sm">event</span>
                      Agendar Instrução
                    </button>
                  )}
                </div>
              </div>
              <div className="p-6 space-y-4">
                {(() => {
                  const filteredTrainings = trainings.filter(t => {
                    if (filtroMesCronograma === 'todos') return true;
                    return t.date && t.date.startsWith(filtroMesCronograma);
                  });

                  if (filteredTrainings.length === 0) {
                    return (
                      <div className="text-center py-12 text-stone-400 space-y-2">
                        <span className="material-symbols-outlined text-4xl text-stone-500">event_busy</span>
                        <p className="font-bold text-sm">
                          Nenhum treinamento encontrado para {filtroMesCronograma !== 'todos' ? `o mês ${filtroMesCronograma}` : 'o cronograma'}.
                        </p>
                      </div>
                    );
                  }

                  return filteredTrainings.map(t => {
                  const statusInfo = STATUS_INSTRUCAO[t.status] || STATUS_INSTRUCAO.Scheduled;
                  return (
                  <div key={t.id} className="flex flex-col bg-white/5 rounded-xl p-4 border border-white/5 hover:bg-white/10 transition-all group gap-3">
                    <div className="flex items-center gap-4">
                      <div className="flex flex-col items-center justify-center size-14 bg-white text-[#2D2926] rounded-xl flex-shrink-0">
                        <span className="text-xs font-bold opacity-60 leading-none">DIA</span>
                        <span className="text-2xl font-black leading-none">{t.date.split('-')[2]}</span>
                      </div>
                      <div className="flex flex-1 flex-col truncate">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h5 className="text-base font-black truncate">
                            {t.tema || t.materia?.tema || t.materia?.name || "Treinamento"}
                          </h5>
                          <span
                            className="text-[9px] font-black px-2 py-0.5 rounded-full uppercase"
                            style={{ backgroundColor: statusInfo.fundo, color: statusInfo.cor }}
                          >
                            {statusInfo.icone} {statusInfo.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-sm opacity-70">
                          <span className="flex items-center gap-1 whitespace-nowrap">
                            <span className="material-symbols-outlined text-[16px]">schedule</span>
                            {t.time}{t.end_time ? ` — ${t.end_time}` : ''}
                          </span>
                          <span className="flex items-center gap-1">
                            <span className="material-symbols-outlined text-[16px]">person</span>
                            {t.instructor}
                          </span>
                          {t.completed_by && (
                            <span className="text-emerald-400 font-bold text-xs flex items-center gap-0.5">
                              <span className="material-symbols-outlined text-[14px]">verified</span>
                              {t.completed_by}
                            </span>
                          )}
                        </div>
                        {t.observacoes && (
                          <div className="mt-1 text-xs opacity-80 italic bg-white/5 px-2 py-1 rounded">
                            <strong>Obs:</strong> {t.observacoes}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {profile?.p_instrucao === 'editor' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setTrainingToEdit(t)}
                              className="size-8 rounded-lg bg-blue-500/20 hover:bg-blue-500 text-blue-200 hover:text-white flex items-center justify-center transition-all cursor-pointer"
                              title="Editar Instrução Marcada"
                            >
                              <span className="material-symbols-outlined text-sm">edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setTrainingResultModal(t);
                                setResStatus(t.status || 'concluida');
                                setResObservacoes(t.observacoes || '');
                              }}
                              className="size-8 rounded-lg bg-emerald-500/20 hover:bg-emerald-500 text-emerald-200 hover:text-white flex items-center justify-center transition-all cursor-pointer"
                              title="Registrar Resultado / Observação"
                            >
                              <span className="material-symbols-outlined text-sm">edit_note</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTraining(t.id!)}
                              className="size-8 rounded-lg bg-red-500/20 hover:bg-red-500 text-red-200 hover:text-white flex items-center justify-center transition-all cursor-pointer"
                              title="Remover Treinamento"
                            >
                              <span className="material-symbols-outlined text-sm">delete</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    {t.location && (
                      <div className="flex items-center gap-2 pt-2 border-t border-white/10 flex-wrap">
                        <div className="flex items-center gap-1.5 text-xs opacity-70 flex-1 min-w-0">
                          <span className="material-symbols-outlined text-[15px] flex-shrink-0">location_on</span>
                          <span className="truncate">{t.location}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t.location)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600/80 hover:bg-blue-600 text-white text-[10px] font-black uppercase transition-all"
                            title="Abrir no Google Maps"
                          >
                            <span className="material-symbols-outlined text-[13px]">map</span>
                            Maps
                          </a>
                          <a
                            href={`https://waze.com/ul?q=${encodeURIComponent(t.location)}&navigate=yes`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/80 hover:bg-sky-500 text-white text-[10px] font-black uppercase transition-all"
                            title="Abrir no Waze"
                          >
                            <span className="material-symbols-outlined text-[13px]">navigation</span>
                            Waze
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                  );
                  });
                })()}
              </div>
            </section>

          </div>
        )}

        {/* TAB: CADASTROS E AGENDAMENTOS */}
        {mainTab === 'cadastros' && (
          <div className="mx-auto max-w-4xl space-y-6 animate-in fade-in duration-300">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-[#D6CFC7] p-6 shadow-sm flex flex-col justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="size-11 rounded-xl bg-primary flex items-center justify-center text-on-primary shrink-0">
                    <span className="material-symbols-outlined">library_add</span>
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-[#2D2926]">Acervo Técnico</h3>
                    <p className="text-xs text-[#8C8379] mt-1">Cadastre novas matérias, ementas, slides e vídeos didáticos.</p>
                  </div>
                </div>
                {profile?.p_instrucao === 'editor' ? (
                  <button
                    type="button"
                    onClick={() => setIsMateriaDrawerOpen(true)}
                    className="w-full py-3 bg-primary text-on-primary rounded-xl text-xs font-black uppercase tracking-wider shadow-md hover:brightness-110 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">add</span>
                    Cadastrar Nova Matéria
                  </button>
                ) : (
                  <span className="text-xs font-bold text-amber-700 bg-amber-50 px-3 py-2 rounded-lg text-center">Apenas leitura</span>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-[#D6CFC7] p-6 shadow-sm flex flex-col justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="size-11 rounded-xl bg-[#2E7D32] flex items-center justify-center text-white shrink-0">
                    <span className="material-symbols-outlined">event</span>
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-[#2D2926]">Cronograma de Instrução</h3>
                    <p className="text-xs text-[#8C8379] mt-1">Agende datas, horários, locais e instrutores responsáveis.</p>
                  </div>
                </div>
                {profile?.p_instrucao === 'editor' ? (
                  <button
                    type="button"
                    onClick={() => setIsAgendamentoDrawerOpen(true)}
                    className="w-full py-3 bg-[#2E7D32] text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-md hover:brightness-110 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">add</span>
                    Agendar Instrução
                  </button>
                ) : (
                  <span className="text-xs font-bold text-amber-700 bg-amber-50 px-3 py-2 rounded-lg text-center">Apenas leitura</span>
                )}
              </div>
            </div>

            <FormWindow
              isOpen={isMateriaDrawerOpen}
              onClose={() => setIsMateriaDrawerOpen(false)}
              variant="drawer"
              size="lg"
              title="Cadastrar Nova Matéria"
              subtitle="Adicione uma matéria ao acervo técnico B3"
              icon="library_add"
              hideFooter
            >

              {profile?.p_instrucao === 'editor' ? (
                <div className="p-8 space-y-6">
                  {/* Basic Info */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="flex flex-col gap-2">
                      <label className="text-sm font-bold uppercase tracking-wider text-[#8C8379]">Nome da Matéria *</label>
                      <input
                        value={nome} onChange={e => setNome(e.target.value)}
                        className="h-12 rounded-xl border-2 border-[#E5E1DA] bg-white px-4 text-[#2D2926] placeholder:text-[#C4BEB7] focus:border-[#C62828] focus:ring-0 transition-all outline-none"
                        placeholder="Ex: APH Básico"
                      />
                    </div>

                    <div className="flex flex-col gap-2">
                      <label className="text-sm font-bold uppercase tracking-wider text-[#8C8379]">Carga Horária (h) *</label>
                      <input
                        type="number" value={cargaHoraria} onChange={e => setCargaHoraria(e.target.value)}
                        className="h-12 rounded-xl border-2 border-[#E5E1DA] bg-white px-4 text-[#2D2926] placeholder:text-[#C4BEB7] focus:border-[#C62828] focus:ring-0 transition-all outline-none"
                        placeholder="Ex: 40"
                      />
                    </div>
                    <div className="flex flex-col gap-2">
                      <label className="text-sm font-bold uppercase tracking-wider text-[#8C8379]">Categoria</label>
                      <select
                        value={categoria} onChange={e => setCategoria(e.target.value)}
                        className="h-12 rounded-xl border-2 border-[#E5E1DA] bg-white px-4 text-[#2D2926] focus:border-[#C62828] outline-none"
                      >
                        <option>Geral</option>
                        <option>APH</option>
                        <option>Combate a Incêndio</option>
                        <option>Salvamento</option>
                        <option>Operações Especiais</option>
                        <option>Prevenção</option>
                        <option>Administrativa</option>
                      </select>
                    </div>
                    <div className="flex flex-col gap-2">
                      <label className="text-sm font-bold uppercase tracking-wider text-[#8C8379]">Nível</label>
                      <select
                        value={nivel} onChange={e => setNivel(e.target.value as any)}
                        className="h-12 rounded-xl border-2 border-[#E5E1DA] bg-white px-4 text-[#2D2926] focus:border-[#C62828] outline-none"
                      >
                        <option value="basico">Básico</option>
                        <option value="intermediario">Intermediário</option>
                        <option value="avancado">Avançado</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <label className="text-sm font-bold uppercase tracking-wider text-[#8C8379]">Descrição / Ementa</label>
                    <textarea
                      value={descricao} onChange={e => setDescricao(e.target.value)}
                      rows={3} className="rounded-xl border-2 border-[#E5E1DA] bg-white p-4 text-[#2D2926] focus:border-[#C62828] outline-none resize-none"
                      placeholder="Descreva o conteúdo programático..."
                    />
                  </div>

                  {/* Materials Section - Links */}
                  <div className="space-y-6 pt-4 border-t border-[#E5E1DA]">
                    <h4 className="text-lg font-black text-[#2D2926] flex items-center gap-2">
                      <span className="material-symbols-outlined text-[#C62828]">link</span>
                      Links de Slides e Vídeos
                    </h4>

                    {/* Cadastrar Link de Slide */}
                    <div className="bg-[#FAF9F7] p-4 rounded-xl border border-[#E5E1DA] space-y-3">
                      <span className="text-xs font-black uppercase text-[#C62828] flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-base">slideshow</span>
                        Link de Apresentação / Slides (Canva, Drive, PDF)
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          placeholder="Título do Slide (Ex: Aula 01 - APH)"
                          value={newSlideTitle}
                          onChange={e => setNewSlideTitle(e.target.value)}
                          className="h-10 rounded-lg border border-[#D6CFC7] bg-white px-3 text-xs outline-none focus:border-[#C62828]"
                        />
                        <input
                          type="url"
                          placeholder="URL / Link (https://...)"
                          value={newSlideUrl}
                          onChange={e => setNewSlideUrl(e.target.value)}
                          className="h-10 rounded-lg border border-[#D6CFC7] bg-white px-3 text-xs outline-none focus:border-[#C62828]"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleAddSlideLink}
                        className="w-full h-9 rounded-lg bg-[#C62828] text-white text-xs font-bold flex items-center justify-center gap-1 hover:bg-[#A32020] transition-colors"
                      >
                        <span className="material-symbols-outlined text-sm">add_link</span>
                        Adicionar Link de Slide
                      </button>

                      {pendingSlideLinks.length > 0 && (
                        <div className="space-y-1.5 pt-2">
                          {pendingSlideLinks.map((slide, i) => (
                            <div key={i} className="flex items-center justify-between bg-white border border-[#E5E1DA] rounded-lg px-3 py-2 text-xs">
                              <div className="flex flex-col truncate pr-2">
                                <span className="font-bold text-[#2D2926] truncate">{slide.title}</span>
                                <span className="text-[10px] text-blue-600 truncate">{slide.url}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setPendingSlideLinks(pendingSlideLinks.filter((_, idx) => idx !== i))}
                                className="text-red-500 material-symbols-outlined text-base hover:scale-110 transition-transform"
                                title="Remover"
                              >
                                cancel
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Cadastrar Link de Vídeo */}
                    <div className="bg-[#FAF9F7] p-4 rounded-xl border border-[#E5E1DA] space-y-3">
                      <span className="text-xs font-black uppercase text-[#2E7D32] flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-base">smart_display</span>
                        Link de Vídeo Didático (YouTube, Drive, Vimeo)
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          placeholder="Título do Vídeo (Ex: Prática RCP)"
                          value={newVideoTitle}
                          onChange={e => setNewVideoTitle(e.target.value)}
                          className="h-10 rounded-lg border border-[#D6CFC7] bg-white px-3 text-xs outline-none focus:border-[#2E7D32]"
                        />
                        <input
                          type="url"
                          placeholder="URL / Link (https://...)"
                          value={newVideoUrl}
                          onChange={e => setNewVideoUrl(e.target.value)}
                          className="h-10 rounded-lg border border-[#D6CFC7] bg-white px-3 text-xs outline-none focus:border-[#2E7D32]"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleAddVideoLink}
                        className="w-full h-9 rounded-lg bg-[#2E7D32] text-white text-xs font-bold flex items-center justify-center gap-1 hover:bg-[#205722] transition-colors"
                      >
                        <span className="material-symbols-outlined text-sm">add_link</span>
                        Adicionar Link de Vídeo
                      </button>

                      {pendingVideoLinks.length > 0 && (
                        <div className="space-y-1.5 pt-2">
                          {pendingVideoLinks.map((vid, i) => (
                            <div key={i} className="flex items-center justify-between bg-white border border-[#E5E1DA] rounded-lg px-3 py-2 text-xs">
                              <div className="flex flex-col truncate pr-2">
                                <span className="font-bold text-[#2D2926] truncate">{vid.title}</span>
                                <span className="text-[10px] text-green-700 truncate">{vid.url}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setPendingVideoLinks(pendingVideoLinks.filter((_, idx) => idx !== i))}
                                className="text-red-500 material-symbols-outlined text-base hover:scale-110 transition-transform"
                                title="Remover"
                              >
                                cancel
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={handleSaveMateria} disabled={uploading}
                    className={`w-full h-14 rounded-2xl bg-[#C62828] text-white font-black text-lg flex items-center justify-center gap-3 shadow-lg shadow-red-200 hover:bg-[#A32020] transition-all active:scale-95 disabled:bg-gray-400 disabled:shadow-none mt-4`}
                  >
                    {uploading ? (
                      <>
                        <div className="size-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                        Processando Matéria...
                      </>
                    ) : (
                      <>
                        <span className="material-symbols-outlined">auto_stories</span>
                        Cadastrar Matéria
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="p-8">
                  <div className="p-6 bg-amber-50 border border-amber-100 rounded-xl text-center">
                    <span className="material-symbols-outlined text-amber-500 text-4xl mb-3">lock</span>
                    <h4 className="text-lg font-bold text-[#2D2926]">Acesso Restrito</h4>
                    <p className="text-sm text-[#8C8379] mt-1">Você não tem permissão para cadastrar novas matérias.</p>
                  </div>
                </div>
              )}
            </FormWindow>

            <FormWindow
              isOpen={isAgendamentoDrawerOpen}
              onClose={() => setIsAgendamentoDrawerOpen(false)}
              variant="drawer"
              size="lg"
              title="Agendar Instrução"
              subtitle="Lance uma nova instrução no cronograma"
              icon="event"
              hideFooter
            >
              {profile?.p_instrucao === 'editor' ? (
                <div className="p-8 grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="flex flex-col gap-2">
                    <label className="text-sm font-bold uppercase tracking-wider text-[#8C8379]">Data *</label>
                    <input type="date" value={trainingDate} onChange={e => setTrainingDate(e.target.value)} className="h-12 rounded-xl border-2 border-[#E5E1DA] bg-white px-4 text-sm focus:border-[#2E7D32] outline-none" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-2">
                      <label className="text-xs font-bold uppercase tracking-wider text-[#8C8379]">Horário Início *</label>
                      <input type="time" value={trainingTime} onChange={e => setTrainingTime(e.target.value)} className="h-12 rounded-xl border-2 border-[#E5E1DA] bg-white px-3 text-sm focus:border-[#2E7D32] outline-none" />
                    </div>
                    <div className="flex flex-col gap-2">
                      <label className="text-xs font-bold uppercase tracking-wider text-[#8C8379]">Horário Fim</label>
                      <input type="time" value={trainingEndTime} onChange={e => setTrainingEndTime(e.target.value)} className="h-12 rounded-xl border-2 border-[#E5E1DA] bg-white px-3 text-sm focus:border-[#2E7D32] outline-none" />
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 md:col-span-2">
                    <label className="text-sm font-bold uppercase tracking-wider text-[#8C8379]">Endereço / Local da Instrução</label>
                    <input
                      type="text"
                      value={trainingLocation}
                      onChange={e => setTrainingLocation(e.target.value)}
                      className="h-12 rounded-xl border-2 border-[#E5E1DA] bg-white px-4 text-sm focus:border-[#2E7D32] outline-none"
                      placeholder="Ex: 7º BBM - Rua José Júlio da Silva, Araquari/SC"
                    />
                  </div>
                  <div className="flex flex-col gap-2 md:col-span-2">
                    <label className="text-sm font-bold uppercase tracking-wider text-[#8C8379]">Tema da Instrução</label>
                    <input
                      type="text"
                      value={tema}
                      onChange={e => setTema(e.target.value)}
                      className="h-12 rounded-xl border-2 border-[#E5E1DA] bg-white px-4 text-sm focus:border-[#2E7D32] outline-none"
                      placeholder="Ex: Primeiros Socorros em Trauma"
                    />
                  </div>
                  <div className="flex flex-col gap-2 md:col-span-2">
                    <label className="text-sm font-bold uppercase tracking-wider text-[#8C8379]">Matéria *</label>
                    <select value={selectedMateriaId} onChange={e => setSelectedMateriaId(e.target.value)} className="h-12 rounded-xl border-2 border-[#E5E1DA] bg-white px-4 text-sm focus:border-[#2E7D32] outline-none">
                      <option value="">Selecione a matéria...</option>
                      {materias.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </div>
                  <div className="flex flex-col gap-2 md:col-span-2">
                    <label className="text-sm font-bold uppercase tracking-wider text-[#8C8379]">Instrutor Responsável *</label>
                    <input value={trainingInstructor} onChange={e => setTrainingInstructor(e.target.value)} className="h-12 rounded-xl border-2 border-[#E5E1DA] bg-white px-4 text-sm focus:border-[#2E7D32] outline-none" placeholder="Nome Completo / Posto ou Graduação" />
                  </div>
                  <button onClick={handleSchedule} className="md:col-span-2 h-14 rounded-2xl bg-[#2E7D32] text-white font-black text-lg flex items-center justify-center gap-2 hover:bg-[#205722] transition-all shadow-lg active:scale-95">
                    <span className="material-symbols-outlined">calendar_month</span>
                    Lançar Cronograma
                  </button>
                </div>
              ) : (
                <div className="p-8">
                  <div className="p-6 bg-amber-50 border border-amber-100 rounded-xl text-center">
                    <span className="material-symbols-outlined text-amber-500 text-4xl mb-3">lock</span>
                    <h4 className="text-lg font-bold text-[#2D2926]">Acesso Restrito</h4>
                    <p className="text-sm text-[#8C8379] mt-1">Você não tem permissão para agendar instruções.</p>
                  </div>
                </div>
              )}
            </FormWindow>

          </div>
        )}

        {/* TAB: FORMAÇÃO */}
        {mainTab === 'formacao' && (
          <div className="space-y-6 max-w-[1600px] mx-auto animate-in fade-in duration-300">
            {/* Resumo Cards */}
            {cursosResumo && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-white p-6 rounded-2xl border border-[#D6CFC7] shadow-md flex items-center justify-between">
                  <div>
                    <span className="text-xs font-black uppercase text-[#8C8379] tracking-wider">Total de Cursos</span>
                    <h4 className="text-3xl font-black text-[#2D2926] mt-1">{cursosResumo.total || 0}</h4>
                  </div>
                  <div className="size-12 rounded-xl bg-stone-100 flex items-center justify-center text-stone-500">
                    <span className="material-symbols-outlined text-2xl">school</span>
                  </div>
                </div>
                <div className="bg-white p-6 rounded-2xl border border-[#D6CFC7] shadow-md flex items-center justify-between">
                  <div>
                    <span className="text-xs font-black uppercase text-[#8C8379] tracking-wider">Qualificações Válidas</span>
                    <h4 className="text-3xl font-black text-emerald-600 mt-1">{cursosResumo.validos || 0}</h4>
                  </div>
                  <div className="size-12 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600">
                    <span className="material-symbols-outlined text-2xl">verified</span>
                  </div>
                </div>
                <div className="bg-white p-6 rounded-2xl border border-[#D6CFC7] shadow-md flex items-center justify-between">
                  <div>
                    <span className="text-xs font-black uppercase text-[#8C8379] tracking-wider">Certificados Expirados</span>
                    <h4 className="text-3xl font-black text-red-600 mt-1">{cursosResumo.expirados || 0}</h4>
                  </div>
                  <div className="size-12 rounded-xl bg-red-50 flex items-center justify-center text-red-600">
                    <span className="material-symbols-outlined text-2xl">warning</span>
                  </div>
                </div>
              </div>
            )}

            {/* Filters and List */}
            <div className="bg-white p-6 rounded-2xl border border-[#D6CFC7] shadow-md space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F2EFE9] pb-4">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#C62828] text-2xl font-black">assignment_ind</span>
                  <h3 className="text-xl font-black text-[#2D2926]">Registros de Capacitação</h3>
                </div>
                {!canViewAllCursos && (
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 bg-amber-50 px-3 py-1 rounded-full border border-amber-200 flex items-center gap-1">
                    <span className="material-symbols-outlined text-xs">lock</span>
                    Visualização Restrita ao seu Perfil
                  </span>
                )}
              </div>

              {/* Filter controls */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-rustic-brown/40 material-symbols-outlined text-[18px]">search</span>
                  <input
                    value={filtroSiglaCurso}
                    onChange={(e) => setFiltroSiglaCurso(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#D6CFC7] bg-[#FAF9F7]/30 text-sm focus:border-[#C62828] outline-none"
                    placeholder="Buscar por sigla (CFO, CBT...)"
                    type="text"
                  />
                </div>
                {canViewAllCursos ? (
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-rustic-brown/40 material-symbols-outlined text-[18px]">badge</span>
                    <input
                      value={filtroMatricula}
                      onChange={(e) => setFiltroMatricula(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#D6CFC7] bg-[#FAF9F7]/30 text-sm focus:border-[#C62828] outline-none"
                      placeholder="Filtrar por matrícula..."
                      type="text"
                    />
                  </div>
                ) : (
                  <div className="w-full h-11 px-4 rounded-lg border border-[#D6CFC7] bg-gray-50 text-sm flex items-center text-gray-500 font-medium">
                    Matrícula: {personnel.find(p => p.email === user?.email)?.matricula || '—'}
                  </div>
                )}
                <select
                  value={filtroCategoria}
                  onChange={(e) => setFiltroCategoria(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-lg border border-[#D6CFC7] bg-[#FAF9F7]/30 text-sm focus:border-[#C62828] outline-none font-medium"
                >
                  <option value="">Todas Categorias</option>
                  <option value="Operacional">Operacional</option>
                  <option value="Administrativo">Administrativo</option>
                  <option value="Saúde">Saúde</option>
                  <option value="Liderança">Liderança</option>
                  <option value="Especialização Técnica">Especialização Técnica</option>
                  <option value="Outros">Outros</option>
                </select>
              </div>

              {/* Table */}
              {cursosLoading ? (
                <div className="text-center py-12">
                  <div className="animate-spin w-8 h-8 border-4 border-[#C62828] border-t-transparent rounded-full mx-auto mb-2"></div>
                  <p className="text-xs text-[#8C8379] font-bold">Carregando capacitações...</p>
                </div>
              ) : filteredCursos.length === 0 ? (
                <div className="text-center py-20 text-[#8C8379] font-medium italic border-2 border-dashed border-[#D6CFC7] rounded-3xl">
                  Nenhum registro de curso encontrado com os filtros aplicados.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#D6CFC7]">
                  <table className="w-full text-sm border-collapse text-left">
                    <thead className="bg-[#FAF9F7] border-b border-[#D6CFC7] text-xs font-black uppercase text-[#8C8379]">
                      <tr>
                        <th className="py-3 px-4">Militar</th>
                        {canViewAllCursos && <th className="py-3 px-4">Matrícula</th>}
                        <th className="py-3 px-4">Curso</th>
                        <th className="py-3 px-4">Categoria</th>
                        <th className="py-3 px-4">Data Conclusão</th>
                        <th className="py-3 px-4">Validade</th>
                        <th className="py-3 px-4 text-center">Certificado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E1DA]">
                      {filteredCursos.map(c => {
                        const isExpired = c.expiry_date ? new Date(c.expiry_date) < new Date() : false;
                        return (
                          <tr key={c.id} className="hover:bg-[#FAF9F7]/50 transition-colors">
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2">
                                <div className="size-8 rounded-lg bg-stone-100 flex items-center justify-center text-[#2D2926]">
                                  <span className="material-symbols-outlined text-[16px]">person</span>
                                </div>
                                <div>
                                  <span className="font-bold block text-[#2D2926]">{c.personnel_name}</span>
                                  {c.personnel_war_name && (
                                    <span className="text-[10px] text-[#8C8379] font-medium">({c.personnel_rank} {c.personnel_war_name})</span>
                                  )}
                                </div>
                              </div>
                            </td>
                            {canViewAllCursos && (
                              <td className="py-3.5 px-4 font-bold text-xs text-[#5C564F]">{c.personnel_matricula || '—'}</td>
                            )}
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2">
                                {c.sigla_curso && (
                                  <span className="text-[10px] font-black bg-[#C62828]/10 text-[#C62828] border border-[#C62828]/20 px-2 py-0.5 rounded-full">{c.sigla_curso}</span>
                                )}
                                <span className="font-bold text-[#2D2926]">{c.course_name}</span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-xs font-semibold text-[#5C564F]">{c.category}</td>
                            <td className="py-3.5 px-4 text-xs text-[#5C564F]">
                              {new Date(c.completion_date).toLocaleDateString('pt-BR')}
                            </td>
                            <td className="py-3.5 px-4 text-xs">
                              {c.expiry_date ? (
                                <span className={`font-bold px-2 py-0.5 rounded-full text-[10px] ${isExpired ? 'bg-red-100 text-red-700 font-black animate-pulse' : 'bg-green-100 text-green-700'}`}>
                                  {new Date(c.expiry_date).toLocaleDateString('pt-BR')} {isExpired ? '(EXPIRADO)' : ''}
                                </span>
                              ) : (
                                <span className="text-gray-400">Sem validade</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              {c.certificate_url ? (
                                <a
                                  href={c.certificate_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex size-8 rounded-lg bg-[#FAF9F7] border border-[#D6CFC7] items-center justify-center text-[#C62828] hover:bg-[#C62828] hover:text-white transition-all shadow-sm"
                                  title="Baixar ou Ver Certificado"
                                >
                                  <span className="material-symbols-outlined text-[18px]">open_in_new</span>
                                </a>
                              ) : (
                                <span className="text-gray-300 text-xs italic">Não enviado</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Details Modal */}
      {selectedMateria && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[#2D2926]/80 backdrop-blur-sm" onClick={() => setSelectedMateria(null)}></div>
          <div className="relative w-full max-w-4xl bg-[#FAF9F7] rounded-3xl shadow-2xl overflow-hidden flex flex-col h-[85vh]">
            {/* Modal Header */}
            <div className="px-8 py-6 bg-white border-b border-[#E5E1DA] flex flex-col gap-4">
              <div className="flex items-start justify-between">
                <div className="flex flex-col">
                  <div className="flex items-center gap-3">
                    <span className="px-3 py-1 bg-[#C62828] text-white text-[10px] font-black uppercase rounded-full tracking-widest">{selectedMateria.category}</span>
                    <span className="px-3 py-1 bg-[#2D2926] text-white text-[10px] font-black uppercase rounded-full tracking-widest">{selectedMateria.level}</span>
                  </div>
                  <h2 className="text-3xl font-black text-[#2D2926] mt-2">{selectedMateria.name}</h2>
                  <p className="text-[#8C8379] font-bold mt-1 text-sm flex items-center gap-2">
                    <span className="material-symbols-outlined text-sm">monitoring</span>
                    Base de Conhecimento • {selectedMateria.credit_hours} horas de instrução
                  </p>
                </div>
                <button onClick={() => setSelectedMateria(null)} className="size-12 rounded-2xl bg-[#E5E1DA] flex items-center justify-center text-[#4A443F] hover:bg-[#C62828] hover:text-white transition-all">
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>

              {/* Tabs */}
              <div className="flex items-center gap-1 p-1 bg-[#F2EFE9] rounded-2xl self-start">
                <button onClick={() => setActiveTab('info')} className={`px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${activeTab === 'info' ? 'bg-white text-[#2D2926] shadow-sm' : 'text-[#8C8379] hover:text-[#4A443F]'}`}>Ementa</button>
                <button onClick={() => setActiveTab('apresentacoes')} className={`px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${activeTab === 'apresentacoes' ? 'bg-white text-[#C62828] shadow-sm' : 'text-[#8C8379] hover:text-[#4A443F]'}`}>Apresentações ({materiaApresentacoes.length})</button>
                <button onClick={() => setActiveTab('videos')} className={`px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${activeTab === 'videos' ? 'bg-white text-[#2E7D32] shadow-sm' : 'text-[#8C8379] hover:text-[#4A443F]'}`}>Vídeos ({materiaVideos.length})</button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-8 bg-white/40">
              {activeTab === 'info' && (
                <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2">
                  <div className="space-y-3">
                    <h4 className="text-sm font-black uppercase tracking-widest text-[#C62828]">Descrição do Conteúdo</h4>
                    <p className="text-lg text-[#4A443F] leading-relaxed italic border-l-4 border-[#C62828] pl-6 bg-white py-6 rounded-r-2xl">
                      &quot;{selectedMateria.description || "Nenhuma ementa detalhada disponível para esta matéria."}&quot;
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="bg-white p-6 rounded-2xl border border-[#E5E1DA]">
                      <h5 className="text-xs font-black uppercase text-[#8C8379] mb-4">Corpo Docente</h5>
                      <div className="flex items-center gap-4">
                        <div className="size-14 rounded-2xl bg-[#F2EFE9] flex items-center justify-center text-[#C62828]">
                          <span className="material-symbols-outlined text-3xl">school</span>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-lg font-black">{selectedMateria.instructor || "Não definido"}</span>
                          <span className="text-xs font-bold text-[#8C8379]">Instrutor Principal</span>
                        </div>
                      </div>
                    </div>
                    <div className="bg-white p-6 rounded-2xl border border-[#E5E1DA]">
                      <h5 className="text-xs font-black uppercase text-[#8C8379] mb-4">Notas Internas</h5>
                      <p className="text-sm text-[#5C564F]">{selectedMateria.notes || "Nenhuma observação adicional registrada."}</p>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'apresentacoes' && (
                <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2">
                  {profile?.p_instrucao === 'editor' && (
                    <div className="bg-red-50 border border-red-100 rounded-2xl p-4 space-y-3">
                      <span className="text-xs font-black uppercase text-[#C62828] flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-base">add_link</span>
                        Cadastrar Novo Link de Slides
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input type="text" placeholder="Título (Ex: Aula 01 - APH)" value={modalSlideTitle} onChange={e => setModalSlideTitle(e.target.value)} className="h-10 rounded-lg border border-[#D6CFC7] bg-white px-3 text-xs outline-none focus:border-[#C62828]" />
                        <input type="url" placeholder="URL do Slide (https://...)" value={modalSlideUrl} onChange={e => setModalSlideUrl(e.target.value)} className="h-10 rounded-lg border border-[#D6CFC7] bg-white px-3 text-xs outline-none focus:border-[#C62828]" />
                      </div>
                      <button onClick={handleAddModalSlideLink} className="w-full h-9 rounded-lg bg-[#C62828] text-white text-xs font-bold flex items-center justify-center gap-1 hover:bg-[#A32020] transition-colors">
                        <span className="material-symbols-outlined text-sm">add</span> Adicionar Link
                      </button>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {materiaApresentacoes.map(pres => (
                      <div key={pres.id} className="bg-white border border-[#E5E1DA] rounded-2xl p-5 hover:border-[#C62828] hover:shadow-lg transition-all flex flex-col gap-3">
                        <div className="flex items-start gap-3">
                          <div className="size-11 rounded-xl bg-red-50 text-[#C62828] flex items-center justify-center flex-shrink-0">
                            <span className="material-symbols-outlined">slideshow</span>
                          </div>
                          <div className="flex flex-col min-w-0">
                            <h5 className="text-sm font-black text-[#2D2926] leading-tight">{pres.title}</h5>
                            <span className="text-[10px] text-blue-600 truncate mt-0.5">{pres.file_url}</span>
                          </div>
                        </div>
                        <div className="flex gap-2 mt-auto">
                          <a href={pres.file_url} target="_blank" rel="noreferrer" className="flex-1 h-10 rounded-lg bg-[#2D2926] text-white text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-1 hover:bg-[#C62828] transition-colors">
                            <span className="material-symbols-outlined text-sm">open_in_new</span>Acessar Slides
                          </a>
                          {profile?.p_instrucao === 'editor' && (
                            <button onClick={() => handleDeleteApresentacao(pres.id!, pres.materia_id)} className="size-10 rounded-lg border-2 border-[#E5E1DA] text-[#8C8379] flex items-center justify-center hover:border-red-500 hover:text-red-500 transition-all">
                              <span className="material-symbols-outlined text-sm">delete</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  {materiaApresentacoes.length === 0 && <div className="py-16 text-center opacity-40 italic">Nenhum link de slides cadastrado para esta matéria.</div>}
                </div>
              )}

              {activeTab === 'videos' && (
                <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2">
                  {profile?.p_instrucao === 'editor' && (
                    <div className="bg-green-50 border border-green-100 rounded-2xl p-4 space-y-3">
                      <span className="text-xs font-black uppercase text-[#2E7D32] flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-base">add_link</span>
                        Cadastrar Novo Link de Vídeo
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input type="text" placeholder="Título (Ex: Prática RCP)" value={modalVideoTitle} onChange={e => setModalVideoTitle(e.target.value)} className="h-10 rounded-lg border border-[#D6CFC7] bg-white px-3 text-xs outline-none focus:border-[#2E7D32]" />
                        <input type="url" placeholder="URL do Vídeo (https://...)" value={modalVideoUrl} onChange={e => setModalVideoUrl(e.target.value)} className="h-10 rounded-lg border border-[#D6CFC7] bg-white px-3 text-xs outline-none focus:border-[#2E7D32]" />
                      </div>
                      <button onClick={handleAddModalVideoLink} className="w-full h-9 rounded-lg bg-[#2E7D32] text-white text-xs font-bold flex items-center justify-center gap-1 hover:bg-[#205722] transition-colors">
                        <span className="material-symbols-outlined text-sm">add</span> Adicionar Link
                      </button>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {materiaVideos.map(vid => (
                      <div key={vid.id} className="bg-white border border-[#E5E1DA] rounded-2xl p-5 hover:border-[#2E7D32] hover:shadow-lg transition-all flex flex-col gap-3">
                        <div className="flex items-start gap-3">
                          <div className="size-11 rounded-xl bg-green-50 text-[#2E7D32] flex items-center justify-center flex-shrink-0">
                            <span className="material-symbols-outlined">smart_display</span>
                          </div>
                          <div className="flex flex-col min-w-0">
                            <h5 className="text-sm font-black text-[#2D2926] leading-tight">{vid.title}</h5>
                            <span className="text-[10px] text-green-700 truncate mt-0.5">{vid.file_url || vid.video_url}</span>
                          </div>
                        </div>
                        <div className="flex gap-2 mt-auto">
                          <a href={vid.file_url || vid.video_url} target="_blank" rel="noreferrer" className="flex-1 h-10 rounded-lg bg-[#2E7D32] text-white text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-1 hover:bg-[#205722] transition-colors">
                            <span className="material-symbols-outlined text-sm">play_circle</span>Assistir Vídeo
                          </a>
                          <div className="flex gap-1">
                            <button className="size-10 rounded-lg border border-[#E5E1DA] flex items-center justify-center text-[#8C8379] hover:bg-[#C62828] hover:text-white hover:border-transparent transition-all" title="Copiar link">
                              <span className="material-symbols-outlined text-[18px]">content_copy</span>
                            </button>
                            {profile?.p_instrucao === 'editor' && (
                              <button
                                onClick={() => handleDeleteVideo(vid.id!, vid.materia_id)}
                                className="size-10 rounded-xl border border-[#E5E1DA] flex items-center justify-center text-[#8C8379] hover:bg-red-500 hover:text-white hover:border-transparent transition-all"
                              >
                                <span className="material-symbols-outlined text-[18px]">delete</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  {materiaVideos.length === 0 && <div className="py-20 text-center opacity-40 italic">Nenhum vídeo educativo vinculado a esta matéria.</div>}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Edição de Matéria B3 */}
      <ModalEdicao
        titulo="Editar Matéria de Instrução"
        aberto={editandoMateria}
        salvando={salvandoMateria}
        erro={erroMateria}
        onSalvar={handleSalvarEdicaoMateria}
        onCancelar={cancelarEdicaoMateria}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Nome da Matéria</label>
            <input
              value={materiaEditando?.name || ''}
              onChange={e => atualizarCampoMateria('name', e.target.value)}
              style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Categoria</label>
              <select
                value={materiaEditando?.category || 'Geral'}
                onChange={e => atualizarCampoMateria('category', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              >
                <option value="Geral">Geral</option>
                <option value="APH">APH</option>
                <option value="Combate a Incêndio">Combate a Incêndio</option>
                <option value="Salvamento">Salvamento</option>
                <option value="Operações Especiais">Operações Especiais</option>
                <option value="Prevenção">Prevenção</option>
                <option value="Administrativa">Administrativa</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Nível</label>
              <select
                value={materiaEditando?.level || 'basico'}
                onChange={e => atualizarCampoMateria('level', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              >
                <option value="basico">Básico</option>
                <option value="intermediario">Intermediário</option>
                <option value="avancado">Avançado</option>
              </select>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Carga Horária (h)</label>
              <input
                type="number"
                value={materiaEditando?.credit_hours || ''}
                onChange={e => atualizarCampoMateria('credit_hours', Number(e.target.value))}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Instrutor Responsável</label>
              <input
                value={materiaEditando?.instructor || ''}
                onChange={e => atualizarCampoMateria('instructor', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Descrição / Ementa</label>
            <textarea
              value={materiaEditando?.description || ''}
              onChange={e => atualizarCampoMateria('description', e.target.value)}
              rows={3}
              style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0', resize: 'none' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Observações</label>
            <input
              value={materiaEditando?.notes || ''}
              onChange={e => atualizarCampoMateria('notes', e.target.value)}
              style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
            />
          </div>
        </div>
      </ModalEdicao>

      {/* Modal de Edição da Instrução Marcada */}
      <ModalEditarInstrucao
        isOpen={!!trainingToEdit}
        onClose={() => setTrainingToEdit(null)}
        instrucao={trainingToEdit}
        materiasList={materias}
        onSuccess={() => loadData()}
      />

      {/* Modal de Conclusão / Resultado da Instrução */}
      {trainingResultModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-gray-100 my-8">
            <div className="bg-gradient-to-r from-emerald-800 to-slate-900 px-6 py-4 text-white flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-2xl text-emerald-400">assignment_turned_in</span>
                <div>
                  <h3 className="font-bold text-base">Registrar Resultado da Instrução</h3>
                  <p className="text-xs text-slate-300 truncate max-w-xs">{trainingResultModal.tema || trainingResultModal.materia?.name || 'Instrução'}</p>
                </div>
              </div>
              <button
                onClick={() => setTrainingResultModal(null)}
                type="button"
                className="text-white/80 hover:text-white bg-white/10 hover:bg-white/20 p-1.5 rounded-full transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-xl block">close</span>
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-2">
                  Status Final da Instrução
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {STATUS_RESULTADO_INSTRUCAO.map((item) => {
                    const selected = resStatus === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setResStatus(item.key)}
                        className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer"
                        style={{
                          border: selected ? `2px solid ${item.cor}` : '2px solid #e2e8f0',
                          background: selected ? item.fundo : 'white',
                          color: selected ? item.cor : '#64748b',
                        }}
                      >
                        <span>{item.icone}</span>
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-2">
                  Observações / Justificativas
                </label>
                <textarea
                  value={resObservacoes}
                  onChange={(e) => setResObservacoes(e.target.value)}
                  rows={3}
                  placeholder="Relate os tópicos ministrados, militares presentes ou motivo de cancelamento..."
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500 outline-none resize-vertical"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setTrainingResultModal(null)}
                  disabled={resSalvando}
                  className="px-4 py-2 border border-gray-300 text-gray-700 font-bold rounded-xl text-xs hover:bg-gray-50 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={resSalvando}
                  onClick={async () => {
                    setResSalvando(true);
                    try {
                      await atualizarInstrucao(trainingResultModal.id!, {
                        status: resStatus,
                        observacoes: resObservacoes,
                      });
                      toast.success('Resultado da instrução registrado com sucesso!');
                      setTrainingResultModal(null);
                      loadData();
                    } catch (err: any) {
                      toast.error('Erro ao salvar resultado: ' + (err?.message || 'Tente novamente'));
                    } finally {
                      setResSalvando(false);
                    }
                  }}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition-colors shadow-md cursor-pointer flex items-center gap-1.5"
                >
                  {resSalvando ? 'Salvando...' : 'Confirmar Resultado'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default InstrucaoB3;
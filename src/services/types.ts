

export interface TenantTerminology {
    member_singular?: string;
    member_plural?: string;
    volunteer_label?: string;
    base_label?: string;
}

export interface OrganizationIntegrationsConfig {
    whatsapp_chefe_socorro?: string;
    whatsapp_comandante?: string;
    whatsapp_b4?: string;
    ai_profile?: 'cbmsc_sc' | 'generic_fire' | 'brigada_industrial' | 'aph_resgate';
}

export interface SaasPlan {
    id: 'starter' | 'pro' | 'enterprise';
    name: string;
    description?: string;
    price_monthly_cents: number;
    price_yearly_cents: number;
    limits: {
        max_personnel: number;
        max_users: number;
        max_fleet: number;
        max_ai_monthly: number;
    };
    features: {
        public_links: boolean;
        b4_qr: boolean;
        b3_module: boolean;
        ai_ssci: boolean;
        ai_b5: boolean;
        bc_engine: boolean;
        white_label_full: boolean;
        custom_domain: boolean;
        executive_pdf: boolean;
        portal_colaborador: boolean;
    };
    sort_order?: number;
}

export interface Organization {
    id: string;
    slug: string;
    name: string;
    document?: string;
    plan_tier: 'starter' | 'pro' | 'enterprise';
    subscription_status?: 'trialing' | 'active' | 'past_due' | 'canceled' | 'lifetime';
    trial_ends_at?: string | null;
    current_period_end?: string | null;
    billing_cycle?: 'monthly' | 'yearly';
    gateway_provider?: string | null;
    segment?: 'bombeiros' | 'brigada' | 'aph' | string;
    integrations_config?: OrganizationIntegrationsConfig;
    is_active: boolean;
    created_at?: string;
    updated_at?: string;
}

export interface TenantSettings {
    id: string;
    organization_id: string;
    logo_url?: string;
    primary_color?: string;
    secondary_color?: string;
    unit_name?: string;
    station_name?: string;
    city_name?: string;
    latitude?: number;
    longitude?: number;
    custom_domain?: string;
    terminology?: TenantTerminology;
    onboarding_completed?: boolean;
    onboarding_steps?: {
        brand?: boolean;
        member?: boolean;
        fleet?: boolean;
        scale_or_mission?: boolean;
    };
}

export interface Mission {
    id?: string;
    organization_id?: string;
    title: string;
    description?: string;
    date: string;
    completed: boolean;
}

export interface LocalEquipamento {
    id: string;
    nome: string;
    tipo: 'ambiente' | 'viatura';
    descricao?: string;
    ativo: boolean;
    created_at?: string;
}

export interface CompartimentoViatura {
    id: string;
    viatura_id: string;
    nome: string;
    descricao?: string;
    posicao?: string;
    ordem: number;
    ativo: boolean;
    created_at?: string;
}

export type StatusCautela = 'ativo' | 'devolvido' | 'cancelado';
export type CondicaoDevolucao = 'perfeito_estado' | 'avaria_leve' | 'avaria_grave' | 'item_perdido';

export interface Cautela {
    id: string;
    numero_cautela: string;
    item_id: string;
    tipo_item: 'equipamento' | 'viatura' | 'material' | string;
    item_nome: string;
    solicitante: string;
    matricula_solicitante?: string | null;
    retirado_por: string;
    mtcl_cpf_retirada?: string | null;
    devolvido_por?: string | null;
    data_retirada: string;
    data_prevista_devolucao?: string | null;
    data_devolucao_real?: string | null;
    condicao_devolucao?: CondicaoDevolucao | null;
    observacoes?: string | null;
    observacoes_devolucao?: string | null;
    conferencia_retirada?: string | null;
    conferencia_devolucao?: string | null;
    motivo_cancelamento?: string | null;
    status: StatusCautela;
    created_at?: string;
    updated_at?: string;
}

export interface Vehicle {
    id: string;
    organization_id?: string;
    name: string;
    type: 'Viatura' | 'Equipamento' | 'Material' | 'Outro';
    status: 'active' | 'down' | 'maintenance' | 'cautelado';
    details: string;
    plate?: string;
    current_km?: number;
    last_revision?: string;
    brand?: string;
    renavam?: string;
    chassis?: string;
    year?: string;
    oil_type?: string;
    location?: string;
    local_id?: string;
    compartimento_id?: string; // FK para compartimentos_viatura(id)
    quantidade?: number;
    nf_number?: string;
    patrimonio_number?: string;
    patrimonio_type?: string;
    atividades?: string[];
    is_cautelado?: boolean;
    cautela_ativa_id?: string;
    // Joined
    local?: LocalEquipamento;
    compartimento?: CompartimentoViatura;
}

export interface Personnel {
    id?: number;
    organization_id?: string;
    name: string;
    war_name?: string;
    rank: string;
    role: string;
    status: 'Ativo' | 'Férias' | 'Licença' | 'Afastado' | 'Cedido';
    type: 'BM' | 'BC';
    address?: string;
    email?: string;
    birth_date?: string;
    phone?: string;
    blood_type?: string;
    cnh?: string;
    weapon_permit?: boolean;
    image?: string;
    education_level?: string;
    cnh_category?: string;
    cnh_number?: string;
    cnh_expiry_date?: string;
    cpf?: string;
    emergency_phone?: string;
    emergency_contact_name?: string;
    cve_active?: string;
    cve_issue_date?: string;
    cve_expiry_date?: string;
    toxicological_date?: string;
    toxicological_expiry_date?: string;
    graduation?: string;
    last_cadastro_review?: string;
    matricula?: string;
    portal_token?: string;
    portal_token_expires_at?: string | null;
    portal_token_rotated_at?: string | null;
    cidade_residencia?: string;
    data_inclusao?: string;
    data_ultima_promocao?: string;
    bc_graduacao_ordem?: number | null;
    created_at?: string;
    /** Atividades operacionais B4 pelas quais este militar é responsável */
    atividades_responsavel?: string[];
}

export interface RankHistory {
    id?: string;
    personnel_id: number;
    previous_rank: string;
    new_rank: string;
    change_date: string;
    legal_basis: string;
    responsible_officer?: string;
    created_at?: string;
}

export interface ServiceSwap {
    id?: string;
    personnel_id: number;
    original_date: string;
    new_date: string;
    swap_with_personnel_id?: number;
    reason: string;
    swap_date: string;
    month_ref: string;
    approval_status?: 'Pendente' | 'Aprovado' | 'Rejeitado';
    approving_officer?: string;
    date_a_gives_to_b?: string;
    date_b_gives_to_a?: string;
    created_at?: string;
    // Joined fields
    personnel_name?: string;
    swap_with_name?: string;
}

export interface DisciplinaryRecord {
    id?: string;
    personnel_id: number;
    record_type: 'elogio' | 'condecoracao' | 'punicao' | 'comportamento';
    date: string;
    description: string;
    legal_reference?: string;
    responsible_authority?: string;
    created_at?: string;
    // Joined
    personnel_name?: string;
}

export interface Bulletin {
    id?: string;
    number?: number;
    week_start: string;
    week_end: string;
    status: 'rascunho' | 'em_revisao' | 'aguardando_assinatura' | 'publicado';
    content?: string;
    signed_file_url?: string;
    created_by?: string;
    created_at?: string;
    updated_at?: string;
}

export interface BulletinNote {
    id?: string;
    bulletin_id: string;
    section: string;
    content: string;
    submitted_by?: string;
    submitted_at?: string;
    status?: 'pendente' | 'aprovada' | 'rejeitada';
}

export interface BulletinVersion {
    id?: string;
    bulletin_id: string;
    content: string;
    edited_by?: string;
    edited_at?: string;
}

export interface SigrhExport {
    id?: string;
    export_type: string;
    month_ref: string;
    submitted_date?: string;
    responsible?: string;
    system: 'SIGRH' | 'SGP-e';
    created_at?: string;
}

export interface VacationLeave {
    id?: string;
    personnel_id: number;
    full_name: string;
    start_date: string;
    end_date: string;
    day_count: number;
    leave_type: 'ferias' | 'licenca_medica' | 'licenca_especial' | 'afastamento' | 'cedido' | 'outros';
    status?: 'planejado' | 'aprovado' | 'em_andamento' | 'concluido' | 'cancelado';
    notes?: string;
}

export interface AlertItem {
    personnelId: number;
    personnelName: string;
    alertType: string;
    referenceDate: string;
    severity: 'critical' | 'warning' | 'info';
    message: string;
}

// ===== Legacy types kept for compatibility =====

export interface GuReport {
    id?: string;
    title: string;
    description: string;
    type: string;
    report_date: string;
    responsible_id: string;
    created_at?: string;
}

export interface MateriaInstrucao {
    id?: string;
    name: string;
    tema?: string;
    credit_hours: number;
    category?: string;
    level?: 'basico' | 'intermediario' | 'avancado';
    description?: string;
    instructor?: string;
    notes?: string;
    status?: 'active' | 'inactive';
    total_presentations?: number;
    total_videos?: number;
    created_by?: string;
    created_at?: string;
    updated_at?: string;
}

export interface MateriaApresentacao {
    id?: string;
    materia_id: string;
    title: string;
    file_url: string;
    file_name: string;
    size_kb?: number;
    page_count?: number;
    sort_order?: number;
    uploaded_by?: string;
    upload_date?: string;
}

export interface MateriaVideo {
    id?: string;
    materia_id: string;
    title: string;
    file_url: string;
    video_url?: string;
    thumbnail_url?: string;
    file_name: string;
    size_mb?: number;
    duration_seconds?: number;
    format?: string;
    resolution?: string;
    sort_order?: number;
    uploaded_by?: string;
    upload_date?: string;
}

export interface Training {
    id?: string;
    course_id?: string;
    materia_id?: string;
    date: string;
    time: string;
    end_time?: string;
    location?: string;
    instructor: string;
    tema?: string;
    status: string;
    observacoes?: string;
    completed_by?: string;
    editado_por_nome?: string;
    editado_em?: string;
    materia?: MateriaInstrucao;
}

export interface Purchase {
    id?: string;
    item: string;
    quantity: number;
    unit_price: number;
    supplier?: string;
    status: 'Pendente' | 'Aprovado';
    requester: string;
    created_at?: string;
}

export interface SocialPost {
    id?: string;
    content: string;
    platform: 'Instagram' | 'Facebook';
    likes: number;
    image_url: string;
    created_at?: string;
    title?: string;
    category?: string;
    event_date?: string;
}

export interface Occurrence {
    id?: string;
    created_at?: string;
    occurrence_type: string;
    occurrence_date: string;
    location: string;
    units_involved?: string;
    description: string;
    outcome?: string;
    visibility: 'public' | 'internal';
    status: 'registered' | 'closed';
    image_url?: string;
}

export interface PressContact {
    id?: string;
    created_at?: string;
    name: string;
    vehicle: string; // Ex: NSC TV, Rádio 89FM, Jornal de Araquari
    type: 'TV' | 'Radio' | 'Jornal' | 'Portal' | 'Assessoria' | 'Outros';
    phone: string;
    email?: string;
    notes?: string;
}

export interface PortaVoz {
    id?: string;
    created_at?: string;
    personnel_id: number;
    name: string;
    rank: string;
    phone: string;
    is_active: boolean;
    notes?: string;
}

export interface ProductReceipt {
    id?: string;
    photo_url: string;
    fiscal_note_number: string;
    receipt_date?: string;
    product?: string;
    quantity?: number;
    supplier?: string;
    notes?: string;
    created_at?: string;
    created_by?: string;
    cadastrado_por?: string;
    // Campos auxiliares computados para suporte a upload duplo
    foto_produto_url?: string;
    foto_nf_url?: string;
}

export interface ChecklistItem {
    id: string;
    category: 'materiais' | 'equipamentos' | 'viaturas';
    item_name: string;
    viatura_id?: string;
    fleet_item_id?: string | null;
    quantidade?: number;
    compartimento_id?: string | null;
    description?: string;
    is_active?: boolean;
    sort_order?: number;
}

export interface DailyChecklist {
    id?: string;
    item_id: string;
    viatura_id?: string;
    inspection_date?: string;
    status: 'ok' | 'faltante';
    notes?: string;
    responsible?: string;
    item?: ChecklistItem;
    vehicle?: Vehicle;
    created_at?: string;
}

export interface PendingNotice {
    id?: string;
    inspection_id?: string;
    type: 'viatura' | 'material';
    target_module: 'B4';
    viatura_id?: string;
    description: string;
    status: 'pendente' | 'resolvido';
    created_at?: string;
}

export interface DocumentB1 {
    id?: string;
    file_name: string;
    document_type: string;
    file_url: string;
    size_kb?: number;
    uploaded_by?: string;
    upload_date?: string;
    notes?: string;
    personnel_id?: number;
}

export interface Vacation {
    id?: string;
    personnel_id: number;
    full_name: string;
    start_date: string;
    end_date: string;
    day_count: number;
    leave_type?: string;
    status?: 'planejado' | 'aprovado' | 'em_andamento' | 'concluido' | 'cancelado';
    notes?: string;
}

export interface SSCIAnalysis {
    id?: string;
    request_type: 'requerimento' | 'recurso';
    protocol_number: string;
    request_description: string;
    ai_response: string;
    attached_documents?: string[];
    analysis_date?: string;
    responsible_user?: string;
    status?: string;
    web_source?: any;
    cbmsc_links?: string[];
    ai_model?: string;
    cited_normatives?: string[];
}

export interface DailyMission {
    id?: string;
    title: string;
    description?: string;
    mission_date: string;
    start_time?: string;
    end_date?: string;
    end_time?: string;
    responsible_id?: string;
    responsible_name?: string;
    chefe_socorro_id?: string;
    chefe_socorro_nome?: string;
    priority?: 'urgente' | 'alta' | 'media' | 'baixa';
    status: 'agendada' | 'em_andamento' | 'concluida' | 'cancelada' | 'parcialmente_concluida' | 'nao_realizada';
    notes?: string;
    created_by?: string;
    registration_date?: string;
    updated_at?: string;
    created_at?: string;
    // Campos de localização e PBM
    location_address?: string;
    location_link?: string;
    is_pbm_araquari?: boolean;
    // Campos de observação e auditoria de conclusão / edição
    observacoes?: string;
    completed_by?: string;
    editado_por_id?: string;
    editado_por_nome?: string;
    editado_em?: string;
}

export interface SSCIChatSession {
    id?: string;
    user?: string;
    session_title?: string;
    start_date?: string;
    end_date?: string;
    status?: string;
}

export interface SSCIChatMessage {
    id?: string;
    session_id: string;
    user?: string;
    user_message: string;
    ai_response: string;
    referenced_normatives?: any;
    referenced_documents?: any;
    query_timestamp?: string;
    response_timestamp?: string;
}

export interface SSCINormativeDocument {
    id?: string;
    document_name: string;
    document_type: string;
    code_number?: string;
    issuing_body?: string;
    publication_date?: string;
    validity_date?: string;
    summary?: string;
    tags?: string[];
    category?: string;
    file_url: string;
    size_kb?: number;
    status?: string;
    times_referenced?: number;
    upload_date?: string;
}

export interface Escala {
    id?: string;
    data: string;
    equipe: string;
    militares: number[]; // IDs dos militares
    shift_type?: '24x72' | '12x36' | 'administrative';
    turma?: string;
    is_folga?: boolean;
    color?: string;
    start_time?: string;
    end_time?: string;
    manual_override?: boolean;
    override_reason?: string;
    override_by?: string;
    override_at?: string;
    created_at?: string;
    warnings?: ScaleWarning[];
}

export interface ScaleWarning {
    personnel_id: number;
    type: 'VACATION' | 'DOCUMENT_EXPIRED' | 'REST_PERIOD';
    message: string;
    severity: 'warning' | 'critical';
}

export interface ScaleException {
    id?: string;
    personnel_id: number;
    date: string;
    type: 'ADD' | 'REMOVE';
    reason: string;
    performed_by: string;
    created_at?: string;
}

export interface ScaleAudit {
    id?: string;
    action_type: string;
    scale_date: string;
    personnel_id: number;
    personnel_name: string;
    reason: string;
    performed_by: string;
    performed_at?: string;
}

export interface B1Course {
    id?: string;
    personnel_id: number;
    course_name: string;
    sigla_curso?: string;
    institution: string;
    workload_hours?: number;
    completion_date: string;
    expiry_date?: string;
    category: 'Operacional' | 'Administrativo' | 'Saúde' | 'Liderança' | 'Especialização Técnica' | 'Outros';
    certificate_url?: string;
    created_at?: string;
    is_retroactive?: boolean;
    retroactive_notes?: string;
    // Joined
    personnel_name?: string;
    personnel_rank?: string;
    personnel_cpf?: string;
}

export interface EpiDelivery {
    id?: string;
    personnel_id: number;
    item_type: 'Uniforme' | 'EPI' | 'Equipamento Individual' | 'Outros';
    item_name: string;
    item_description?: string;
    delivery_date: string;
    replacement_date?: string;
    quantity: number;
    condition: 'Novo' | 'Bom' | 'Regular';
    patrimonio_number?: string;
    created_at?: string;
    // Joined / resolved
    personnel_name?: string;
    personnel_rank?: string;
    patrimonio_description?: string;
}

export interface InternalNotification {
    id?: string;
    title: string;
    message: string;
    source_event: string;
    is_read: boolean;
    target_personnel_id?: number;
    created_at?: string;
    archived_at?: string;
    // Derived
    time_ago?: string;
}

export interface TeamConfig {
    name: string;
    color: string;
    personnelIds: number[];
}

export interface ScaleRotationConfig {
    id?: string;
    organizationId?: string;
    anchorDate: string;
    teams: TeamConfig[];
    shiftStartTime: string;
    created_at?: string;
    is_active?: boolean;
}

export interface BcCiclo {
    id: string;
    mes_referencia: string;
    data_abertura: string;
    data_encerramento: string;
    status: 'aberto' | 'encerrado' | 'processado' | 'publicando' | 'publicado';
    horas_padrao_dia?: number;
    criado_em?: string;
}

export interface BcConfigVagas {
    id?: string;
    ciclo_id?: string;
    mes_referencia: string;
    dia: string;
    horas_disponiveis: number;
    criado_em?: string;
}

export interface BcIntencao {
    id?: string;
    bombeiro_id: number;
    ciclo_id?: string;
    mes_referencia: string;
    dia: string;
    horario_inicio: string;
    horario_fim: string;
    total_horas: number;
    status: 'pendente' | 'aceita' | 'rejeitada';
    token_acesso: string;
    criado_em?: string;
    // Joined
    bombeiro_nome?: string;
    bombeiro_guerra?: string;
}

export interface BcSelecionado {
    id?: string;
    bombeiro_id: number;
    ciclo_id?: string;
    dia: string;
    horario_inicio: string;
    horario_fim: string;
    total_horas: number;
    criterio_aplicado: string;
    posicao_ranking: number;
    origem?: 'motor' | 'excecao_manual';
    motivo_excecao?: string;
    notificado: boolean;
    substituido_por_gestor?: boolean;
    motivo_substituicao?: string;
    criado_em?: string;
    // Joined
    bombeiro_nome?: string;
    bombeiro_guerra?: string;
    bombeiro_posto?: string;
    bombeiro_telefone?: string;
}



// ==================== B3 SOLICITAÇÕES DE APOIO E WHATSAPP ====================

export interface B3WhatsappCadastro {
  id?: string;
  numero: string;
  nome_contato?: string;
  descricao?: string;
  ativo?: boolean;
  token_link?: string;
  token_link_expires_at?: string | null;
  token_link_rotated_at?: string | null;
  cadastrado_por?: string;
  criado_em?: string;
}

export type StatusSolicitacaoApoio = 'pendente' | 'em_analise' | 'deferida' | 'indeferida';
export type TipoDeferimentoB3 = 'palestra_instrucao' | 'operacao_presenca';

export interface B3SolicitacaoApoio {
  id?: string;
  numero_solicitacao?: string;
  whatsapp_origem_id?: string;
  responsavel_nome: string;
  responsavel_telefone?: string;
  empresa_entidade?: string;
  tema: string;
  dia: string;
  horario: string;
  endereco: string;
  complemento?: string;
  status: StatusSolicitacaoApoio;
  parecer_gestor?: string;
  analisado_por?: string;
  analisado_em?: string;
  criado_em?: string;
  whatsapp_origem?: B3WhatsappCadastro;
  // Campos de deferimento integrado
  tipo_deferimento?: TipoDeferimentoB3;
  referencia_criada_id?: string;
}

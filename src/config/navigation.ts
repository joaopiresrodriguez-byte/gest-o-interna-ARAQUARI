import { UserProfile } from '../context/AuthContext';

export interface SubModuleItem {
  id: string;
  title: string;
  icon: string;
  route: string;
  badgeKey?: 'b1_alerts' | 'b3_pending' | 'b4_pending';
}

export interface MainModuleItem {
  id: string;
  title: string;
  shortTitle: string;
  icon: string;
  defaultRoute: string;
  permissionKey?: keyof Pick<
    UserProfile,
    'p_avisos' | 'p_operacional' | 'p_ssci' | 'p_pessoal' | 'p_instrucao' | 'p_logistica' | 'p_social' | 'is_manager' | 'is_super_admin'
  >;
  submodules: SubModuleItem[];
}

export const NAVIGATION_MODULES: MainModuleItem[] = [
  {
    id: 'operacao',
    title: 'Operação & Avisos',
    shortTitle: 'Operação',
    icon: 'assignment',
    defaultRoute: '/avisos',
    submodules: [
      { id: 'avisos-mural', title: 'Mural de Avisos', icon: 'notifications_active', route: '/avisos' },
      { id: 'op-missoes', title: 'Missões & Conferência', icon: 'fact_check', route: '/operacional' },
      { id: 'ssci-analise', title: 'SSCI — Análise IA', icon: 'gavel', route: '/ssci?tab=ANALISE' },
      { id: 'ssci-pesquisa', title: 'SSCI — Chat Normativo', icon: 'chat', route: '/ssci?tab=PESQUISA' },
    ],
  },
  {
    id: 'b1',
    title: 'B1 — Pessoal',
    shortTitle: 'B1 Pessoal',
    icon: 'groups',
    defaultRoute: '/pessoal',
    permissionKey: 'p_pessoal',
    submodules: [
      { id: 'b1-dashboard', title: 'Dashboard B1', icon: 'dashboard', route: '/pessoal?tab=DASHBOARD', badgeKey: 'b1_alerts' },
      { id: 'b1-efetivo', title: 'Efetivo & Portal', icon: 'badge', route: '/pessoal?tab=EFETIVO' },
      { id: 'b1-escala', title: 'Escala de Serviço', icon: 'calendar_month', route: '/pessoal?tab=ESCALA' },
      { id: 'b1-bc', title: 'Escala Voluntários / BC', icon: 'volunteer_activism', route: '/pessoal?tab=BC_ESCALA' },
      { id: 'b1-ferias', title: 'Afastamentos', icon: 'beach_access', route: '/pessoal?tab=FERIAS' },
      { id: 'b1-extratos', title: 'Extratos & Boletim PDF', icon: 'upload_file', route: '/pessoal?tab=EXTRATOS' },
    ],
  },
  {
    id: 'b3',
    title: 'B3 — Instrução',
    shortTitle: 'B3 Ensino',
    icon: 'menu_book',
    defaultRoute: '/instrucao',
    permissionKey: 'p_instrucao',
    submodules: [
      { id: 'b3-acervo', title: 'Acervo & Cronograma', icon: 'auto_stories', route: '/instrucao?tab=acervo' },
      { id: 'b3-formacao', title: 'Formação & Treinamentos', icon: 'school', route: '/instrucao?tab=formacao' },
      { id: 'b3-solicitacoes', title: 'Solicitações de Apoio', icon: 'inbox_customize', route: '/instrucao?tab=solicitacoes', badgeKey: 'b3_pending' },
    ],
  },
  {
    id: 'b4',
    title: 'B4 — Logística',
    shortTitle: 'B4 Frota',
    icon: 'local_shipping',
    defaultRoute: '/logistica',
    permissionKey: 'p_logistica',
    submodules: [
      { id: 'b4-missoes', title: 'Missões Diárias B4', icon: 'event_note', route: '/logistica?tab=missoes' },
      { id: 'b4-frota', title: 'Frota & Viaturas', icon: 'directions_car', route: '/logistica?tab=frota' },
      { id: 'b4-materiais', title: 'Materiais & Ambientes', icon: 'inventory_2', route: '/logistica?tab=materiais' },
      { id: 'b4-tombados', title: 'Patrimônio & Tombados', icon: 'verified', route: '/logistica?tab=tombados' },
      { id: 'b4-cautelas', title: 'Cautelas & Conferências', icon: 'folder_shared', route: '/logistica?tab=cautelas' },
      { id: 'b4-aph', title: 'Sala de APH / Estoque', icon: 'medical_services', route: '/logistica?tab=estoque_aph' },
      { id: 'b4-compras', title: 'Compras & Pendências', icon: 'shopping_cart', route: '/logistica?tab=compras', badgeKey: 'b4_pending' },
      { id: 'b4-relatorios', title: 'Relatórios B4', icon: 'bar_chart', route: '/logistica?tab=relatorios' },
    ],
  },
  {
    id: 'b5',
    title: 'B5 — Rel. Públicas',
    shortTitle: 'B5 Social',
    icon: 'campaign',
    defaultRoute: '/social',
    permissionKey: 'p_social',
    submodules: [
      { id: 'b5-divulgacao', title: 'Divulgação & Releases IA', icon: 'newspaper', route: '/social?tab=DIVULGAÇÃO' },
      { id: 'b5-ocorrencias', title: 'Ocorrências B5', icon: 'emergency', route: '/social?tab=OCORRÊNCIAS' },
      { id: 'b5-imprensa', title: 'Contatos de Imprensa', icon: 'mic', route: '/social?tab=IMPRENSA' },
      { id: 'b5-aniversariantes', title: 'Aniversariantes', icon: 'cake', route: '/social?tab=ANIVERSARIANTES' },
    ],
  },
];

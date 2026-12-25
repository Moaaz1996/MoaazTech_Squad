export {
  StaffService,
  type AccountStateNotice,
  type AddOnNotice,
  type AgentSwapNotice,
  type PlanNotice,
  type StaffPlaceList,
  type CustomerAiConnectionTotals,
  type LoginStateNotice,
  type PlatformSettings,
  type StaffAccountAgents,
  type StaffAddOn,
  type StaffAccountDetails,
  type StaffAccountPage,
  type StaffCall,
  type StaffLogin,
  type StaffMemberPage,
  type StaffPlanList,
} from './service';
export type { AttentionKind, DashboardAccess, PlatformDashboard } from './dashboard';
export * from './schemas';
export { KnowledgeAccessService, type StaffKnowledgeItem, type StaffKnowledgeList } from './knowledge';
export type { LimitChoices, LimitName } from './repo';

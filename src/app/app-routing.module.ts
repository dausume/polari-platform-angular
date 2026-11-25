// app-routing.module.ts
import { NgModule } from '@angular/core';
import { RouterModule, Routes, UrlMatchResult, UrlSegment } from '@angular/router';
//Components aka Pages
import { PolariConfigComponent } from '@components/polari-config/polari-config';
import { ClassMainPageComponent } from '@components/class-main-page/class-main-page';
import { CreateNewClassComponent } from '@components/create-new-class/create-new-class';
import { CustomNoCodeComponent } from '@components/custom-no-code/custom-no-code';
import { ApiProfilerComponent } from '@components/api-profiler/api-profiler.component';
import { ApiConfigComponent } from '@components/api-config/api-config';
import { MapsComponent } from '@components/maps/maps.component';
import { DisplaysComponent } from '@components/displays/displays.component';
import { TablesComponent } from '@components/tables/tables.component';
import { GraphsComponent } from '@components/graphs/graphs.component';
import { DataSetsComponent } from '@components/datasets/datasets.component';
import { EquationsComponent } from '@components/equations/equations.component';
import { EquationConfigEditComponent } from '@components/equation-config/equation-config-edit/equation-config-edit.component';
import { shellAppGuard } from './guards/shell-app.guard';
import { tailoredHomeGuard } from './guards/tailored-home.guard';

/** `display/<a>/<b>/...` → DisplayPage with :id = 'a/b/...'. Seeded
 *  app pages declare nested pageRoutes (mealplan/planner,
 *  nutrition/profile); a `display/:id` path matched one segment only. */
export function displayPageMatcher(segments: UrlSegment[]): UrlMatchResult | null {
  if (segments.length < 2 || segments[0].path !== 'display') return null;
  const id = segments.slice(1).map(s => s.path).join('/');
  return { consumed: segments, posParams: { id: new UrlSegment(id, {}) } };
}

const routes: Routes = [
  // §58: the BARE landing, and the only route the tailored-home guard is
  // on — a deep link is untouched by construction. Signed in with at least
  // one app in My apps (and no "Polari home, please" for this session) it
  // redirects to /home; anonymous, empty, or clamped it renders the main
  // Polari home exactly as before.
  { path: '', canActivate: [tailoredHomeGuard],
    loadComponent: () => import('@components/home/home').then(m => m.HomeComponent) },
  // The same main Polari home under an explicit name, with NO guard: the
  // "other route" his ask calls for, and where the tailored page's
  // "Polari home" link goes so it can never bounce back.
  { path: 'polari', loadComponent: () => import('@components/home/home').then(m => m.HomeComponent) },
  // §58: the tailored home — your own apps, grouped by the role that
  // brings them. Reachable by anybody at any time; it just has nothing
  // tailored to say to an anonymous visitor.
  { path: 'home', loadComponent: () => import('@components/apps/my-apps-home.component').then(m => m.MyAppsHomeComponent) },
  { path: 'callback', loadComponent: () => import('@components/auth-callback/auth-callback.component').then(m => m.AuthCallbackComponent) },
  { path: 'permissions', loadComponent: () => import('@components/permissions/permissions.component').then(m => m.PermissionsComponent) },
  { path: 'permissions/roles/:name', loadComponent: () => import('@components/permissions/role-detail/role-detail.component').then(m => m.RoleDetailComponent) },
  // Headset-first lobby: giant targets, no fine scrolling — the XR
  // homepage (suggested from Home when a headset is detected).
  { path: 'xr', loadComponent: () => import('@components/xr-lobby/xr-lobby-page.component').then(m => m.XrLobbyPageComponent) },
  // arz-5: AR zone capture — walk a real room, place points with the
  // trigger, both-grips-hold commits; packed cubes render in place.
  { path: 'xr/zone-capture', loadComponent: () => import('@components/xr-lobby/xr-zone-capture-page.component').then(m => m.XrZoneCapturePageComponent) },
  // Rooms/zones board: horizontal bar of rooms + the zones in them
  // (dual-surface: this web view AND an XR HTMLMesh panel).
  { path: 'zones-board', loadComponent: () => import('@components/zones/zones-board.component').then(m => m.ZonesBoardComponent) },
  // Direct XR entry (2026-07-12): the lobby links HERE now — one big
  // ENTER VR action, no flat-preview chrome in between.
  { path: 'xr/enter/:name', loadComponent: () => import('@components/xr-lobby/xr-direct-entry-page.component').then(m => m.XrDirectEntryPageComponent) },
  // Older flat-preview + Enter VR page — still reachable directly,
  // just no longer the lobby's own link target.
  { path: 'xr/view/:name', loadComponent: () => import('@components/xr-lobby/xr-view-page.component').then(m => m.XrViewPageComponent) },
  { path: 'aquaponics/bottom-feed-design', loadComponent: () => import('@components/aquaponics/bottom-feed-design-study.component').then(m => m.PotFlowStudyComponent) },
  { path: 'aquaponics/pot-flow', loadComponent: () => import('@components/aquaponics/pot-flow-study.component').then(m => m.PotFlowStudyComponent) },
  { path: 'assembly-bench', loadComponent: () => import('@components/mech/assembly-bench/assembly-bench.component').then(m => m.AssemblyBenchComponent) },
  { path: 'parts/bench', loadComponent: () => import('@components/mech/assembly-bench/assembly-bench.component').then(m => m.AssemblyBenchComponent) },
  { path: 'parts/table', data: { partsTable: true }, loadComponent: () => import('@components/mech/assembly-bench/assembly-bench.component').then(m => m.AssemblyBenchComponent) },
  { path: 'parts', pathMatch: 'full', data: { partMode: 'overview' }, loadComponent: () => import('@components/mech/part-implementations/part-implementations.component').then(m => m.PartImplementationsComponent) },
  { path: 'parts/categories/:categoryId', data: { partMode: 'category' }, loadComponent: () => import('@components/mech/part-implementations/part-implementations.component').then(m => m.PartImplementationsComponent) },
  { path: 'parts/implementations/:id', data: { partMode: 'part' }, loadComponent: () => import('@components/mech/part-implementations/part-implementations.component').then(m => m.PartImplementationsComponent) },
  { path: 'parts/generators/:family', data: { partMode: 'generator' }, loadComponent: () => import('@components/mech/part-implementations/part-implementations.component').then(m => m.PartImplementationsComponent) },
  { path: 'parts/customize', loadComponent: () => import('@components/mech/compact-part-editor/compact-part-editor.component').then(m => m.CompactPartEditorComponent) },
  { path: 'sim-spaces', loadComponent: () => import('@components/sim-space/sim-space-list-page/sim-space-list-page.component').then(m => m.SimSpaceListPageComponent) },
  { path: 'sim-spaces/:name', loadComponent: () => import('@components/sim-space/sim-space-detail-page/sim-space-detail-page.component').then(m => m.SimSpaceDetailPageComponent) },
  { path: 'multi-scale-sims', loadComponent: () => import('@components/multi-scale/multi-scale-sims.component').then(m => m.MultiScaleSimsComponent) },
  { path: 'multi-scale-sims/new', loadComponent: () => import('@components/multi-scale/msim-wizard.component').then(m => m.MsimWizardComponent) },
  { path: 'multi-scale-sim/:name', loadComponent: () => import('@components/multi-scale/multi-scale-sim-page.component').then(m => m.MultiScaleSimPageComponent) },
  { path: 'polari-config', component: PolariConfigComponent},
  { path: 'polari-config/:polariAccessNode', component: PolariConfigComponent},
{ path: 'class-main-page/:class', component: ClassMainPageComponent},
  // bp-2c: the GENERIC detail view of one row of any class — every reference link in the configured tables lands here
  { path: 'object/:class/:name', loadComponent: () => import('@components/object-detail-page/object-detail-page.component').then(m => m.ObjectDetailPageComponent) },
  { path: 'create-class', component: CreateNewClassComponent },
  { path: 'custom-no-code', component: CustomNoCodeComponent },
  { path: 'manager-info', loadComponent: () => import('@components/manager-info/manager-info').then(m => m.ManagerInfoComponent) },
  { path: 'typing-info', loadComponent: () => import('@components/typing-info/typing-info').then(m => m.TypingInfoComponent) },
  { path: 'api-profiler', component: ApiProfilerComponent },
  { path: 'api-config', component: ApiConfigComponent },
  { path: 'system-diagnostics', loadComponent: () => import('@components/system-diagnostics/system-diagnostics').then(m => m.SystemDiagnosticsComponent) },
  { path: 'module-management', loadComponent: () => import('@components/module-management/module-management.component').then(m => m.ModuleManagementComponent) },
  // mlb-4: lazy-boot bring-up tracking (module tiles going online live).
  { path: 'modules/bringup', loadComponent: () => import('@components/module-bringup/module-bringup.component').then(m => m.ModuleBringupComponent) },
  { path: 'module-details/:moduleId', loadComponent: () => import('@components/module-details/module-details.component').then(m => m.ModuleDetailsComponent) },
  { path: 'maps', component: MapsComponent },
  { path: 'displays', component: DisplaysComponent },
  { path: 'tables', component: TablesComponent },
  { path: 'graphs', component: GraphsComponent },
  { path: 'datasets', component: DataSetsComponent },
  { path: 'equations', component: EquationsComponent },
  { path: 'equations/:id', component: EquationConfigEditComponent },
  { path: 'matrices', loadComponent: () => import('@components/matrices/matrices-page/matrices-page.component').then(m => m.MatricesPageComponent) },
  { path: 'matrices/:name', loadComponent: () => import('@components/matrices/matrices-page/matrices-page.component').then(m => m.MatricesPageComponent) },
  { path: 'materials/:name', loadComponent: () => import('@components/materials-science/material-detail.component').then(m => m.MaterialDetailComponent) },
  { path: 'scoring', loadComponent: () => import('@components/scoring/scoring-home.component').then(m => m.ScoringHomeComponent) },
  { path: 'scoring/accountability', loadComponent: () => import('@components/scoring/policy-accountability.component').then(m => m.PolicyAccountabilityComponent) },
  { path: 'scoring/survival', loadComponent: () => import('@components/scoring/survival-costs.component').then(m => m.SurvivalCostsComponent) },
  { path: 'topology', loadComponent: () => import('@components/topology/topology-home.component').then(m => m.TopologyHomeComponent) },
  // mac-1: the isle as a D3 graph — proxies, apps, URL-labeled edges.
  { path: 'isle-mesh', loadComponent: () => import('@components/islemesh/isle-mesh-graph.component').then(m => m.IsleMeshGraphComponent) },
  // §25: the general isle app store as a browsable page.
  { path: 'isle-store', loadComponent: () => import('@components/islemesh/isle-store.component').then(m => m.IsleStoreComponent) },
  // ai-7: remote-hosting suggestions with dated prices.
  { path: 'ai-hosting', loadComponent: () => import('@components/islemesh/ai-hosting.component').then(m => m.AiHostingComponent) },
  // §32: the unified isle hub — app store + topology as tabs (the
  // genuine isle store; the shell opens this).
  { path: 'isle', loadComponent: () => import('@components/islemesh/isle-hub.component').then(m => m.IsleHubComponent) },
  // Which instance is responsible for which objects, and the database
  // each instance is bound to.
  { path: 'topology/databases', loadComponent: () => import('@components/topology/object-ownership.component').then(m => m.ObjectOwnershipComponent) },
  { path: 'tech-tree', loadComponent: () => import('@components/techtree/tech-tree-home.component').then(m => m.TechTreeHomeComponent) },
  { path: 'testing', loadComponent: () => import('@components/testing/testing-home.component').then(m => m.TestingHomeComponent) },
  { path: 'apps', loadComponent: () => import('@components/apps/apps-home.component').then(m => m.AppsHomeComponent) },
  { path: 'app/:name', loadComponent: () => import('@components/apps/app-home.component').then(m => m.AppHomeComponent) },
  // The app BUILDER — compose an app from routes, modules and
  // capabilities. `apps/build` before `app/:name` matters only for
  // readability here; they are distinct prefixes.
  { path: 'apps/build', loadComponent: () => import('@components/apps/app-builder.component').then(m => m.AppBuilderComponent) },
  { path: 'apps/build/:name', loadComponent: () => import('@components/apps/app-builder.component').then(m => m.AppBuilderComponent) },
  { path: 'magnetics', redirectTo: '/app/app-magnetics', pathMatch: 'full' },
  { path: 'pspp', loadComponent: () => import('@components/pspp/pspp-home.component').then(m => m.PsppHomeComponent) },
  { path: 'pspp/proofing', loadComponent: () => import('@components/pspp/pspp-proofing.component').then(m => m.PsppProofingComponent) },
  { path: 'pspp/network', loadComponent: () => import('@components/pspp/pspp-network.component').then(m => m.PsppNetworkComponent) },
  { path: 'pspp/grader', loadComponent: () => import('@components/pspp/pspp-grader.component').then(m => m.PsppGraderComponent) },
  { path: 'pspp/progress', loadComponent: () => import('@components/pspp/pspp-progress.component').then(m => m.PsppProgressComponent) },
  { path: 'pspp/guide', loadComponent: () => import('@components/pspp/pspp-guide.component').then(m => m.PsppGuideComponent) },
  { path: 'pspp/benchmarks', loadComponent: () => import('@components/pspp/pspp-benchmarks.component').then(m => m.PsppBenchmarksComponent) },
  { path: 'pspp/states', loadComponent: () => import('@components/pspp/pspp-state-dag.component').then(m => m.PsppStateDagComponent) },
  { path: 'pspp/structure', loadComponent: () => import('@components/pspp/pspp-structure.component').then(m => m.PsppStructureComponent) },
  { path: 'pspp/ceramics', loadComponent: () => import('@components/pspp/pspp-ceramics.component').then(m => m.PsppCeramicsComponent) },
  { path: 'pspp/research', loadComponent: () => import('@components/pspp/pspp-research.component').then(m => m.PsppResearchComponent) },
  { path: 'business/odoo', loadComponent: () => import('@components/business/odoo-business.component').then(m => m.OdooBusinessComponent) },
  { path: 'business/start', loadComponent: () => import('@components/business/business-start.component').then(m => m.BusinessStartComponent) },
  { path: 'magnetics/motor', loadComponent: () => import('@components/magnetics/motor-view.component').then(m => m.MotorViewComponent) },
  { path: 'magnetics/clock-motor', loadComponent: () => import('@components/magnetics/clock-motor.component').then(m => m.ClockMotorComponent) },
  { path: 'magnetics/clock-views', loadComponent: () => import('@components/magnetics/clock-views.component').then(m => m.ClockViewsComponent) },
  { path: 'magnetics/fields', loadComponent: () => import('@components/magnetics/field-view.component').then(m => m.FieldViewComponent) },
  { path: 'co2/health', loadComponent: () => import('@components/climate/co2-health.component').then(m => m.Co2HealthComponent) },
  // Display pages may declare a NESTED route ('mealplan/planner',
  // 'nutrition/profile'): every segment after 'display' is joined
  // into :id so DisplayPage can match the row's pageRoute (a plain
  // `display/:id` path only ever matched one segment — NG04002).
  { matcher: displayPageMatcher, loadComponent: () => import('@components/dashboard/display-page/display-page').then(m => m.DisplayPageComponent) },
  { path: 'video-assets', loadComponent: () => import('@components/video/video-assets-page.component').then(m => m.VideoAssetsPageComponent) },
  { path: 'meetings', loadComponent: () => import('@components/collab/meetings.component').then(m => m.MeetingsComponent) },
  // ret-1b: the .arch topology — isles as blocks, demand vs capacity
  { path: 'arch', loadComponent: () => import('@components/reticulum/arch.component').then(m => m.ArchComponent) },
  // sep-4 (decision 9): engine data pages — placement, the
  // reachability ladder, usage windows; duals link here as their
  // secondary view.
  { path: 'engines/:engine', loadComponent: () => import('@components/engines/engine-page.component').then(m => m.EnginePageComponent) }
];

@NgModule({
  // sep-0: one componentless parent puts the single-app clamp guard
  // over every route without touching each row.
  imports: [RouterModule.forRoot([
    { path: '', canActivateChild: [shellAppGuard], children: routes },
  ])],
  exports: [RouterModule]
})
export class AppRoutingModule { }

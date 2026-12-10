import { CommonModule } from '@angular/common';
import { Component, HostListener, Input, OnChanges, OnInit, SimpleChanges } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router, RouterModule } from '@angular/router';
import { CRUDEservicesManager } from '@services/crude-services-manager';
import { AuthSessionService } from '@services/auth/auth-session.service';
import { escapeSpent } from './escape-first';
import { fetchData, isSolutionPath, payloadRows } from './data-source';
import { friendlyError } from './friendly-error';
import { PeopleService } from '@services/people.service';
import { KatexDisplayComponent } from '@components/shared/katex-display/katex-display.component';
import { CodeBlockComponent } from '@components/shared/code-block/code-block.component';
import { PolariService } from '@services/polari-service';
import { DisplayEventsService } from '@services/no-code-services/display-events.service';
import { clickIsOnControl, fieldText, fixedText, hasBlankParam, nextSelection, percentText, searchRows } from './class-rows-interaction';
import { RowActionConfig, actionShown, parseWeight, rowEditable } from './class-rows-action';
import { runRowAction } from './class-rows-action-run';

/**
 * Generic no-code class table: renders the live CRUDE rows of ANY
 * backend class, so a module's data gets a page by seeding a
 * DisplayDefinition — no per-module component work. Columns default
 * to the first row's simple fields (long text and *_json blobs are
 * skipped); pin them explicitly with the `columns` input when a page
 * wants a curated view.
 *
 * MULTI-REFERENCE USE. Set `filterField` + `filterValue` to make this
 * "the rows of X that reference THIS object" rather than "every row
 * of X" — the reference the page already knows, pushed down to the
 * server as a query param. That is the collection half of the
 * single-vs-multi reference pair; the single half is
 * `instance-detail-panel`.
 */
@Component({
  standalone: true,
  selector: 'class-rows-table',
  imports: [CommonModule, RouterModule, MatProgressSpinnerModule, KatexDisplayComponent, CodeBlockComponent],
  template: `
    <!-- td-5: what a row action answered (or why it was refused) sits ABOVE the table and outside its scroll box, so it is seen without scrolling -->
    <p *ngIf="message" class="message" [class.bad]="messageBad" role="status">{{ message }}</p>
    <!-- cpc A4: optional search box - narrows the rows already read to those with every typed word in some shown cell -->
    <input *ngIf="searchable" type="search" class="search" [placeholder]="searchPlaceholder || 'Search'" [value]="searchText"
           (input)="searchText = $any($event.target).value" aria-label="Search the rows">
    <div class="class-rows-table" [class.scrolls]="maxHeight > 0" [style.max-height.px]="maxHeight > 0 ? maxHeight : null">
      <div *ngIf="loading" class="state"><mat-spinner diameter="28"></mat-spinner></div>
      <div *ngIf="error" class="state error" [title]="errorDetail">{{ error }}
        <button *ngIf="errorSignIn" type="button" class="signin" (click)="signIn()">Sign in</button>
      </div>
      <table *ngIf="!loading && !error && shownRows.length > 0">
        <thead>
          <tr><th *ngFor="let column of activeColumns">{{ label(column) }}</th><th *ngIf="rowButtons.length"></th></tr>
        </thead>
        <tbody>
          <tr *ngFor="let row of shownRows; let i = index"
              [class.clickable]="clickable" [class.selected]="isSelected(row)"
              [attr.tabindex]="clickable ? 0 : null" [attr.aria-selected]="selectScope ? isSelected(row) : null"
              (click)="onRowClick(row, $event)" (keydown.enter)="onRowClick(row, $event)">
            <td *ngFor="let column of activeColumns"
                [title]="cellTitle(row, column)"
                [class.person]="formatOf(column) === 'person'"
                [class.latex]="formatOf(column) === 'latex'"
                [class.structured]="isJsonColumn(column)"
                [class.code]="formatOf(column) === 'code'"
                [class.clamped]="isLong(row, column) && !isExpanded(i, column)"
                [class.person-unresolved]="formatOf(column) === 'person' && !personName(row, column)">
              <ng-container [ngSwitch]="kindOf(row, column)">
                <katex-display *ngSwitchCase="'latex'" [latex]="cell(row, column)" [displayMode]="false" placeholder=""></katex-display>
                <a *ngSwitchCase="'ref'" class="ref" [routerLink]="refTarget(column, cell(row, column))">{{ cell(row, column) }}</a>
                <ng-container *ngSwitchCase="'refs'">
                  <a *ngFor="let r of refsOf(row, column)" class="ref chip" [routerLink]="['/object', r.cls, r.name]" [title]="r.cls">{{ r.name }}</a>
                  <span *ngIf="!refsOf(row, column).length" class="muted">—</span>
                </ng-container>
                <a *ngSwitchCase="'link'" class="ref" [href]="linkHref(row, column)" target="_blank" rel="noopener">open ↗</a>
                <a *ngSwitchCase="'view'" class="ref" [routerLink]="viewLink(row, column).path" [queryParams]="viewLink(row, column).query">show in view ↗</a>
                <code-block *ngSwitchCase="'code'" [text]="raw(row, column)"></code-block>
                <span *ngSwitchCase="'sha'" [title]="raw(row, column)">{{ cell(row, column) }}</span>
                <input *ngSwitchCase="'edit'" class="edit" type="number" [attr.min]="signedRow(row) ? null : 0" step="any" inputmode="decimal"
                       [value]="raw(row, column)" [attr.aria-label]="'New ' + label(column)"
                       (change)="commitEdit(row, column, $any($event.target))" (keydown.enter)="$any($event.target).blur()">
                <ng-container *ngSwitchCase="'json'">
                  <ng-container *ngIf="jsonPairs(row, column) as pairs">
                    <span *ngIf="!pairs.length" class="muted">—</span>
                    <div *ngFor="let kv of pairs" class="kv"><span class="k">{{ kv[0] }}</span><span class="v">{{ kv[1] }}</span></div>
                  </ng-container>
                </ng-container>
                <ng-container *ngSwitchDefault>{{ cell(row, column) }}</ng-container>
              </ng-container>
              <button *ngIf="isLong(row, column)" type="button" class="more" (click)="toggle(i, column)">{{ isExpanded(i, column) ? 'less' : 'more' }}</button>
            </td>
            <td *ngIf="rowButtons.length" class="row-action">
              <ng-container *ngFor="let a of rowButtons">
                <button *ngIf="actionAllowed(row, a)" type="button" class="act" [disabled]="busy" (click)="runRowAction(row, a)">{{ a.label || 'Do' }}</button>
              </ng-container>
            </td>
          </tr>
        </tbody>
      </table>
      <div *ngIf="!loading && !error && rows.length === 0" class="state">
        {{ emptyText || ('No ' + className + ' rows.') }}
      </div>
      <div *ngIf="!loading && !error && rows.length > 0 && shownRows.length === 0" class="state">No row matches the search.</div>
    </div>
  `,
  styles: [`
    .class-rows-table { overflow-x: auto; }
    /* maxHeight: the table scrolls INSIDE its own box and the header row stays in view */
    .class-rows-table.scrolls { overflow-y: auto; }
    .class-rows-table.scrolls th { position: sticky; top: 0; z-index: 1; background: var(--surface-primary, #fff); box-shadow: 0 1px 0 var(--border-medium, #ddd); }
    table { width: 100%; border-collapse: collapse; font-size: 0.9em; }
    th, td {
      text-align: left; padding: 6px 10px; vertical-align: top;
      border-bottom: 1px solid var(--border-medium, #ddd);
      /* bp-2c: cells WRAP (his: "I would like to enable wrapping"); a long one is clamped to three lines with a more/less toggle */
      white-space: normal; overflow-wrap: anywhere; max-width: 380px; min-width: 60px;
    }
    input.edit { width: 7em; font: inherit; padding: 2px 6px; border: 1px solid var(--border-medium, #bbb); border-radius: 4px; background: var(--surface, transparent); color: inherit; }
    /* a normal filled button: the nav pair is a dark surface with its own light text (--primary-color is the pale page colour here, so it read as disabled) */
    button.act { font: inherit; padding: 3px 12px; border: 1px solid var(--nav-background, #2e3a5c); border-radius: 12px; background: var(--nav-background, #2e3a5c); color: var(--nav-text, #fff); cursor: pointer; white-space: nowrap; }
    button.act:hover:not(:disabled) { background: var(--primary-hover-color, #4d4d6c); border-color: var(--primary-hover-color, #4d4d6c); }
    button.act:focus-visible { outline: 2px solid var(--nav-background, #2e3a5c); outline-offset: 2px; }
    button.act:disabled { opacity: 0.55; cursor: default; }
    .message { margin: 0 0 6px; padding: 6px 10px; font-size: 0.9em; color: var(--text-secondary, #666); border-left: 3px solid var(--border-medium, #bbb); overflow-wrap: anywhere; }
    .message.bad { color: var(--error-text, #b3261e); border-left-color: var(--error-text, #b3261e); }
    tr.clickable { cursor: pointer; }
    tr.clickable:hover { background: var(--surface-hover, #f3f3f3); }
    /* the picked row: a clear tint and a bar in the nav colour (the page's --primary-color is too pale to see) */
    tr.selected, tr.selected:hover { background: color-mix(in srgb, var(--nav-background, #2e3a5c) 16%, transparent); box-shadow: inset 4px 0 0 var(--nav-background, #2e3a5c); font-weight: 600; }
    tr.clickable:focus-visible { outline: 2px solid var(--nav-background, #2e3a5c); outline-offset: -2px; }
    td.clamped { position: relative; }
    td.clamped > :not(.more) { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
    td.structured { font-size: 0.92em; }
    .kv { display: flex; gap: 6px; line-height: 1.35; }
    .kv .k { color: var(--text-secondary, #666); flex: 0 0 auto; }
    .kv .k::after { content: ':'; }
    .kv .v { font-family: var(--font-mono, monospace); font-size: 0.95em; overflow-wrap: anywhere; }
    a.ref { color: var(--link-text, var(--brand-primary, #3f51b5)); text-decoration: none; border-bottom: 1px dotted currentColor; }
    a.ref:hover { border-bottom-style: solid; }
    a.ref.chip { display: inline-block; margin: 0 6px 2px 0; }
    .muted { color: var(--text-secondary, #666); }
    button.more { display: inline-block; margin-top: 2px; padding: 0 6px; border: 0; border-radius: 8px; background: var(--surface-variant, #eee); color: var(--text-secondary, #666); font: inherit; font-size: 0.8em; cursor: pointer; }
    .state.error .signin { margin-left: 10px; padding: 2px 10px; border-radius: 12px; border: 1px solid currentColor; background: transparent; color: inherit; cursor: pointer; font: inherit; font-size: .85em; }
    th { color: var(--text-secondary, #666); font-weight: 600; }
    td.latex { max-width: 520px; }
    td.code { max-width: 640px; min-width: 260px; }
    td.code code-block { display: block; }
    td.person-unresolved {
      font-family: var(--font-mono, monospace);
      color: var(--text-secondary, #666);
    }
    .state { padding: 16px; color: var(--text-secondary, #666); }
    .search { width: 100%; box-sizing: border-box; margin: 0 0 8px; padding: 6px 8px; }
    .state.error { color: var(--error-text, #b3261e); }
  `],
})
export class ClassRowsTableComponent implements OnInit, OnChanges {
  /** Backend class name, e.g. 'FoodItem', 'CompostLoopDefinition'. */
  @Input() className = '';
  /** Optional comma-separated column pin, e.g. 'name,status,notes'. */
  @Input() columns = '';
  /** Cap rendered rows (0 = all). */
  @Input() maxRows = 0;

  /**
   * Per-column rendering, as `column:format` pairs —
   * e.g. 'actor:person'. Two formats: `latex` — the cell is a LaTeX string
   * DERIVED by the backend (mathproofs: MathClaim.statement_latex from the
   * term, never authored) and is rendered through the shared katex-display
   * (pf-3: the LaTeX rendered from the term; no new component). And `person`:
   *
   *   PEOPLE (his rule D18-1). A Polari row keys a person by their opaque
   *   Keycloak subject id and never by a name, so an `actor` column holds a
   *   UUID. A `person` cell shows the first 8 characters of it with the
   *   whole id in the tooltip, and — when the viewer is signed in — the
   *   visible rows' subs go to `POST /api/security/people` in ONE batched
   *   call per render; whatever comes back replaces the short id with the
   *   name. The name is never stored: not in the row, not in localStorage,
   *   only in PeopleService's in-memory map for this tab. A viewer who may
   *   not resolve names (403) just keeps seeing the short id — no error.
   *
   *   `code` (ucd-iso-1): the cell is a plain multi-line string (e.g. a CIsotope's `source`) rendered through the
   *   shared `code-block` component — a monospace `<pre>` block, theme tokens only, no library, newlines
   *   preserved, with a "copy" control. Reusable anywhere a raw-text column needs to read like code.
   *
   *   `view` (sf): a VIRTUAL link column - `view:view:/display/pin-view?pin={id}` (column : format : target; no ':' or ',' inside the target).
   *   Every `{field}` in the target is replaced by that field of the row (URL-encoded), and the cell is an in-app link, so a table row opens
   *   the same item in a view page (the pin view reads ?pin= / ?surface= / ?connection=). A row missing a named field shows no link.
   *
   *   `sha` (ucd-iso-1): a hex digest column shown short (its first 10 characters + '…'), the whole value in the
   *   cell's tooltip — same shape as `person`'s short-id-with-full-tooltip, no resolution call needed.
   */
  @Input() columnFormats = '';

  /** Field on this class holding the reference to filter by
   *  (e.g. 'design_ref'). Empty = unfiltered. */
  @Input() filterField = '';

  /** The reference value the page is scoped to
   *  (e.g. 'clock-lavet-m0'). */
  @Input() filterValue = '';

  /** Show `*_json` config blobs as columns. Off by default because
   *  they are unreadable inline — but a curated page that has no
   *  better renderer yet can opt in rather than falling back to a
   *  whole-payload JSON dump. */
  @Input() includeJsonFields = false;

  /**
   * demo1: an optional GET path returning `{ok, rows}` of ALREADY-COMPUTED
   * records (e.g. board readiness — derived from several classes, not a
   * stored column of any one of them) — the same "fetch once, render as a
   * table" shape `named-graph-panel`'s `dataPath` uses for charts. When
   * set this REPLACES the CRUDE `className` read; `columns`,
   * `columnFormats`, `filterField`/`filterValue` and `maxRows` all still
   * apply to the rows that come back, so a computed table is configured
   * exactly like a live-class one. cpc A3: `solution:<name>?input=value&...#pick` runs that seeded solution
   * (POST /executeSolutionStepped) and lists its rows instead - see data-source.ts.
   */
  @Input() dataPath = '';
  /** Refresh CRUDE-backed tables after an engine action updates persisted rows. */
  @Input() refreshKey = '';

  /**
   * fsc-3 ROW INTERACTION (all optional; a table without them behaves exactly as before).
   *
   *   `selectField` + `selectScope`: a click on a row sets the PAGE SCOPE key `selectScope` to that row's `selectField` (the display page re-renders
   *   its open tab; another table reads it as `{scope:<key>}` in its dataPath). A second click on the selected row clears it, so does Escape (the
   *   click-toggle rule). `selectedValue` is the current value, normally `{scope:<key>}` so the page fills it in; the matching row is highlighted.
   *
   *   `rowLinkTabField`: a click on a row opens the page tab whose key is that field of the row (`?tab=`) - a place to go, so no toggle.
   *
   *   `emptyText`: the words shown when there is nothing to list - and INSTEAD of a fetch while the dataPath still has an empty `param=`
   *   (a scope nothing has picked yet), so a dependent table says what to do rather than erroring.
   */
  @Input() selectField = '';
  @Input() selectScope = '';
  @Input() selectedValue = '';
  @Input() rowLinkTabField = '';
  @Input() emptyText = '';

  /** Cap the table's height in px (0 = no cap): it scrolls inside its own box and its header row stays in view. For a long ranked list that must not push the rest of the page down. */
  @Input() maxHeight = 0;
  /** cpc A4: show a search box; typed words narrow the rows (case-insensitive, every word must appear in some shown column).
   *  Client-side over the rows already read, so it works the same for CRUDE, GET and solution-backed tables. */
  @Input() searchable = false;
  @Input() searchPlaceholder = '';
  searchText = '';

  /**
   * fsc-3 EDITING (all optional). `editFields` = csv of NUMERIC columns shown as input boxes; leaving a box (or Enter) calls `editAction`
   * ({method, path, body_template}: `{field}` = a field of the row, a body value of exactly "{value}" = the edited number) and, on success,
   * sets page scope `rev` so every table whose dataPath carries `rev=r{scope:rev}` fetches again. `editEnabledField`: the row field that must
   * be truthy for the row's boxes to show (else the number is plain text). `rowAction` = {label, method, path, body_template, show_when_field,
   * then_scope: {key, from}}: a button in the row's last cell, same templating; `then_scope` sets scope `key` to the response's field `from`.
   * A refused call (e.g. the door's 409 "copy it first") shows the door's own words under the table and refetches, so the box never lies.
   * `editSignedField` (tmp-1): the row field that, when truthy, lets that row's boxes take a NEGATIVE number (a temperature, a coefficient).
   */
  @Input() editFields = '';
  @Input() editAction: RowActionConfig | null = null;
  @Input() editEnabledField = '';
  @Input() editSignedField = '';
  @Input() rowAction: RowActionConfig | null = null;
  /** cpc A5: more buttons per row (e.g. Download CAD + Download assembly + Save to bench), each a RowActionConfig, after `rowAction`. */
  @Input() rowActions: RowActionConfig[] = [];

  get rowButtons(): RowActionConfig[] {
    return [this.rowAction, ...(this.rowActions || [])].filter((a): a is RowActionConfig => !!a);
  }

  /** The last edit / action outcome in words, and whether a call is in flight. */
  message = '';
  messageBad = false;
  busy = false;

  rows: any[] = [];
  activeColumns: string[] = [];
  loading = true;
  error: string | null = null;

  /** column -> format, parsed from `columnFormats` once. */
  private formats: Record<string, string> = {};
  /** Bumped when names arrive, so the template re-reads the person cells. */
  private resolvedAt = 0;

  errorDetail = '';
  errorSignIn = false;
  /** column -> format argument (`name:ref:MathClaim` → 'MathClaim'). */
  private formatArgs: Record<string, string> = {};
  private expandedCells = new Set<string>();

  constructor(
    private crudeManager: CRUDEservicesManager,
    private people: PeopleService,
    private authSession: AuthSessionService,
    private http: HttpClient,
    private polariService: PolariService,
    private displayEvents: DisplayEventsService,
    private router: Router,
  ) {}

  /** fsc-3: true when a click on a row does something (selects it in the page scope, or opens a tab). */
  get clickable(): boolean {
    return !!((this.selectField && this.selectScope) || this.rowLinkTabField);
  }

  isSelected(row: any): boolean {
    return !!(this.selectField && this.selectScope && this.selectedValue) && fieldText(row, this.selectField) === this.selectedValue;
  }

  onRowClick(row: any, event?: Event): void {
    if (clickIsOnControl(event?.target ?? null)) { return; }
    if (this.rowLinkTabField) {
      const key = fieldText(row, this.rowLinkTabField);
      // hsp-3b: with a selection too, the click carries the row INTO the tab it opens (a place to go, so set - never toggled off)
      if (key && this.selectField && this.selectScope) { this.setScope(fieldText(row, this.selectField)); }
      if (key) { void this.router.navigate([], { queryParams: { tab: key }, queryParamsHandling: 'merge' }); }
      return;
    }
    if (this.selectField && this.selectScope) { this.setScope(nextSelection(row, this.selectField, this.selectedValue)); }
  }

  /** Escape clears this table's selection (click-toggle rule); a table with nothing selected ignores it. An Escape a picture already spent on its own
   *  selection (escape-first.ts) is left alone: one Escape clears one thing, and the picked session a bench picture is bound to stays picked. */
  @HostListener('document:keydown.escape', ['$event'])
  onEscape(ev?: Event): void {
    if (escapeSpent(ev)) { return; }
    if (this.selectScope && this.selectedValue) { this.setScope(''); }
  }

  private setScope(value: string): void {
    this.displayEvents.dispatch({ name: 'setScope', payload: { key: this.selectScope, value }, sourceState: '', channel: 'frontend' });
  }

  signIn(): void { void this.authSession.login(); }

  /** cpc A4: the rows on screen - all of them, or those matching every typed search word. */
  get shownRows(): any[] {
    return searchRows(this.rows, this.activeColumns, this.searchText);
  }

  /** fsc-3: the page re-substitutes a table's inputs in place (a scope changed): a new dataPath fetches again, a new selectedValue only re-marks the row. */
  ngOnChanges(changes: SimpleChanges): void {
    const reload = ['dataPath', 'refreshKey', 'className', 'filterField', 'filterValue']
      .some(key => { const c = changes[key]; return c && !c.firstChange && c.currentValue !== c.previousValue; });
    if (reload) {
      this.loading = true;
      this.error = null;
      this.ngOnInit();
    }
  }

  ngOnInit(): void {
    if (!this.className && !this.dataPath) {
      this.loading = false;
      this.error = 'class-rows-table: no className or dataPath input.';
      return;
    }
    this.formats = this.parseFormats(this.columnFormats);
    if (this.dataPath && hasBlankParam(this.dataPath)) {
      this.loading = false;                     // fsc-3: a scope nobody has picked yet - say what to do, do not ask the door
      this.rows = [];
      return;
    }
    if (this.dataPath) {
      // bugfix: a bare dataPath like `/api/board/boards/readiness` must resolve
      // against the BACKEND origin, not the SPA's own origin — otherwise the
      // dev server/router serves index.html back and the JSON parse fails
      // with "Unrecognized token '<'". Same pattern as named-graph-panel and
      // api-svg-panel's dataPath fetches.
      // cpc A3: a `solution:<name>?..#pick` dataPath runs that solution instead of a GET (data-source.ts).
      fetchData(this.http, this.polariService, this.dataPath).subscribe({
        next: (payload: any) => {
          const rows = payloadRows(payload, isSolutionPath(this.dataPath));
          if (payload && payload.ok === false) {
            this.loading = false;
            this.error = payload.error || `GET ${this.dataPath} refused.`;
            return;
          }
          this.applyRows(rows);
        },
        error: (err: any) => {
          this.loading = false;
          const f = friendlyError(err, `read ${this.dataPath}`);
          this.error = f.text; this.errorDetail = f.detail; this.errorSignIn = f.signIn;
        },
      });
      return;
    }
    // bp-2a: a comma-separated filterValue is a SET (the page scope's `{scope:tree.nodes}`): read all, keep members
    const isSet = !!this.filterValue && this.filterValue.includes(',');
    const filter = this.filterField && this.filterValue && !isSet
      ? { [this.filterField]: this.filterValue }
      : undefined;
    this.crudeManager.getCRUDEclassService(this.className).readAll(filter).subscribe({
      next: (envelope: any) => {
        const rows = envelope?.[0]?.[this.className]?.[0]?.data ?? [];
        this.applyRows(rows);
      },
      error: (err: any) => {
        this.loading = false;
        const f = friendlyError(err, `read ${this.className}`);
        this.error = f.text; this.errorDetail = f.detail; this.errorSignIn = f.signIn;
      },
    });
  }

  /** Shared tail for both sources: client-side filter (always — the server-side `filter` above is an
   *  optimization for the CRUDE path only, computed `dataPath` rows always filter here), cap, derive
   *  columns, resolve person cells. */
  private applyRows(rowsIn: any[]): void {
    let rows = rowsIn || [];
    if (this.filterField && this.filterValue) {
      const members = new Set(this.filterValue.split(',').map((v) => v.trim()).filter(Boolean));
      rows = rows.filter((r: any) => members.has(String(r?.[this.filterField] ?? '')));
    }
    this.rows = this.maxRows > 0 ? rows.slice(0, this.maxRows) : rows;
    this.activeColumns = this.columns
      ? this.columns.split(',').map((column) => column.trim()).filter(Boolean)
      : this.deriveColumns(this.rows[0]);
    this.loading = false;
    this.resolvePeople();
  }

  private deriveColumns(first: any): string[] {
    if (!first || typeof first !== 'object') {
      return [];
    }
    return Object.keys(first)
      .filter((key) => this.includeJsonFields || !key.endsWith('_json'))
      .filter((key) => !key.startsWith('_'))
      .filter((key) => {
        const value = first[key];
        return value === null
          || ['string', 'number', 'boolean'].includes(typeof value);
      })
      .filter((key) => String(first[key] ?? '').length <= 120)
      .slice(0, 8);
  }

  private parseFormats(spec: string): Record<string, string> {
    const out: Record<string, string> = {};
    (spec || '').split(',').forEach((pair) => {
      const [column, format, arg] = pair.split(':').map((part) => (part || '').trim());
      if (column && format) { out[column] = format; if (arg) { this.formatArgs[column] = arg; } }
    });
    return out;
  }

  /** '' when the column renders plainly, else the format it was marked with. */
  formatOf(column: string): string {
    return this.formats[column] || '';
  }

  /**
   * ONE batched call per table render: every distinct subject id in the
   * `person` columns of the rows now on screen. Names come back into the
   * service's in-memory map; the cells re-read them.
   */
  private resolvePeople(): void {
    const personColumns = this.activeColumns.filter((c) => this.formatOf(c) === 'person');
    if (personColumns.length === 0) { return; }
    const subs: string[] = [];
    this.rows.forEach((row) => personColumns.forEach((column) => {
      const value = String(row?.[column] ?? '').trim();
      if (value) { subs.push(value); }
    }));
    if (subs.length === 0) { return; }
    this.people.resolve(subs).then(() => { this.resolvedAt = Date.now(); });
  }

  /** The resolved name for a person cell, or '' while it is (or stays) a bare id. */
  personName(row: any, column: string): string {
    void this.resolvedAt;                    // re-read once the batch has answered
    return this.people.nameFor(String(row?.[column] ?? '').trim());
  }

  /** The tooltip: a person cell always shows the WHOLE subject id it stands for. */
  cellTitle(row: any, column: string): string {
    const raw = this.raw(row, column);
    if (this.formatOf(column) !== 'person' || !raw) { return raw; }
    const name = this.personName(row, column);
    return name ? `${name} — ${raw}` : raw;
  }

  cell(row: any, column: string): string {
    const raw = this.raw(row, column);
    if (!raw) { return raw; }
    const f = this.formatOf(column);
    if (f === 'person') { return this.personName(row, column) || PeopleService.short(raw); }
    /** `sha` (ClassRowsTableComponent.columnFormats, e.g. `sha256:sha`): a hex digest is unreadable in full in a
     *  table row — shown as its first 10 characters, the whole value in the tooltip (`cellTitle` below, same
     *  fallback-to-`raw` path `person` already uses). */
    if (f === 'sha') { return raw.length > 12 ? `${raw.slice(0, 10)}…` : raw; }
    /** `fixed` (e.g. `score:fixed:1`): a number shown with that many decimals (default 1); the tooltip keeps the precise value. */
    if (f === 'fixed') { return fixedText(raw, this.formatArgs[column]); }
    /** cpc A6 `percent` (e.g. `worst_water:percent:1`): a 0-1 fraction shown as a percentage (default 1 decimal); tooltip keeps the raw value. */
    if (f === 'percent') { return percentText(raw, this.formatArgs[column]); }
    return raw;
  }


  // ---- bp-2c: readable cells — JSON as key/value lines, references as links, long text clamped ----------------

  /** A column header a person reads: `about_refs_json` → 'about refs', `source_node` → 'source node'. */
  label(column: string): string {
    return column.replace(/_json$/, '').replace(/_/g, ' ');
  }

  /** `*_json` columns render as structure unless a format says otherwise. */
  isJsonColumn(column: string): boolean {
    const f = this.formatOf(column);
    return f === 'json' || (!f && column.endsWith('_json'));
  }

  /** fsc-3: true when this column is an edit box on this row. */
  isEditCell(row: any, column: string): boolean {
    return !!this.editAction && this.editFields.split(',').map((x) => x.trim()).includes(column) && rowEditable(row, this.editEnabledField);
  }

  /** tmp-1: true when this row's boxes may take a negative number. */
  signedRow(row: any): boolean {
    return !!this.editSignedField && rowEditable(row, this.editSignedField);
  }

  actionAllowed(row: any, action: RowActionConfig | null = this.rowAction): boolean {
    return actionShown(row, action);
  }

  /** An edit box was left: send the number to the configured door. */
  commitEdit(row: any, column: string, box: HTMLInputElement): void {
    const signed = this.signedRow(row);
    const n = parseWeight(box.value, signed);
    if (n === null) {
      this.say(signed ? 'Type a number.' : 'Type a number of 0 or more.', true);
      box.value = this.raw(row, column);
      return;
    }
    if (String(n) === String(row?.[column])) { return; }       // unchanged: nothing to save
    this.call(this.editAction, row, n);
  }

  runRowAction(row: any, action: RowActionConfig | null = this.rowAction): void {
    this.call(action, row);
  }

  private say(text: string, bad: boolean): void { this.message = text; this.messageBad = bad; }

  private call(action: RowActionConfig | null, row: any, value?: number): void {
    if (!action || this.busy) { return; }
    this.busy = true;
    runRowAction(this.http, this.polariService, this.displayEvents, action, row, value).subscribe((out) => {
      this.busy = false;
      if (!out.ok) {                                       // refused / failed: say why and show what is really stored
        this.say(out.message, true);
        this.loading = true;
        this.ngOnInit();
        return;
      }
      const isRowButton = action !== this.editAction;
      this.say(isRowButton ? 'Done.' : 'Saved.', false);
      if (isRowButton) { this.loading = true; this.ngOnInit(); }   // the acted-on table shows the new state too
    });
  }

  kindOf(row: any, column: string): string {
    const f = this.formatOf(column);
    if (this.isEditCell(row, column)) { return 'edit'; }
    if (f === 'latex' && this.cell(row, column)) { return 'latex'; }
    if (f === 'ref' && this.cell(row, column)) { return 'ref'; }
    if (f === 'refs') { return 'refs'; }
    if (f === 'link' && this.cell(row, column)) { return 'link'; }
    if (f === 'view') { return this.viewLink(row, column).path ? 'view' : 'plain'; }
    if (f === 'code') { return 'code'; }
    if (f === 'sha' && this.cell(row, column)) { return 'sha'; }
    if (this.isJsonColumn(column)) { return 'json'; }
    return 'plain';
  }

  /** A `view` cell's in-app target: the path and the query params of the template with every `{field}` filled from the row; `path` is '' when a field is missing. */
  viewLink(row: any, column: string): { path: string; query: Record<string, string> } {
    const tpl = this.formatArgs[column] || '';
    let missing = false;
    // `view:{route}` - the WHOLE template is one field holding an in-app path ('/parts', '/display/x?tab=y'): that path is the
    // target as written (not URL-encoded, which would turn '/' into %2F). Anything that is not an in-app path shows no link.
    const whole = /^\{([A-Za-z0-9_]+)\}$/.exec(tpl);
    if (whole) {
      const v = row?.[whole[1]];
      return typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? this.splitRoute(v) : { path: '', query: {} };
    }
    const filled = tpl.replace(/\{([A-Za-z0-9_]+)\}/g, (_m, f) => {
      const v = row?.[f];
      if (v === null || v === undefined || v === '') { missing = true; return ''; }
      return encodeURIComponent(String(v));
    });
    const link = this.splitRoute(filled);
    return { path: missing ? '' : link.path, query: link.query };
  }

  /** '/a/b?x=1&y=2' -> routerLink path + queryParams. */
  private splitRoute(target: string): { path: string; query: Record<string, string> } {
    const i = target.indexOf('?');
    const query: Record<string, string> = {};
    if (i >= 0) {
      target.slice(i + 1).split('&').filter(Boolean).forEach((kv) => {
        const j = kv.indexOf('=');
        query[decodeURIComponent(j < 0 ? kv : kv.slice(0, j))] = j < 0 ? '' : decodeURIComponent(kv.slice(j + 1));
      });
    }
    return { path: i < 0 ? target : target.slice(0, i), query };
  }

  /** The detail view of the object a `ref` cell names: /object/<Class>/<name>; the class comes from the format argument. */
  refTarget(column: string, name: string): any[] {
    return ['/object', this.formatArgs[column] || 'Object', name];
  }

  /**
   * A `link` cell's href: an absolute URL (e.g. a cited DKRed page) passes through unchanged; a path relative to
   * the API root (e.g. FabricationExport.artifact_url, `/api/pcb/artifacts/<board>/<path>` — the arturl fix: it
   * no longer requires POLARI_PUBLIC_BASE_URL) resolves against the configured backend base, the same way
   * api-svg-panel's fetchSvg() already does.
   */
  linkHref(row: any, column: string): string {
    const v = this.cell(row, column);
    if (!v) { return v; }
    return /^https?:\/\//.test(v) ? v : this.polariService.getBackendBaseUrl() + v;
  }

  private parsed(row: any, column: string): any {
    const v = row?.[column];
    if (v === null || v === undefined || v === '') { return null; }
    if (typeof v !== 'string') { return v; }
    try { return JSON.parse(v); } catch { return v; }
  }

  /** A `refs` cell: JSON ["Class:name", …], [{class,name}], or a csv of "Class:name". */
  refsOf(row: any, column: string): { cls: string; name: string }[] {
    let v = this.parsed(row, column);
    if (typeof v === 'string') { v = v.split(',').map((x) => x.trim()).filter(Boolean); }
    if (!Array.isArray(v)) { return []; }
    return v.map((e: any) => {
      if (e && typeof e === 'object') { return { cls: String(e.class || e.cls || e.className || 'Object'), name: String(e.name || '') }; }
      const t = String(e); const i = t.indexOf(':');
      return i > 0 ? { cls: t.slice(0, i), name: t.slice(i + 1) } : { cls: this.formatArgs[column] || 'Object', name: t };
    }).filter((r) => r.name);
  }

  /** JSON as lines a person reads: an object → its key/values; a list → numbered values; scalars → one line. */
  jsonPairs(row: any, column: string): [string, string][] {
    const v = this.parsed(row, column);
    if (v === null) { return []; }
    const short = (x: any): string => (x !== null && typeof x === 'object') ? JSON.stringify(x) : String(x);
    if (Array.isArray(v)) {
      if (!v.length) { return []; }
      if (v.every((x) => x === null || typeof x !== 'object')) { return [['', v.map(short).join(', ')]]; }
      return v.map((x, i) => [String(i + 1), short(x)] as [string, string]);
    }
    if (typeof v === 'object') { return Object.keys(v).map((k) => [k, short(v[k])] as [string, string]); }
    return [['', String(v)]];
  }

  isLong(row: any, column: string): boolean {
    // `code` renders its own scrolling block (never clamped to three lines like prose); `sha` is already shortened.
    if (['latex', 'code', 'sha'].includes(this.formatOf(column))) { return false; }
    const n = this.isJsonColumn(column) ? this.jsonPairs(row, column).reduce((a, kv) => a + kv[0].length + kv[1].length + 2, 0) : this.raw(row, column).length;
    return n > 160;
  }

  isExpanded(i: number, column: string): boolean { return this.expandedCells.has(`${i}:${column}`); }

  toggle(i: number, column: string): void {
    const k = `${i}:${column}`;
    if (this.expandedCells.has(k)) { this.expandedCells.delete(k); } else { this.expandedCells.add(k); }
  }

  /** Public: `code`/`sha` cells in the template read the whole (untruncated) value directly. */
  raw(row: any, column: string): string {
    const value = row?.[column];
    if (value === null || value === undefined) {
      return '';
    }
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }
}

import { useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  Bell,
  Bolt,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Gauge,
  Leaf,
  LogOut,
  Menu,
  Radio,
  Settings2,
  ShieldCheck,
  Sparkles,
  Waves,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type Point = {
  time: string;
  consumed: number;
  renewable: number;
  emissions: number;
};

type Overview = {
  tenant: string;
  updated_at: string;
  latest_reading_at: string | null;
  latest_ingested_at: string | null;
  active_meter_count: number;
  reading_count: number;
  measured_reading_count: number;
  estimated_reading_count: number;
  other_quality_reading_count: number;
  totals: {
    consumed_kwh: number;
    renewable_kwh: number;
    matched_kwh: number;
    emissions_kgco2: number;
  };
  points: Point[];
};

const emptyOverview: Overview = {
  tenant: "Workspace",
  updated_at: "",
  latest_reading_at: null,
  latest_ingested_at: null,
  active_meter_count: 0,
  reading_count: 0,
  measured_reading_count: 0,
  estimated_reading_count: 0,
  other_quality_reading_count: 0,
  totals: {
    consumed_kwh: 0,
    renewable_kwh: 0,
    matched_kwh: 0,
    emissions_kgco2: 0,
  },
  points: [],
};

type DataStatus = "loading" | "live" | "empty" | "offline";
type ReportStatus = "PENDING" | "RUNNING" | "SUCCESS" | "FAILURE";
type ReportTotals = {
  consumed_kwh: string;
  generated_kwh: string;
  matched_green_kwh: string;
  net_grid_kwh: string;
  emissions_kgco2: string;
};
type CarbonReport = {
  id: string;
  status: ReportStatus;
  result?: { daily: Record<string, ReportTotals> };
  error?: string;
};

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8001";
const TOKEN_KEY = "mrv_access_token";
const TENANT_KEY = "mrv_tenant_id";
const REFRESH_INTERVAL_MS = 30_000;
const FRESH_READING_WINDOW_MS = 30 * 60 * 1000;

function formatNumber(value: number, digits = 0) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(value);
}

function MetricCard({
  label,
  value,
  unit,
  detail,
  icon,
  accent,
}: {
  label: string;
  value: string;
  unit: string;
  detail: string;
  icon: React.ReactNode;
  accent: string;
}) {
  return (
    <article className="metric-card">
      <div className="metric-card__top">
        <span className="metric-card__label">{label}</span>
        <span className="metric-card__icon" style={{ color: accent, background: `${accent}16` }}>
          {icon}
        </span>
      </div>
      <div className="metric-card__value">
        {value}<span>{unit}</span>
      </div>
      <div className="metric-card__detail">{detail}</div>
    </article>
  );
}

function App() {
  const [overview, setOverview] = useState<Overview>(emptyOverview);
  const [dataStatus, setDataStatus] = useState<DataStatus>("loading");
  const [loadError, setLoadError] = useState("");
  const [token, setToken] = useState(() => window.localStorage.getItem(TOKEN_KEY));
  const [tenantId, setTenantId] = useState(() => window.localStorage.getItem(TENANT_KEY));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [tenantName, setTenantName] = useState("");
  const [isRegistering, setIsRegistering] = useState(false);
  const [authError, setAuthError] = useState("");
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [report, setReport] = useState<CarbonReport | null>(null);
  const [reportError, setReportError] = useState("");
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);

  async function loadOverview(
    authToken = token,
    workspaceId = tenantId,
    showRefreshing = false,
  ) {
    if (!authToken) return;
    if (showRefreshing) setIsRefreshing(true);
    try {
      const query = workspaceId ? `?tenant_id=${encodeURIComponent(workspaceId)}` : "";
      const response = await fetch(`${API_URL}/v1/dashboard/overview${query}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (response.status === 401) {
        window.localStorage.removeItem(TOKEN_KEY);
        window.localStorage.removeItem(TENANT_KEY);
        setToken(null);
        setTenantId(null);
        setAuthError("Your session expired. Sign in again.");
        return;
      }
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.detail ?? "Could not load live meter data.");
      }
      const data = (await response.json()) as Overview;
      setOverview(data);
      setDataStatus(data.reading_count ? "live" : "empty");
      setLoadError("");
    } catch (error) {
      setDataStatus("offline");
      setLoadError(error instanceof Error ? error.message : "Could not load live meter data.");
    } finally {
      if (showRefreshing) setIsRefreshing(false);
    }
  }

  async function generateReport() {
    if (!token || !tenantId) return;
    setIsGeneratingReport(true);
    setReportError("");
    try {
      const end = new Date();
      const start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
      const response = await fetch(`${API_URL}/v1/reports/carbon`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          tenant_id: tenantId,
          start: start.toISOString(),
          end: end.toISOString(),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.detail ?? "Could not generate the report.");
      }
      setReport(result as CarbonReport);
    } catch (error) {
      setReportError(error instanceof Error ? error.message : "Could not generate the report.");
    } finally {
      setIsGeneratingReport(false);
    }
  }

  async function submitAuth(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError("");
    setIsAuthenticating(true);
    try {
      const response = await fetch(
        `${API_URL}/v1/auth/${isRegistering ? "register" : "login"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            isRegistering
              ? { email, password, tenant_name: tenantName }
              : { email, password },
          ),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        const detail = Array.isArray(result.detail) ? result.detail.join(" ") : result.detail;
        throw new Error(detail ?? "Could not sign in.");
      }

      const accessToken = result.access_token as string;
      let workspaceId = result.tenant?.id as string | undefined;
      if (!workspaceId) {
        const tenantsResponse = await fetch(`${API_URL}/v1/tenants`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!tenantsResponse.ok) throw new Error("Could not load your workspaces.");
        const tenants = (await tenantsResponse.json()) as Array<{ id: string }>;
        workspaceId = tenants[0]?.id;
      }
      if (!workspaceId) throw new Error("Your account has no workspace yet.");

      window.localStorage.setItem(TOKEN_KEY, accessToken);
      window.localStorage.setItem(TENANT_KEY, workspaceId);
      setTenantId(workspaceId);
      setToken(accessToken);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Could not sign in.");
    } finally {
      setIsAuthenticating(false);
    }
  }

  function signOut() {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(TENANT_KEY);
    setToken(null);
    setTenantId(null);
    setOverview(emptyOverview);
    setDataStatus("loading");
    setLoadError("");
    setReport(null);
  }

  useEffect(() => {
    if (!token) return;
    void loadOverview(token, tenantId);
    const intervalId = window.setInterval(
      () => void loadOverview(token, tenantId),
      REFRESH_INTERVAL_MS,
    );
    return () => window.clearInterval(intervalId);
  }, [token, tenantId]);

  useEffect(() => {
    if (!token || !report || (report.status !== "PENDING" && report.status !== "RUNNING")) return;
    let active = true;
    const intervalId = window.setInterval(() => {
      void fetch(`${API_URL}/v1/reports/${encodeURIComponent(report.id)}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(async (response) => {
          if (!response.ok) throw new Error("Could not check report status.");
          const result = (await response.json()) as CarbonReport;
          if (active) setReport(result);
        })
        .catch((error: unknown) => {
          if (active) {
            setReportError(error instanceof Error ? error.message : "Could not check report status.");
          }
        });
    }, 3_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [token, report?.id, report?.status]);

  if (!token) {
    return (
      <main className="auth-page">
        <form className="auth-card" onSubmit={(event) => void submitAuth(event)}>
          <div className="brand auth-brand">
            <div className="brand__mark"><Leaf size={19} strokeWidth={2.5} /></div>
            <div><strong>mrv</strong><span>command center</span></div>
          </div>
          <p className="eyebrow">Predictive Green Energy Engine</p>
          <h1>{isRegistering ? "Create your workspace" : "Welcome back"}</h1>
          <p className="auth-description">
            {isRegistering
              ? "Start tracking interval energy, renewable matching, and carbon emissions."
              : "Sign in to view your energy and carbon data."}
          </p>
          <label htmlFor="auth-email">Email</label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          <label htmlFor="auth-password">Password</label>
          <input
            id="auth-password"
            type="password"
            autoComplete={isRegistering ? "new-password" : "current-password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={isRegistering ? 12 : 1}
            required
          />
          {isRegistering && (
            <>
              <label htmlFor="tenant-name">Workspace name</label>
              <input
                id="tenant-name"
                value={tenantName}
                onChange={(event) => setTenantName(event.target.value)}
                maxLength={255}
                required
              />
            </>
          )}
          {authError && <p className="auth-error" role="alert">{authError}</p>}
          <button className="primary-button auth-submit" type="submit" disabled={isAuthenticating}>
            {isAuthenticating ? "Please wait…" : isRegistering ? "Create account" : "Sign in"}
          </button>
          <button
            className="auth-switch"
            type="button"
            onClick={() => {
              setIsRegistering(!isRegistering);
              setAuthError("");
            }}
          >
            {isRegistering ? "Already have an account? Sign in" : "New here? Create a workspace"}
          </button>
        </form>
      </main>
    );
  }

  const { totals } = overview;
  const renewableShare = totals.consumed_kwh ? (totals.matched_kwh / totals.consumed_kwh) * 100 : 0;
  const latestReadingTime = overview.latest_reading_at
    ? new Date(overview.latest_reading_at)
    : null;
  const readingIsFresh = latestReadingTime
    ? Date.now() - latestReadingTime.getTime() <= FRESH_READING_WINDOW_MS
    : false;
  const statusLabel =
    dataStatus === "offline"
      ? "API unavailable"
      : dataStatus === "loading"
        ? "Connecting"
        : !latestReadingTime
          ? "Waiting for telemetry"
          : readingIsFresh
            && overview.reading_count
            ? "Live telemetry"
            : "Stale telemetry";
  const lastReadingLabel = latestReadingTime
    ? new Intl.DateTimeFormat("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(latestReadingTime)
    : "No meter readings received yet";
  const reportSummary = report?.result
    ? Object.values(report.result.daily).reduce(
        (total, day) => ({
          consumed: total.consumed + Number(day.consumed_kwh),
          generated: total.generated + Number(day.generated_kwh),
          emissions: total.emissions + Number(day.emissions_kgco2),
        }),
        { consumed: 0, generated: 0, emissions: 0 },
      )
    : null;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "sidebar--open" : ""}`}>
        <div className="brand">
          <div className="brand__mark"><Leaf size={19} strokeWidth={2.5} /></div>
          <div><strong>mrv</strong><span>command center</span></div>
        </div>
        <div className="workspace-switcher">
          <div className="workspace-avatar">NM</div>
          <div><span>Workspace</span><strong>{overview.tenant}</strong></div>
          <ChevronDown size={15} />
        </div>
        <nav className="nav-list" aria-label="Main navigation">
          <p className="nav-list__eyebrow">Monitor</p>
          <a className="nav-item nav-item--active" href="#overview"><Gauge size={17} />Overview</a>
          <a className="nav-item" href="#energy"><Bolt size={17} />Energy flows</a>
          <a className="nav-item" href="#reports"><BarChart3 size={17} />Reports</a>
          <p className="nav-list__eyebrow">Manage</p>
          <a className="nav-item" href="#meters"><Radio size={17} />Meters <span className="nav-status-dot" /></a>
          <a className="nav-item" href="#compliance"><ShieldCheck size={17} />Data quality</a>
          <a className="nav-item" href="#settings"><Settings2 size={17} />Settings</a>
        </nav>
        <div className="sidebar__bottom">
          <div className="help-card"><CircleHelp size={18} /><div><strong>Need a hand?</strong><span>Talk to your energy analyst</span></div></div>
          <div className="user-row"><div className="user-avatar">JD</div><div><strong>Jordan Davis</strong><span>Administrator</span></div><ChevronDown size={15} /></div>
        </div>
      </aside>

      <main className="main-content" id="overview">
        <header className="topbar">
          <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileNav(!mobileNav)}><Menu size={20} /></button>
          <div className="breadcrumbs"><span>Workspace</span><span>/</span><strong>Overview</strong></div>
          <div className="topbar__actions"><div className={`live-pill live-pill--${dataStatus}`}><span className="pulse-dot" />{statusLabel}</div><button className="icon-button" aria-label="Notifications"><Bell size={18} /><span className="notification-dot" /></button><button className="icon-button" aria-label="Sign out" onClick={signOut}><LogOut size={18} /></button><div className="topbar-avatar">JD</div></div>
        </header>

        <div className="page-content">
          <section className="page-heading">
            <div><div className="eyebrow"><Activity size={14} /> Operational view</div><h1>Energy monitoring</h1><p>Live meter readings and carbon calculations for the last 24 hours.</p></div>
            <div className="heading-actions"><span className="date-control"><CalendarDays size={16} />Last 24 hours</span><button className="primary-button" onClick={() => void loadOverview(token, tenantId, true)} disabled={isRefreshing}><Sparkles size={16} />{isRefreshing ? "Refreshing" : "Refresh data"}</button></div>
          </section>

          <div className={`notice-bar ${dataStatus === "offline" ? "notice-bar--error" : ""}`}>
            <div className="notice-bar__message">
              <span className="notice-icon">{dataStatus === "live" && readingIsFresh ? <CheckCircle2 size={16} /> : <Radio size={16} />}</span>
              <span>
                <strong>{statusLabel}.</strong>{" "}
                {dataStatus === "offline"
                  ? loadError
                  : dataStatus === "loading"
                    ? "Connecting to the energy API."
                    : overview.reading_count
                      ? `${formatNumber(renewableShare, 1)}% of consumption is matched with renewable energy in the displayed window.`
                      : `${overview.active_meter_count} active meter(s); no telemetry has been received in the displayed window.`}
              </span>
            </div>
            <span className="notice-bar__updated">Last reading: {lastReadingLabel}</span>
          </div>

          <section className="metrics-grid" aria-label="Key metrics">
            <MetricCard label="Energy consumed" value={formatNumber(totals.consumed_kwh, 2)} unit=" kWh" detail={`${formatNumber(overview.reading_count)} intervals · last 24 hours`} icon={<Bolt size={18} />} accent="#e9a23b" />
            <MetricCard label="Renewable matched" value={formatNumber(totals.matched_kwh, 2)} unit=" kWh" detail={`${formatNumber(totals.renewable_kwh, 2)} kWh generated`} icon={<Leaf size={18} />} accent="#1ea675" />
            <MetricCard label="Grid emissions" value={formatNumber(totals.emissions_kgco2, 2)} unit=" kgCO₂e" detail="Calculated from tenant grid factor" icon={<Waves size={18} />} accent="#3c91b7" />
            <MetricCard label="Matching coverage" value={formatNumber(renewableShare, 1)} unit="%" detail="Matched renewable / consumed" icon={<ShieldCheck size={18} />} accent="#c46952" />
          </section>

          <section className="dashboard-grid">
            <article className="panel chart-panel" id="energy">
              <div className="panel__header"><div><span className="panel__kicker">Energy intelligence</span><h2>Consumption vs renewable supply</h2></div><div className="chart-legend"><span><i className="legend-dot legend-dot--consumed" />Consumed</span><span><i className="legend-dot legend-dot--renewable" />Renewable</span></div></div>
              <div className="chart-wrap">
                {overview.points.length ? (
                  <ResponsiveContainer width="100%" height="100%"><AreaChart data={overview.points} margin={{ top: 12, right: 8, left: -18, bottom: 0 }}><defs><linearGradient id="consumedFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#d87852" stopOpacity={0.32} /><stop offset="100%" stopColor="#d87852" stopOpacity={0.02} /></linearGradient><linearGradient id="renewableFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2caf80" stopOpacity={0.28} /><stop offset="100%" stopColor="#2caf80" stopOpacity={0.02} /></linearGradient></defs><CartesianGrid vertical={false} stroke="#dbe4df" strokeDasharray="3 3" /><XAxis dataKey="time" tickLine={false} axisLine={false} tick={{ fill: "#82918b", fontSize: 11 }} /><YAxis tickLine={false} axisLine={false} tick={{ fill: "#82918b", fontSize: 11 }} /><Tooltip contentStyle={{ border: "1px solid #dbe4df", borderRadius: 10, fontSize: 12 }} /><Area type="monotone" dataKey="consumed" stroke="#d87852" strokeWidth={2.5} fill="url(#consumedFill)" /><Area type="monotone" dataKey="renewable" stroke="#2caf80" strokeWidth={2.5} fill="url(#renewableFill)" /></AreaChart></ResponsiveContainer>
                ) : (
                  <div className="chart-empty">{dataStatus === "offline" ? "Live readings are unavailable while the API is disconnected." : "No meter readings in the last 24 hours."}</div>
                )}
              </div>
              <div className="chart-footer"><span><span className="foot-dot foot-dot--good" />15-minute interval aggregation</span><span>Source: tenant meter readings</span></div>
            </article>

            <article className="panel compliance-panel" id="compliance">
              <div className="panel__header"><div><span className="panel__kicker">Ingestion checks</span><h2>Reading quality evidence</h2></div><ShieldCheck size={19} className="panel__header-icon" /></div>
              <div className="quality-summary">
                <strong>{formatNumber(overview.reading_count)}</strong>
                <span>readings in the last 24 hours</span>
              </div>
              <div className="check-list">
                <div className="check-row"><span className="check-row__icon check-row__icon--done"><CheckCircle2 size={15} /></span><div><strong>Source-labeled measured</strong><span>Label supplied by the meter integration</span></div><span className="check-state">{formatNumber(overview.measured_reading_count)}</span></div>
                <div className="check-row"><span className="check-row__icon check-row__icon--warn"><span>~</span></span><div><strong>Source-labeled estimated</strong><span>Not included as measured evidence</span></div><span className="check-state check-state--warn">{formatNumber(overview.estimated_reading_count)}</span></div>
                <div className="check-row"><span className="check-row__icon check-row__icon--done"><CheckCircle2 size={15} /></span><div><strong>Other quality labels</strong><span>Review labels from the source system</span></div><span className="check-state">{formatNumber(overview.other_quality_reading_count)}</span></div>
              </div>
              <p className="quality-note">Ingestion validates tenant access, active meter, timezone-aware timestamps, non-negative values, and duplicate intervals. Meter provenance is not independently certified.</p>
            </article>
          </section>

          <section className="bottom-grid" id="meters">
            <article className="panel meter-panel"><div className="panel__header"><div><span className="panel__kicker">Connected assets</span><h2>Meter network</h2></div><Radio size={19} className="panel__header-icon" /></div><div className="meter-summary"><div><strong>{formatNumber(overview.active_meter_count)}</strong><span>Active meters</span></div><div><strong>{formatNumber(overview.reading_count)}</strong><span>Intervals · 24h</span></div><div><strong>{overview.latest_ingested_at ? new Intl.DateTimeFormat("en-US", { timeStyle: "short" }).format(new Date(overview.latest_ingested_at)) : "—"}</strong><span>Last ingestion</span></div></div><p className="quality-note">Live updates are polled every 30 seconds. Meter integrations should post timestamped readings to the authenticated ingestion API.</p></article>
            <article className="panel report-panel" id="reports">
              <div className="panel__header"><div><span className="panel__kicker">Carbon reporting</span><h2>Last 24-hour report</h2></div><BarChart3 size={19} className="panel__header-icon" /></div>
              <p className="report-description">Generate a tenant-scoped report from persisted meter readings and the configured grid emission factor.</p>
              <button className="primary-button" onClick={() => void generateReport()} disabled={isGeneratingReport}>{isGeneratingReport ? "Queueing report…" : "Generate report"}</button>
              {reportError && <p className="auth-error" role="alert">{reportError}</p>}
              {report && <div className="report-result" aria-live="polite">
                <strong>Report {report.status.toLowerCase()}</strong>
                {report.status === "FAILURE" && <span>{report.error ?? "Report generation failed."}</span>}
                {reportSummary && <span>{formatNumber(reportSummary.consumed, 2)} kWh consumed · {formatNumber(reportSummary.generated, 2)} kWh generated · {formatNumber(reportSummary.emissions, 2)} kgCO₂e</span>}
              </div>}
            </article>
          </section>
        </div>
      </main>
    </div>
  );
}

export default App;

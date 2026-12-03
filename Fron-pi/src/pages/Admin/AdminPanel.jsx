import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import "./AdminPanel.css";

const roleLabels = {
  STARTUP: "Startup",
  INVESTOR: "Investidor",
  MENTOR: "Mentor",
  BOTH: "Investidor e mentor",
};
const accountStatuses = [
  ["PENDING", "Pendentes"],
  ["APPROVED", "Aprovadas"],
  ["REJECTED", "Reprovadas"],
  ["BANNED", "Suspensas"],
  ["ALL", "Todas"],
];
const roleOptions = [
  ["ALL", "Todas as funções"],
  ["STARTUP", "Startup"],
  ["INVESTOR", "Investidor"],
  ["MENTOR", "Mentor"],
  ["BOTH", "Investidor e mentor"],
  ["PROFESSIONAL", "Investidores e mentores"],
];
const stages = ["Ideação", "MVP", "Tração", "Escala"];
const fundingRanges = [
  "Até R$500k",
  "R$500k - 2M",
  "R$2M - 10M",
  "Acima de R$10M",
];
const ticketRanges = [
  "Até R$50k",
  "R$50k - 200k",
  "R$200k - 1M",
  "Acima de R$1M",
];
const investorTypes = ["Anjo", "VC", "Family Office", "Corporate"];
const canvasKeys = [
  "clientes",
  "valor",
  "canais",
  "relacionamento",
  "receitas",
  "recursos",
  "atividades",
  "parcerias",
  "custos",
];
const canvasLabels = [
  "Segmentos de clientes",
  "Proposta de valor",
  "Canais",
  "Relacionamento",
  "Fontes de receita",
  "Recursos principais",
  "Atividades principais",
  "Parcerias",
  "Estrutura de custos",
];

const splitValues = (value) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
const numberOrNull = (value) => (value === "" ? null : Number(value));
const formatDate = (value) =>
  new Date(value).toLocaleString("pt-BR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const displayStatus = (account) => {
  if (!account.active) return "Suspensa";
  const profileStatus =
    account.startup?.status || account.investor?.status || null;
  if (account.approvalStatus === "PENDING" || profileStatus === "PENDING")
    return "Aguardando análise";
  if (account.approvalStatus === "REJECTED" || profileStatus === "REJECTED")
    return "Reprovada";
  return "Aprovada";
};

function EditAccountDialog({ account, onClose, onSave, busy, error }) {
  const profile = account.startup || account.investor;
  const startup = Boolean(account.startup);

  function submit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const profileData = {
      name: form.get("profileName"),
      city: form.get("city"),
    };
    const state = form.get("state").toUpperCase();
    profileData.state = state;
    if (startup) {
      profileData.description = form.get("description");
      profileData.sectors = splitValues(form.get("sectors"));
      profileData.needs = splitValues(form.get("needs"));
      profileData.website = form.get("website");
      profileData.pitchUrl = form.get("pitchUrl");
      profileData.materialsPublic = form.get("materialsPublic") === "on";
      profileData.stage = form.get("stage");
      profileData.fundingRange = form.get("fundingRange");
      profileData.ask = numberOrNull(form.get("ask"));
      profileData.growth = form.get("growth") || null;
      profileData.valuation = numberOrNull(form.get("valuation"));
      profileData.canvas = Object.fromEntries(
        canvasKeys.map((key) => [key, form.get(`canvas-${key}`)]),
      );
    } else {
      profileData.bio = form.get("bio");
      profileData.company = form.get("company") || null;
      profileData.type = form.get("type") || null;
      profileData.interests = splitValues(form.get("interests"));
      profileData.stages = splitValues(form.get("stages"));
      profileData.ticketRange = form.get("ticketRange") || null;
      profileData.specialties = splitValues(form.get("specialties"));
      profileData.availability = numberOrNull(form.get("availability"));
    }
    onSave({
      name: form.get("name"),
      email: form.get("email"),
      phone: form.get("phone"),
      profile: profileData,
      reason: form.get("reason"),
    });
  }

  return (
    <div
      className="admin-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <section
        className="admin-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-edit-title"
      >
        <header className="admin-modal__header">
          <div>
            <p className="admin-eyebrow">GESTÃO DE CONTAS</p>
            <h2 id="admin-edit-title">Editar dados</h2>
          </div>
          <button
            type="button"
            className="admin-icon-button"
            onClick={onClose}
            disabled={busy}
            aria-label="Fechar edição"
          >
            ×
          </button>
        </header>
        <form className="admin-form" onSubmit={submit}>
          {error && (
            <p className="admin-message admin-message--error" role="alert">
              {error}
            </p>
          )}
          <h3>Dados da conta</h3>
          <div className="admin-form__grid">
            <label>
              Nome do responsável
              <input name="name" defaultValue={account.name} required />
            </label>
            <label>
              E-mail
              <input
                type="email"
                name="email"
                defaultValue={account.email}
                required
              />
            </label>
            <label>
              Telefone
              <input name="phone" defaultValue={account.phone} required />
            </label>
          </div>

          <h3>Perfil {startup ? "da startup" : "profissional"}</h3>
          <div className="admin-form__grid">
            <label>
              Nome do perfil
              <input name="profileName" defaultValue={profile.name} required />
            </label>
            <label>
              Cidade
              <input name="city" defaultValue={profile.city || ""} />
            </label>
            <label>
              Estado (UF)
              <input
                name="state"
                defaultValue={profile.state || ""}
                maxLength={2}
              />
            </label>
            {startup ? (
              <>
                <label className="admin-form__wide">
                  Apresentação
                  <textarea
                    name="description"
                    defaultValue={profile.description}
                    minLength={50}
                    maxLength={2000}
                    required
                  />
                </label>
                <label>
                  Setores (separados por vírgula)
                  <input
                    name="sectors"
                    defaultValue={profile.sectors.join(", ")}
                    required
                  />
                </label>
                <label>
                  Necessidades (separadas por vírgula)
                  <input
                    name="needs"
                    defaultValue={profile.needs.join(", ")}
                    required
                  />
                </label>
                <label>
                  Estágio
                  <select name="stage" defaultValue={profile.stage} required>
                    {stages.map((stage) => (
                      <option key={stage}>{stage}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Captação
                  <select
                    name="fundingRange"
                    defaultValue={profile.fundingRange}
                    required
                  >
                    {fundingRanges.map((range) => (
                      <option key={range}>{range}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Site
                  <input name="website" defaultValue={profile.website || ""} />
                </label>
                <label>
                  Pitch deck
                  <input
                    name="pitchUrl"
                    defaultValue={profile.pitchUrl || ""}
                  />
                </label>
                <label>
                  Valor buscado
                  <input
                    name="ask"
                    type="number"
                    min="0"
                    step="0.01"
                    defaultValue={profile.ask ?? ""}
                  />
                </label>
                <label>
                  Crescimento
                  <input name="growth" defaultValue={profile.growth || ""} />
                </label>
                <label>
                  Valuation
                  <input
                    name="valuation"
                    type="number"
                    min="0"
                    step="0.01"
                    defaultValue={profile.valuation ?? ""}
                  />
                </label>
                <label className="admin-checkbox">
                  <input
                    type="checkbox"
                    name="materialsPublic"
                    defaultChecked={profile.materialsPublic}
                  />
                  Materiais disponíveis publicamente
                </label>
                <fieldset className="admin-form__wide admin-canvas">
                  <legend>Canvas</legend>
                  {canvasKeys.map((key, index) => (
                    <label key={key}>
                      {canvasLabels[index]}
                      <textarea
                        name={`canvas-${key}`}
                        defaultValue={profile.canvas?.[key] || ""}
                        maxLength={3000}
                      />
                    </label>
                  ))}
                </fieldset>
              </>
            ) : (
              <>
                <label className="admin-form__wide">
                  Apresentação profissional
                  <textarea
                    name="bio"
                    defaultValue={profile.bio}
                    minLength={50}
                    maxLength={2000}
                    required
                  />
                </label>
                <label>
                  Fundo / empresa
                  <input name="company" defaultValue={profile.company || ""} />
                </label>
                <label>
                  Tipo
                  <select name="type" defaultValue={profile.type || ""}>
                    <option value="">Não informado</option>
                    {investorTypes.map((type) => (
                      <option key={type}>{type}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Setores de interesse (separados por vírgula)
                  <input
                    name="interests"
                    defaultValue={profile.interests.join(", ")}
                    required
                  />
                </label>
                <label>
                  Estágios (separados por vírgula)
                  <input
                    name="stages"
                    defaultValue={profile.stages.join(", ")}
                    required
                  />
                </label>
                <label>
                  Ticket médio
                  <select
                    name="ticketRange"
                    defaultValue={profile.ticketRange || ""}
                  >
                    <option value="">Não informado</option>
                    {ticketRanges.map((range) => (
                      <option key={range}>{range}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Especialidades (separadas por vírgula)
                  <input
                    name="specialties"
                    defaultValue={profile.specialties.join(", ")}
                  />
                </label>
                <label>
                  Disponibilidade (horas/mês)
                  <input
                    name="availability"
                    type="number"
                    min="1"
                    max="160"
                    defaultValue={profile.availability ?? ""}
                  />
                </label>
              </>
            )}
          </div>

          <label>
            Justificativa da edição
            <textarea name="reason" minLength={10} maxLength={1000} required />
          </label>
          <div className="admin-modal__actions">
            <button
              type="button"
              className="admin-button admin-button--quiet"
              onClick={onClose}
              disabled={busy}
            >
              Cancelar
            </button>
            <button type="submit" className="admin-button" disabled={busy}>
              {busy ? "Salvando..." : "Salvar alterações"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default function AdminPanel({ me, onLogout }) {
  const [tab, setTab] = useState("accounts");
  const [status, setStatus] = useState("PENDING");
  const [role, setRole] = useState("ALL");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [accounts, setAccounts] = useState([]);
  const [deletions, setDeletions] = useState([]);
  const [audit, setAudit] = useState([]);
  const [total, setTotal] = useState(0);
  const [metrics, setMetrics] = useState(null);
  const [editing, setEditing] = useState(null);
  const accountsSectionRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const metricData = await api("/admin/metrics");
      setMetrics(metricData);
      const params = new URLSearchParams({ page: String(page), limit: "20" });
      if (tab === "accounts") {
        params.set("status", status);
        params.set("role", role);
        if (search) params.set("q", search);
        const result = await api(`/admin/accounts?${params}`);
        setAccounts(result.items);
        setTotal(result.total);
      } else if (tab === "deletions") {
        const result = await api(`/admin/deletions?${params}`);
        setDeletions(result.items);
        setTotal(result.total);
      } else {
        const result = await api(`/admin/audit?${params}`);
        setAudit(result.items);
        setTotal(result.total);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [page, role, search, status, tab]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    loadData();
  }, [loadData]);

  async function runAction(action, successMessage) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(successMessage);
      if (editing) setEditing(null);
      await loadData();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function reviewAccount(e, account, nextStatus) {
    e.preventDefault();
    const reason = new FormData(e.currentTarget).get("reason");
    await runAction(
      () =>
        api(`/admin/accounts/${account.id}/approval`, {
          method: "PATCH",
          body: { status: nextStatus, reason },
        }),
      nextStatus === "APPROVED"
        ? "Conta e perfil aprovados."
        : "Cadastro reprovado.",
    );
  }

  async function setAccess(e, account, active) {
    e.preventDefault();
    const reason = new FormData(e.currentTarget).get("reason");
    await runAction(
      () =>
        api(`/admin/accounts/${account.id}/access`, {
          method: "PATCH",
          body: { active, reason },
        }),
      active ? "Acesso restaurado." : "Conta suspensa.",
    );
  }

  async function promoteAccount(e, account) {
    e.preventDefault();
    const reason = new FormData(e.currentTarget).get("reason");
    if (
      !window.confirm(
        `Promover ${account.name} a administrador? A função atual será substituída, o perfil público será arquivado e a pessoa precisará entrar novamente.`,
      )
    )
      return;
    await runAction(
      () =>
        api(`/admin/accounts/${account.id}/admin`, {
          method: "PATCH",
          body: { reason },
        }),
      `${account.name} agora é administrador. A pessoa precisa entrar novamente.`,
    );
  }

  async function archiveProfile(e, account) {
    e.preventDefault();
    const reason = new FormData(e.currentTarget).get("reason");
    if (
      !window.confirm(
        `Arquivar o perfil de ${account.name}? Ele ficará oculto e sem acesso, mas os dados serão preservados e poderão ser restaurados.`,
      )
    )
      return;
    await runAction(
      () =>
        api(`/admin/accounts/${account.id}/archive`, {
          method: "PATCH",
          body: { reason },
        }),
      "Perfil arquivado. Os dados foram preservados e o acesso pode ser restaurado.",
    );
  }

  async function saveAccount(values) {
    const account = editing;
    await runAction(
      () =>
        api(`/admin/accounts/${account.id}`, {
          method: "PATCH",
          body: values,
        }),
      "Dados atualizados e ação registrada na auditoria.",
    );
  }

  async function decideDeletion(e, request, decision) {
    e.preventDefault();
    if (
      decision === "APPROVE" &&
      !window.confirm(
        `Excluir definitivamente a conta de ${request.user.email}? Esta ação não pode ser desfeita.`,
      )
    )
      return;
    const reason = new FormData(e.currentTarget).get("reason");
    await runAction(
      () =>
        api(`/admin/deletions/${request.id}`, {
          method: "PATCH",
          body: { decision, reason },
        }),
      decision === "APPROVE"
        ? "Conta excluída definitivamente."
        : "Solicitação recusada.",
    );
  }

  function applySearch(e) {
    e.preventDefault();
    setPage(1);
    setSearch(query.trim());
  }

  function openApprovedAccounts(nextRole) {
    setTab("accounts");
    setStatus("APPROVED");
    setRole(nextRole);
    setSearch("");
    setQuery("");
    setPage(1);
    requestAnimationFrame(() =>
      accountsSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      }),
    );
  }

  const maxPage = Math.max(1, Math.ceil(total / 20));

  return (
    <main className="admin-panel">
      <header className="admin-header">
        <div>
          <p className="admin-eyebrow">NEXHUB · CONTROLE DE ACESSO</p>
          <h1>Painel administrativo</h1>
          <p>
            Olá, {me?.name || "administrador"}. Gerencie cadastros, contas e
            solicitações com registro de auditoria.
          </p>
        </div>
        <div className="admin-header__actions">
          <span className="admin-role-badge">Administrador</span>
          <button
            type="button"
            className="admin-button admin-button--quiet"
            onClick={onLogout}
          >
            Sair da conta
          </button>
        </div>
      </header>

      {metrics && (
        <section className="admin-metrics" aria-label="Resumo da plataforma">
          <button
            type="button"
            className="admin-metric-card"
            onClick={() => openApprovedAccounts("STARTUP")}
            aria-label={`Ver ${metrics.startups} startups ativas`}
          >
            <span>Startups ativas</span>
            <strong>{metrics.startups}</strong>
            <small>Ver perfis →</small>
          </button>
          <button
            type="button"
            className="admin-metric-card"
            onClick={() => openApprovedAccounts("PROFESSIONAL")}
            aria-label={`Ver ${metrics.investors} perfis de investidores e mentores`}
          >
            <span>Investidores e mentores</span>
            <strong>{metrics.investors}</strong>
            <small>Ver perfis →</small>
          </button>
          <article>
            <span>Conexões realizadas</span>
            <strong>{metrics.matches}</strong>
          </article>
          <article>
            <span>Conversas iniciadas</span>
            <strong>{metrics.conversations}</strong>
          </article>
        </section>
      )}

      <nav className="admin-tabs" aria-label="Seções administrativas">
        {[
          ["accounts", "Contas e cadastros"],
          ["deletions", "Pedidos de exclusão"],
          ["audit", "Auditoria"],
        ].map(([value, label]) => (
          <button
            type="button"
            key={value}
            aria-current={tab === value ? "page" : undefined}
            className={tab === value ? "is-active" : ""}
            onClick={() => {
              setTab(value);
              setPage(1);
            }}
          >
            {label}
          </button>
        ))}
      </nav>

      {error && (
        <p className="admin-message admin-message--error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="admin-message admin-message--success" role="status">
          {notice}
        </p>
      )}

      <section className="admin-content" ref={accountsSectionRef}>
        {tab === "accounts" && (
          <>
            <div className="admin-section-heading">
              <div>
                <h2>Contas</h2>
                <p>Revise cadastros e gerencie acesso aos perfis.</p>
              </div>
              <span className="admin-count">{total} resultado(s)</span>
            </div>
            <div className="admin-filters">
              <div
                className="admin-status-filter"
                aria-label="Filtrar por estado"
              >
                {accountStatuses.map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    className={status === value ? "is-active" : ""}
                    onClick={() => {
                      setStatus(value);
                      setPage(1);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <select
                aria-label="Filtrar por tipo de conta"
                value={role}
                onChange={(e) => {
                  setRole(e.target.value);
                  setPage(1);
                }}
              >
                {roleOptions.map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
              <form className="admin-search" onSubmit={applySearch}>
                <input
                  aria-label="Buscar por nome ou e-mail"
                  placeholder="Buscar nome ou e-mail"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <button type="submit">Buscar</button>
              </form>
            </div>

            {loading ? (
              <div className="admin-empty">Carregando contas...</div>
            ) : accounts.length ? (
              <div className="admin-account-list">
                {accounts.map((account) => {
                  const profile = account.startup || account.investor;
                  const reviewable =
                    account.approvalStatus !== "APPROVED" ||
                    profile?.status !== "APPROVED";
                  return (
                    <article className="admin-account-card" key={account.id}>
                      <div className="admin-account-card__top">
                        <div>
                          <span
                            className={`admin-status-pill ${
                              displayStatus(account) === "Aprovada"
                                ? "is-approved"
                                : displayStatus(account) ===
                                    "Aguardando análise"
                                  ? "is-pending"
                                  : "is-danger"
                            }`}
                          >
                            {displayStatus(account)}
                          </span>
                          <h3>{profile?.name || account.name}</h3>
                          <p>
                            {account.name} · {roleLabels[account.role]}
                          </p>
                        </div>
                        <time dateTime={account.createdAt}>
                          Criada em {formatDate(account.createdAt)}
                        </time>
                      </div>
                      <div className="admin-account-card__details">
                        <span>{account.email}</span>
                        <span>{account.phone}</span>
                        <span>
                          Perfil: {profile?.status || "Não localizado"}
                        </span>
                        {account.deletionRequest?.status === "REQUESTED" && (
                          <span className="admin-inline-warning">
                            Exclusão solicitada
                          </span>
                        )}
                      </div>
                      <details className="admin-profile-preview">
                        <summary>Ver apresentação do perfil</summary>
                        {account.startup ? (
                          <>
                            <p>
                              {account.startup.description ||
                                "Sem apresentação cadastrada."}
                            </p>
                            <dl className="admin-profile-preview__grid">
                              <div>
                                <dt>Localização</dt>
                                <dd>
                                  {[account.startup.city, account.startup.state]
                                    .filter(Boolean)
                                    .join(" / ") || "Não informada"}
                                </dd>
                              </div>
                              <div>
                                <dt>Setores</dt>
                                <dd>
                                  {account.startup.sectors?.join(", ") ||
                                    "Não informados"}
                                </dd>
                              </div>
                              <div>
                                <dt>Estágio</dt>
                                <dd>{account.startup.stage || "Não informado"}</dd>
                              </div>
                              <div>
                                <dt>Captação</dt>
                                <dd>
                                  {account.startup.fundingRange || "Não informada"}
                                </dd>
                              </div>
                              <div>
                                <dt>Necessidades</dt>
                                <dd>
                                  {account.startup.needs?.join(", ") ||
                                    "Não informadas"}
                                </dd>
                              </div>
                              <div>
                                <dt>Materiais públicos</dt>
                                <dd>
                                  {account.startup.materialsPublic ? "Sim" : "Não"}
                                </dd>
                              </div>
                              {account.startup.website && (
                                <div>
                                  <dt>Site</dt>
                                  <dd>{account.startup.website}</dd>
                                </div>
                              )}
                            </dl>
                          </>
                        ) : account.investor ? (
                          <>
                            <p>
                              {account.investor.bio ||
                                "Sem apresentação cadastrada."}
                            </p>
                            <dl className="admin-profile-preview__grid">
                              <div>
                                <dt>Localização</dt>
                                <dd>
                                  {[account.investor.city, account.investor.state]
                                    .filter(Boolean)
                                    .join(" / ") || "Não informada"}
                                </dd>
                              </div>
                              <div>
                                <dt>Empresa</dt>
                                <dd>{account.investor.company || "Não informada"}</dd>
                              </div>
                              <div>
                                <dt>Atuação</dt>
                                <dd>{account.investor.type || "Não informada"}</dd>
                              </div>
                              <div>
                                <dt>Interesses</dt>
                                <dd>
                                  {account.investor.interests?.join(", ") ||
                                    "Não informados"}
                                </dd>
                              </div>
                              <div>
                                <dt>Estágios</dt>
                                <dd>
                                  {account.investor.stages?.join(", ") ||
                                    "Não informados"}
                                </dd>
                              </div>
                              <div>
                                <dt>Ticket</dt>
                                <dd>
                                  {account.investor.ticketRange || "Não informado"}
                                </dd>
                              </div>
                              <div>
                                <dt>Especialidades</dt>
                                <dd>
                                  {account.investor.specialties?.join(", ") ||
                                    "Não informadas"}
                                </dd>
                              </div>
                              <div>
                                <dt>Disponibilidade</dt>
                                <dd>
                                  {account.investor.availability
                                    ? `${account.investor.availability} h/mês`
                                    : "Não informada"}
                                </dd>
                              </div>
                            </dl>
                          </>
                        ) : (
                          <p>Esta conta ainda não possui um perfil associado.</p>
                        )}
                      </details>
                      <div className="admin-account-actions">
                        <button
                          type="button"
                          className="admin-button admin-button--quiet"
                          onClick={() => setEditing(account)}
                        >
                          Editar dados
                        </button>
                        {reviewable && (
                          <form
                            className="admin-decision-form"
                            onSubmit={(e) =>
                              reviewAccount(
                                e,
                                account,
                                e.nativeEvent.submitter.value,
                              )
                            }
                          >
                            <label>
                              Justificativa da análise
                              <textarea
                                name="reason"
                                minLength={10}
                                maxLength={1000}
                                required
                              />
                            </label>
                            <div>
                              <button
                                className="admin-button"
                                name="decision"
                                value="APPROVED"
                                disabled={busy}
                              >
                                Aprovar conta e perfil
                              </button>
                              <button
                                className="admin-button admin-button--danger"
                                name="decision"
                                value="REJECTED"
                                disabled={busy}
                              >
                                Reprovar
                              </button>
                            </div>
                          </form>
                        )}
                        {(!reviewable || !account.active) && (
                          <form
                            className="admin-access-form"
                            onSubmit={(e) =>
                              setAccess(e, account, !account.active)
                            }
                          >
                            <label>
                              Justificativa{" "}
                              {account.active
                                ? "da suspensão"
                                : "da restauração"}
                              <textarea
                                name="reason"
                                minLength={10}
                                maxLength={1000}
                                required
                              />
                            </label>
                            <button
                              className={
                                account.active
                                  ? "admin-button admin-button--danger"
                                  : "admin-button"
                              }
                              disabled={busy}
                            >
                              {account.active
                                ? "Suspender conta"
                                : "Restaurar acesso"}
                            </button>
                          </form>
                        )}
                        {account.active &&
                          account.id !== me?.id &&
                          account.role !== "ADMIN" && (
                          <details className="admin-advanced-actions">
                            <summary>Ações administrativas</summary>
                            <p>
                              Registre uma justificativa para cada alteração. A
                              promoção troca a função atual por Administrador.
                            </p>
                            <div className="admin-advanced-actions__grid">
                              <form
                                className="admin-access-form"
                                onSubmit={(e) => promoteAccount(e, account)}
                              >
                                <label>
                                  Motivo da promoção
                                  <textarea
                                    name="reason"
                                    minLength={10}
                                    maxLength={1000}
                                    required
                                    placeholder="Descreva por que esta conta deve administrar a plataforma."
                                  />
                                </label>
                                <button className="admin-button" disabled={busy}>
                                  {busy ? "Salvando..." : "Promover a administrador"}
                                </button>
                              </form>
                              <form
                                className="admin-access-form"
                                onSubmit={(e) => archiveProfile(e, account)}
                              >
                                <label>
                                  Motivo do arquivamento
                                  <textarea
                                    name="reason"
                                    minLength={10}
                                    maxLength={1000}
                                    required
                                    placeholder="Explique por que o perfil deve ser arquivado."
                                  />
                                </label>
                                <button
                                  className="admin-button admin-button--danger"
                                  disabled={busy}
                                >
                                  {busy ? "Salvando..." : "Arquivar conta e perfil"}
                                </button>
                              </form>
                            </div>
                            <small>
                              O arquivamento oculta o perfil e bloqueia o acesso.
                              Os dados são mantidos e o acesso pode ser restaurado
                              pela lista de contas suspensas.
                            </small>
                          </details>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="admin-empty">
                <h3>Nenhuma conta encontrada</h3>
                <p>Altere os filtros ou a busca para ver outros cadastros.</p>
              </div>
            )}
          </>
        )}

        {tab === "deletions" && (
          <>
            <div className="admin-section-heading">
              <div>
                <h2>Pedidos de exclusão</h2>
                <p>
                  A aprovação remove permanentemente a conta e seus dados
                  associados.
                </p>
              </div>
              <span className="admin-count">{total} pendente(s)</span>
            </div>
            {loading ? (
              <div className="admin-empty">Carregando solicitações...</div>
            ) : deletions.length ? (
              <div className="admin-account-list">
                {deletions.map((request) => (
                  <article className="admin-account-card" key={request.id}>
                    <div className="admin-account-card__top">
                      <div>
                        <span className="admin-status-pill is-pending">
                          Aguardando decisão
                        </span>
                        <h3>{request.user.name}</h3>
                        <p>
                          {request.user.email} · {roleLabels[request.user.role]}
                        </p>
                      </div>
                      <time dateTime={request.requestedAt}>
                        Solicitada em {formatDate(request.requestedAt)}
                      </time>
                    </div>
                    <p className="admin-deletion-reason">
                      {request.reason || "O usuário não informou um motivo."}
                    </p>
                    <p className="admin-muted">
                      Prazo originalmente previsto:{" "}
                      {formatDate(request.scheduledFor)}
                    </p>
                    <form
                      className="admin-decision-form"
                      onSubmit={(e) => {
                        const decision = e.nativeEvent.submitter.value;
                        decideDeletion(e, request, decision);
                      }}
                    >
                      <label>
                        Justificativa da decisão
                        <textarea
                          name="reason"
                          minLength={10}
                          maxLength={1000}
                          required
                        />
                      </label>
                      <div>
                        <button
                          className="admin-button admin-button--danger"
                          name="decision"
                          value="APPROVE"
                          disabled={busy}
                        >
                          Excluir definitivamente
                        </button>
                        <button
                          className="admin-button admin-button--quiet"
                          name="decision"
                          value="REJECT"
                          disabled={busy}
                        >
                          Recusar pedido
                        </button>
                      </div>
                    </form>
                  </article>
                ))}
              </div>
            ) : (
              <div className="admin-empty">
                <h3>Sem pedidos pendentes</h3>
                <p>Novas solicitações de exclusão aparecerão aqui.</p>
              </div>
            )}
          </>
        )}

        {tab === "audit" && (
          <>
            <div className="admin-section-heading">
              <div>
                <h2>Log de auditoria</h2>
                <p>Histórico de aprovações, edições, suspensões e exclusões.</p>
              </div>
              <span className="admin-count">{total} registro(s)</span>
            </div>
            {loading ? (
              <div className="admin-empty">Carregando auditoria...</div>
            ) : audit.length ? (
              <div className="admin-audit-list">
                {audit.map((entry) => (
                  <article className="admin-audit-row" key={entry.id}>
                    <div>
                      <strong>{entry.action}</strong>
                      <p>{entry.reason}</p>
                    </div>
                    <div className="admin-audit-meta">
                      <span>Alvo: {entry.targetId}</span>
                      <span>
                        Responsável:{" "}
                        {entry.actor
                          ? `${entry.actor.name} (${entry.actor.email})`
                          : "Conta removida"}
                      </span>
                      <time dateTime={entry.createdAt}>
                        {formatDate(entry.createdAt)}
                      </time>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="admin-empty">
                <h3>Nenhuma ação registrada</h3>
                <p>As operações administrativas aparecerão neste histórico.</p>
              </div>
            )}
          </>
        )}

        {!loading && total > 0 && (
          <footer className="admin-pagination">
            <span>
              Página {page} de {maxPage}
            </span>
            <div>
              <button
                className="admin-button admin-button--quiet"
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                disabled={page === 1 || busy}
              >
                Anterior
              </button>
              <button
                className="admin-button admin-button--quiet"
                onClick={() => setPage((value) => Math.min(maxPage, value + 1))}
                disabled={page >= maxPage || busy}
              >
                Próxima
              </button>
            </div>
          </footer>
        )}
      </section>

      {editing && (
        <EditAccountDialog
          account={editing}
          onClose={() => setEditing(null)}
          onSave={saveAccount}
          busy={busy}
          error={error}
        />
      )}
    </main>
  );
}

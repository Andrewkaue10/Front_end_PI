import { roleLabel } from "../../lib/profile";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  BriefcaseBusiness,
  CalendarDays,
  CreditCard,
  Heart,
  Home,
  Mail,
  Newspaper,
  Settings,
  Sparkles,
  Users,
  WalletCards,
  LogOut,
} from "lucide-react";
import { api, clearSession, token } from "../../lib/api";
import ProBadge from "../ProBadge";
import "./AreaShell.css";

export default function AreaShell({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [me, setMe] = useState(null);
  const [error, setError] = useState("");
  const [routeLoading, setRouteLoading] = useState(true);

  useEffect(() => {
    setRouteLoading(true);
    const timer = window.setTimeout(() => setRouteLoading(false), 350);
    return () => window.clearTimeout(timer);
  }, [location.pathname]);

  useEffect(() => {
    if (!token()) {
      navigate("/login", { replace: true });
      return;
    }
    let alive = true;
    api("/auth/me")
      .then((current) => {
        if (!alive) return;
        if (!["STARTUP", "INVESTOR", "MENTOR", "BOTH"].includes(current.role)) {
          navigate("/painel", { replace: true });
          return;
        }
        setMe(current);
      })
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [navigate]);

  useEffect(() => {
    const update = (event) =>
      setMe((current) =>
        current ? { ...current, avatarData: event.detail } : current,
      );
    window.addEventListener("nexhub:avatar", update);
    return () => window.removeEventListener("nexhub:avatar", update);
  }, []);
  async function logout() {
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      clearSession();
      navigate("/login");
    }
  }

  const startup = me?.role === "STARTUP";
  const base = startup ? "/startup" : "/feed";
  const initials = (me?.startup?.name || me?.investor?.name || me?.name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  const active = (path) => location.pathname === path;

  return (
    <div
      className={`area-shell ${startup ? "startup-theme" : "investor-theme"}`}
    >
      {(routeLoading || (!me && !error)) && (
        <div className="area-route-loading" role="status" aria-label="Carregando página">
          <span />
        </div>
      )}
      <header className="area-shell__header">
        <Link
          className="area-shell__brand"
          to={base}
          aria-label="NexHub início"
        >
          <span>NEX</span>
          <em>hub</em>
          <i aria-hidden="true">✦</i>
        </Link>
        <nav className="area-shell__top" aria-label="Navegação principal">
          <Link to={base}>Início</Link>
          <Link to="/mensagens">Mensagens</Link>
          <Link to="/alia/assistente">A.L.I.A</Link>
          <Link to="/notificacoes">Notificações</Link>
          <Link to="/configuracoes">Configurações</Link>
        </nav>
      </header>
      <aside className="area-shell__sidebar">
        <nav aria-label="Navegação da área">
          <Link className={active(base) ? "active" : ""} to={base}>
            <Home size={16} />
            <span>Início</span>
          </Link>
          {startup ? (
            <>
              <Link
                className={active("/startup/perfil") ? "active" : ""}
                to="/startup/perfil"
              >
                <BriefcaseBusiness size={16} />
                <span>Perfil da startup</span>
              </Link>
              <Link
                className={active("/startup/publicacoes") ? "active" : ""}
                to="/startup/publicacoes"
              >
                <Newspaper size={16} />
                <span>Publicações</span>
              </Link>
              <Link
                className={active("/alia/assistente") ? "active" : ""}
                to="/alia/assistente"
              >
                <Sparkles size={16} />
                <span>A.L.I.A</span>
              </Link>
              <Link
                className={active("/notificacoes") ? "active" : ""}
                to="/notificacoes"
              >
                <Bell size={16} />
                <span>Notificações</span>
              </Link>
              <Link
                className={active("/startup/editais") ? "active" : ""}
                to="/startup/editais"
              >
                <CalendarDays size={16} />
                <span>Editais</span>
              </Link>
              <Link
                className={active("/startup/mentores") ? "active" : ""}
                to="/startup/mentores"
              >
                <Sparkles size={16} />
                <span>Mentores</span>
              </Link>
              <Link
                className={active("/startup/investidores") ? "active" : ""}
                to="/startup/investidores"
              >
                <Users size={16} />
                <span>Investidores</span>
              </Link>
              <Link
                className={active("/mensagens") ? "active" : ""}
                to="/mensagens"
              >
                <Mail size={16} />
                <span>Mensagens</span>
              </Link>
              <Link
                className={active("/configuracoes") ? "active" : ""}
                to="/configuracoes"
              >
                <Settings size={16} />
                <span>Configurações</span>
              </Link>
              <Link
                className={active("/planos") ? "active" : ""}
                to="/planos"
              >
                <CreditCard size={16} />
                <span>Planos</span>
              </Link>
            </>
          ) : (
            <>
              <Link
                className={active("/investidor/matches") ? "active" : ""}
                to="/investidor/matches"
              >
                <Users size={16} />
                <span>Matches</span>
              </Link>
              <Link
                className={active("/investidor/favoritos") ? "active" : ""}
                to="/investidor/favoritos"
              >
                <Heart size={16} />
                <span>Favoritos</span>
              </Link>
              <Link
                className={active("/investidor/portfolio") ? "active" : ""}
                to="/investidor/portfolio"
              >
                <WalletCards size={16} />
                <span>Portfólio</span>
              </Link>
              <Link
                className={active("/investidor/qualificacoes") ? "active" : ""}
                to="/investidor/qualificacoes"
              >
                <BriefcaseBusiness size={16} />
                <span>Minhas qualificações</span>
              </Link>
            </>
          )}
          {!startup && (
            <>
              <Link
                className={active("/alia/assistente") ? "active" : ""}
                to="/alia/assistente"
              >
                <Sparkles size={16} />
                <span>A.L.I.A</span>
              </Link>
              <Link
                className={active("/mensagens") ? "active" : ""}
                to="/mensagens"
              >
                <Mail size={16} />
                <span>Mensagens</span>
              </Link>
              <Link
                className={active("/notificacoes") ? "active" : ""}
                to="/notificacoes"
              >
                <Bell size={16} />
                <span>Notificações</span>
              </Link>
              <Link
                className={active("/configuracoes") ? "active" : ""}
                to="/configuracoes"
              >
                <Settings size={16} />
                <span>Configurações</span>
              </Link>
              <Link
                className={active("/planos") ? "active" : ""}
                to="/planos"
              >
                <CreditCard size={16} />
                <span>Planos</span>
              </Link>
            </>
          )}
        </nav>
        <div className="area-shell__account">
          <Link
            className="account-avatar"
            aria-label="Abrir meu perfil"
            to="/perfil"
          >
            {me?.avatarData ? (
              <img src={me.avatarData} alt="" />
            ) : (
              initials || "—"
            )}
          </Link>
          <div>
            <Link className="account-name" to="/perfil">
              <strong>
                {me?.startup?.name || me?.investor?.name || me?.name || "Carregando perfil"}
                <ProBadge isPro={me?.isPro} />
              </strong>
            </Link>
            <small>{me ? roleLabel(me.role) : "Carregando"}</small>
          </div>
          <button onClick={logout} aria-label="Sair">
            <LogOut size={15} />
          </button>
        </div>
      </aside>
      <main className="area-shell__page">
        {me ? (
          typeof children === "function" ? children(me) : children
        ) : (
          <div className="area-content-skeleton" aria-label="Carregando conteúdo" />
        )}
      </main>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Check, Crown, Sparkles } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import AreaShell from "../../components/AreaShell/AreaShell";
import { api } from "../../lib/api";
import "./Plans.css";

const checkoutBlockedStatuses = new Set([
  "active",
  "trialing",
  "past_due",
  "unpaid",
  "incomplete",
  "paused",
]);

const subscriptionStatusLabels = {
  active: "Ativa",
  trialing: "Em período de teste",
  past_due: "Pagamento pendente",
  unpaid: "Pagamento não realizado",
  incomplete: "Aguardando pagamento",
  incomplete_expired: "Checkout expirado",
  canceled: "Cancelada",
  paused: "Pausada",
};

const freeBenefits = [
  "Crie seu perfil na NexHub",
  "Explore startups e investidores da rede",
  "Acesse os recursos gratuitos da plataforma",
];

const proBenefits = [
  "Todos os benefícios do plano Grátis",
  "Acesso à A.L.I.A",
  "Mais visibilidade no mapa de investidores e startups",
  "Selo de verificação de confiabilidade no site",
];

async function loadSubscription(checkoutSuccess, checkoutSessionId) {
  let confirmationError = "";
  if (checkoutSuccess && checkoutSessionId) {
    try {
      await api("/billing/checkout/confirm", {
        method: "POST",
        body: { sessionId: checkoutSessionId },
      });
    } catch (e) {
      confirmationError = e.message;
    }
  }

  const data = await api("/billing/subscription");
  return {
    subscription: data.subscription || null,
    isPro: data.isPro === true,
    confirmationError,
  };
}

export default function Plans() {
  return <AreaShell>{(me) => <PlansContent key={me.id} />}</AreaShell>;
}

function PlansContent() {
  const [searchParams] = useSearchParams();
  const [subscription, setSubscription] = useState(null);
  const [isPro, setIsPro] = useState(false);
  const [loading, setLoading] = useState(true);
  const [checkoutStarting, setCheckoutStarting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const checkoutSessionId = searchParams.get("session_id");
  const checkoutSuccess = searchParams.get("checkout") === "success";
  const checkoutCanceled = searchParams.get("checkout") === "cancel";

  const status = subscription?.status?.toLowerCase() || "";
  const checkoutBlocked = checkoutBlockedStatuses.has(status);
  const subscriptionActive = ["active", "trialing"].includes(status);

  useEffect(() => {
    let alive = true;
    async function refreshSubscription() {
      try {
        const result = await loadSubscription(
          checkoutSuccess,
          checkoutSessionId,
        );
        if (!alive) return;
        setSubscription(result.subscription);
        setIsPro(result.isPro);
        const active = ["active", "trialing"].includes(
          result.subscription?.status?.toLowerCase(),
        );
        if (checkoutSuccess && active) {
          setNotice("Plano Pro confirmado. Sua assinatura está ativa.");
        } else if (checkoutSuccess) {
          setNotice(
            "Checkout concluído. A confirmação da assinatura ainda está pendente.",
          );
          if (result.confirmationError) setError(result.confirmationError);
        } else if (checkoutCanceled) {
          setNotice("Checkout cancelado. Nenhuma assinatura foi iniciada.");
        }
      } catch (e) {
        if (alive) setError(e.message);
      } finally {
        if (alive) setLoading(false);
      }
    }
    refreshSubscription();
    return () => {
      alive = false;
    };
  }, [checkoutCanceled, checkoutSessionId, checkoutSuccess]);

  async function startCheckout() {
    setCheckoutStarting(true);
    setError("");
    try {
      const checkout = await api("/billing/checkout", { method: "POST" });
      if (typeof checkout?.url !== "string") {
        throw new Error("O Stripe não retornou o endereço do Checkout.");
      }
      window.location.assign(checkout.url);
    } catch (e) {
      setError(e.message);
      setCheckoutStarting(false);
    }
  }

  async function retrySubscriptionLoad() {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const result = await loadSubscription(
        checkoutSuccess,
        checkoutSessionId,
      );
      setSubscription(result.subscription);
      setIsPro(result.isPro);
      const active = ["active", "trialing"].includes(
        result.subscription?.status?.toLowerCase(),
      );
      if (checkoutSuccess && active) {
        setNotice("Plano Pro confirmado. Sua assinatura está ativa.");
      } else if (checkoutSuccess) {
        setNotice(
          "Checkout concluído. A confirmação da assinatura ainda está pendente.",
        );
        if (result.confirmationError) setError(result.confirmationError);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="area-page plans-page">
      <header className="plans-page__header">
        <span className="plans-page__eyebrow">
          <Sparkles size={15} />
          Planos NexHub
        </span>
        <h1>Encontre o plano ideal para crescer</h1>
        <p className="area-page__lead">
          Comece gratuitamente ou amplie suas oportunidades com os recursos Pro.
        </p>
        {!loading && subscription && (
          <p className="plans-page__current" role="status">
            Assinatura:{" "}
            <strong>
              {isPro
                ? "Plano Pro ativo"
                : subscriptionStatusLabels[status] || subscription.status}
            </strong>
          </p>
        )}
      </header>

      {!loading && subscriptionActive && !isPro && !error && (
        <div className="area-alert plans-page__alert" role="status">
          Sua assinatura consta como ativa, mas não foi reconhecida como plano
          Pro. Atualize a página; se continuar, fale com o suporte.
        </div>
      )}

      {notice && (
        <div className="area-notice plans-page__alert" role="status">
          {notice}
        </div>
      )}

      {error && (
        <div className="area-alert plans-page__alert" role="alert">
          <span>{error}</span>
          <button
            className="area-button secondary"
            type="button"
            disabled={loading}
            onClick={retrySubscriptionLoad}
          >
            Tentar novamente
          </button>
        </div>
      )}

      <div className="plans-grid">
        <article className="plans-card">
          <div className="plans-card__heading">
            <span className="plans-card__icon plans-card__icon--free">
              <Sparkles size={20} />
            </span>
            <div>
              <h2>Grátis</h2>
              <p>Para começar a fazer parte da rede</p>
            </div>
          </div>
          <p className="plans-card__price">
            <strong>R$ 0</strong>
            <span> / sempre</span>
          </p>
          <ul className="plans-card__benefits">
            {freeBenefits.map((benefit) => (
              <li key={benefit}>
                <Check size={17} />
                <span>{benefit}</span>
              </li>
            ))}
          </ul>
          <div className="plans-card__footer">
            <span className="plans-card__current-label">Sem cobrança mensal</span>
          </div>
        </article>

        <article className="plans-card plans-card--pro">
          <span className="plans-card__badge">
            <Crown size={14} />
            Mais benefícios
          </span>
          <div className="plans-card__heading">
            <span className="plans-card__icon plans-card__icon--pro">
              <Crown size={20} />
            </span>
            <div>
              <h2>Pro</h2>
              <p>Mais visibilidade e confiança para avançar</p>
            </div>
          </div>
          <p className="plans-card__price">
            <strong>R$ 29,90</strong>
            <span> / mês</span>
          </p>
          <p className="plans-card__value">
            Recursos avançados por cerca de R$ 1 por dia.
          </p>
          <ul className="plans-card__benefits">
            {proBenefits.map((benefit) => (
              <li key={benefit}>
                <Check size={17} />
                <span>{benefit}</span>
              </li>
            ))}
          </ul>
          <div className="plans-card__footer">
            <button
              className="area-button plans-card__subscribe"
              type="button"
              disabled={
                loading || Boolean(error) || checkoutStarting || checkoutBlocked
              }
              onClick={startCheckout}
            >
              {checkoutStarting
                ? "Abrindo Checkout…"
                : isPro
                  ? "Plano Pro ativo"
                  : checkoutBlocked
                    ? "Assinatura em andamento"
                    : "Assinar plano Pro"}
            </button>
            <small>Pagamento processado com segurança pelo Stripe.</small>
          </div>
        </article>
      </div>
    </section>
  );
}

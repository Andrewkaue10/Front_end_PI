import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import ProBadge from "./ProBadge";
import {
  Copy,
  Heart,
  MessageCircle,
  Repeat2,
  RefreshCw,
  Share2,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import "./SocialFeed.css";
export default function SocialFeed({
  authorId,
  title = "Publicações da comunidade",
}) {
  const [searchParams] = useSearchParams();
  const postId = searchParams.get("post") || "";
  const [page, setPage] = useState(1),
    [data, setData] = useState({ items: [], total: 0 }),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const load = useCallback(async () => {
    if (postId) {
      const post = await api(`/posts/${encodeURIComponent(postId)}`);
      setData({
        items: !authorId || post.authorId === authorId ? [post] : [],
        total: !authorId || post.authorId === authorId ? 1 : 0,
      });
      return;
    }
    const result = await api(
      `/posts?view=feed&page=${page}&limit=10${authorId ? `&authorId=${encodeURIComponent(authorId)}` : ""}`,
    );
    setData({
      ...result,
      items: (result.items || []).filter(
        (p) => !authorId || p.authorId === authorId,
      ),
    });
  }, [authorId, page, postId]);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    (postId
      ? api(`/posts/${encodeURIComponent(postId)}`).then((post) => ({
          items: !authorId || post.authorId === authorId ? [post] : [],
          total: !authorId || post.authorId === authorId ? 1 : 0,
        }))
      : api(
          `/posts?view=feed&page=${page}&limit=10${authorId ? `&authorId=${encodeURIComponent(authorId)}` : ""}`,
        ))
      .then((result) => {
        if (alive)
          setData({
            ...result,
            items: (result.items || []).filter(
              (p) => !authorId || p.authorId === authorId,
            ),
          });
      })
      .catch((e) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [authorId, page, postId]);
  useEffect(() => {
    if (postId && !loading && data.items.length) {
      document
        .getElementById(`post-${postId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [postId, loading, data.items]);
  async function refresh() {
    setLoading(true);
    setError("");
    try {
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <section className="social-feed" aria-label={title}>
      <header className="social-feed-heading">
        <div>
          <h2>{title}</h2>
          <p>Novidades, conquistas e conversas com startups.</p>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={loading}
          aria-label="Atualizar publicações"
        >
          <RefreshCw size={16} />
        </button>
      </header>
      {error && (
        <p className="social-error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">Carregando publicações…</p>
      ) : data.items.length === 0 ? (
        <p className="social-empty">Nenhuma publicação disponível ainda.</p>
      ) : (
        data.items.map((post) => (
          <PostCard
            key={`${post.id}:${post.liked}:${post.likesCount}:${post.reposted}:${post.repostsCount}:${post.commentsCount}`}
            post={post}
          />
        ))
      )}
      {!postId && (
        <div className="social-pagination">
          <button
            disabled={loading || page === 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Anterior
          </button>
          <span>Página {page}</span>
          <button
            disabled={loading || page * 10 >= data.total}
            onClick={() => setPage((p) => p + 1)}
          >
            Próxima
          </button>
        </div>
      )}
    </section>
  );
}
function PostCard({ post }) {
  const [open, setOpen] = useState(false),
    [sharing, setSharing] = useState(false),
    [comments, setComments] = useState([]),
    [total, setTotal] = useState(0),
    [page, setPage] = useState(1),
    [text, setText] = useState(""),
    [pending, setPending] = useState({ like: false, repost: false, comment: false }),
    [error, setError] = useState(""),
    [reading, setReading] = useState(false),
    [interaction, setInteraction] = useState(() => ({
      liked: Boolean(post.liked),
      likesCount: post.likesCount || 0,
      reposted: Boolean(post.reposted),
      repostsCount: post.repostsCount || 0,
      commentsCount: post.commentsCount || 0,
    }));
  async function readComments(next = 1) {
    setReading(true);
    try {
      const d = await api(`/posts/${post.id}/comments?page=${next}&limit=10`);
      setComments(d.items);
      setTotal(d.total);
      setPage(next);
    } catch (e) {
      setError(e.message);
    } finally {
      setReading(false);
    }
  }
  async function toggle() {
    setOpen(!open);
    if (!open) {
      setError("");
      await readComments();
    }
  }
  async function react(type, active) {
    if (pending[type]) return;
    const nextActive = !active;
    const countKey = type === "like" ? "likesCount" : "repostsCount";
    const activeKey = type === "like" ? "liked" : "reposted";
    setInteraction((current) => ({
      ...current,
      [activeKey]: nextActive,
      [countKey]: current[countKey] + (nextActive ? 1 : -1),
    }));
    setPending((current) => ({ ...current, [type]: true }));
    setError("");
    try {
      await api(`/posts/${post.id}/${type}`, {
        method: nextActive ? "POST" : "DELETE",
      });
    } catch (e) {
      setInteraction((current) => ({
        ...current,
        [activeKey]: active,
        [countKey]: current[countKey] + (active ? 1 : -1),
      }));
      setError(e.message);
    } finally {
      setPending((current) => ({ ...current, [type]: false }));
    }
  }
  async function submit(e) {
    e.preventDefault();
    const commentText = text.trim();
    if (pending.comment || !commentText) return;
    const optimisticId = `pending-${Date.now()}`;
    const optimisticComment = {
      id: optimisticId,
      text: commentText,
      user: { name: "Você" },
      createdAt: new Date().toISOString(),
    };
    setComments((current) => [...current, optimisticComment]);
    setTotal((current) => current + 1);
    setInteraction((current) => ({
      ...current,
      commentsCount: current.commentsCount + 1,
    }));
    setText("");
    setPending((current) => ({ ...current, comment: true }));
    setError("");
    try {
      const comment = await api(`/posts/${post.id}/comments`, {
        method: "POST",
        body: { text: commentText },
      });
      setComments((current) =>
        current.map((item) => (item.id === optimisticId ? comment : item)),
      );
    } catch (e) {
      setComments((current) =>
        current.filter((item) => item.id !== optimisticId),
      );
      setTotal((current) => current - 1);
      setInteraction((current) => ({
        ...current,
        commentsCount: current.commentsCount - 1,
      }));
      setText(commentText);
      setError(e.message);
    } finally {
      setPending((current) => ({ ...current, comment: false }));
    }
  }
  return (
    <article className="social-post" id={`post-${post.id}`}>
      <header>
        <Link
          className="social-author"
          to={`/painel?kind=startups&id=${post.authorId}`}
        >
          <span className="social-avatar">
            {post.authorName?.slice(0, 2).toUpperCase()}
          </span>
          <strong>
            {post.authorName}
            <ProBadge isPro={post.authorIsPro} />
          </strong>
        </Link>
        <time dateTime={post.createdAt}>
          {new Date(post.createdAt).toLocaleString("pt-BR")}
        </time>
      </header>
      <p className="social-post-text">{post.text}</p>
      {post.metric && (
        <div className="social-metric">
          <strong>{post.metric.name}</strong>
          <span>
            {post.metric.value} {post.metric.unit}
          </span>
          <small>{post.metric.period}</small>
        </div>
      )}
      <div className="social-tags">
        {post.tags?.map((tag) => (
          <span key={tag}>#{tag}</span>
        ))}
      </div>
      <div className="social-actions">
        <button
          className="social-action-like"
          aria-pressed={interaction.liked}
          disabled={pending.like}
          onClick={() => react("like", interaction.liked)}
        >
          <Heart size={18} />
          {interaction.likesCount} curtidas
        </button>
        <button
          className={
            open ? "social-action-comment is-open" : "social-action-comment"
          }
          aria-expanded={open}
          onClick={toggle}
        >
          <MessageCircle size={18} />
          {interaction.commentsCount} comentários
        </button>
        <button
          className="social-action-repost"
          aria-pressed={interaction.reposted}
          disabled={pending.repost}
          onClick={() => react("repost", interaction.reposted)}
        >
          <Repeat2 size={18} />
          {interaction.repostsCount} reposts
        </button>
        <button
          className="social-action-share"
          type="button"
          aria-label="Compartilhar publicação"
          title="Compartilhar publicação"
          onClick={() => setSharing(true)}
        >
          <Share2 size={18} />
        </button>
      </div>
      {error && (
        <p role="alert" className="social-error">
          {error}
        </p>
      )}
      {open && (
        <div className="social-comments">
          {reading ? (
            <p role="status">Carregando comentários…</p>
          ) : (
            comments.map((c) => (
              <div key={c.id} className="social-comment">
                <strong>{c.user?.name || "Usuário"}</strong>
                <p>{c.text}</p>
                <small>{new Date(c.createdAt).toLocaleString("pt-BR")}</small>
              </div>
            ))
          )}
          {!reading && !comments.length && (
            <p>Seja a primeira pessoa a comentar.</p>
          )}
          {total > 10 && (
            <div className="social-pagination">
              <button
                disabled={reading || page === 1}
                onClick={() => readComments(page - 1)}
              >
                Comentários anteriores
              </button>
              <button
                disabled={reading || page * 10 >= total}
                onClick={() => readComments(page + 1)}
              >
                Mais comentários
              </button>
            </div>
          )}
          <form onSubmit={submit}>
            <label>
              Seu comentário
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={2000}
                required
                placeholder="Participe da conversa…"
              />
            </label>
            <button disabled={pending.comment || !text.trim()}>
              {pending.comment ? "Enviando…" : "Comentar"}
            </button>
          </form>
        </div>
      )}
      {sharing && (
        <SharePostDialog post={post} onClose={() => setSharing(false)} />
      )}
    </article>
  );
}

function SharePostDialog({ post, onClose }) {
  const [connections, setConnections] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [loadingConnections, setLoadingConnections] = useState(true);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const shareUrl = `${window.location.origin}/feed?post=${encodeURIComponent(post.id)}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(
    `Confira esta publicação no NexHub: ${shareUrl}`,
  )}`;

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  useEffect(() => {
    let alive = true;
    Promise.all([
      api("/connections?page=1&limit=100"),
      api("/auth/me"),
    ])
      .then(([connectionData, me]) => {
        if (!alive) return;
        const accepted = (connectionData.items || [])
          .filter((connection) => connection.status === "ACCEPTED")
          .map((connection) => ({
            id: connection.id,
            name:
              (me.role === "STARTUP"
                ? connection.investor?.name
                : connection.startup?.name) || "Perfil conectado",
          }));
        setConnections(accepted);
      })
      .catch((e) => alive && setError(e.message))
      .finally(() => alive && setLoadingConnections(false));
    return () => {
      alive = false;
    };
  }, []);

  async function copyLink() {
    setError("");
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setNotice("Link copiado.");
    } catch {
      setError(
        "Não foi possível copiar o link. Selecione e copie o endereço abaixo.",
      );
    }
  }

  function toggleConnection(id) {
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id],
    );
  }

  async function sendToConnections() {
    if (sending || !selectedIds.length) return;
    setSending(true);
    setError("");
    setNotice("");
    const selected = connections.filter((item) =>
      selectedIds.includes(item.id),
    );
    const results = await Promise.allSettled(
      selected.map((connection) =>
        api(`/connections/${connection.id}/messages`, {
          method: "POST",
          body: {
            text: `PUBLICATION:${post.id}`,
            clientId: crypto.randomUUID(),
          },
        }),
      ),
    );
    const failedIds = results.flatMap((result, index) =>
      result.status === "rejected" ? [selected[index].id] : [],
    );
    const sentCount = results.length - failedIds.length;
    setSelectedIds(failedIds);
    if (sentCount)
      setNotice(
        `Publicação enviada para ${sentCount} ${
          sentCount === 1 ? "conexão" : "conexões"
        }.`,
      );
    if (failedIds.length)
      setError(
        `Não foi possível enviar para: ${selected
          .filter((item) => failedIds.includes(item.id))
          .map((item) => item.name)
          .join(", ")}.`,
      );
    setSending(false);
  }

  return (
    <div
      className="social-share-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="social-share-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`share-title-${post.id}`}
      >
        <header className="social-share-dialog__header">
          <div>
            <h2 id={`share-title-${post.id}`}>Compartilhar publicação</h2>
            <p>Envie para uma conexão ou compartilhe o link.</p>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            onClick={onClose}
            autoFocus
          >
            <X size={18} />
          </button>
        </header>

        <div className="social-share-dialog__link">
          <input
            aria-label="Link da publicação"
            readOnly
            value={shareUrl}
            onFocus={(event) => event.target.select()}
          />
          <button type="button" onClick={copyLink}>
            <Copy size={16} />
            {copied ? "Copiado" : "Copiar link"}
          </button>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="social-share-dialog__whatsapp"
          >
            <MessageCircle size={16} />
            WhatsApp
          </a>
        </div>

        <div className="social-share-dialog__connections">
          <h3>Enviar para conexões</h3>
          {loadingConnections ? (
            <p role="status">Carregando conexões…</p>
          ) : connections === null ? null : connections.length ? (
            <ul>
              {connections.map((connection) => (
                <li key={connection.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(connection.id)}
                      onChange={() => toggleConnection(connection.id)}
                      disabled={sending}
                    />
                    <span>{connection.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p>Você ainda não tem conexões aceitas.</p>
          )}
        </div>

        {error && (
          <p className="social-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="social-share-dialog__notice" role="status">
            {notice}
          </p>
        )}
        <button
          className="social-share-dialog__send"
          type="button"
          disabled={sending || !selectedIds.length}
          onClick={sendToConnections}
        >
          {sending ? "Enviando…" : "Enviar publicação"}
        </button>
      </section>
    </div>
  );
}

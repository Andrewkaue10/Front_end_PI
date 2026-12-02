import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ProBadge from "./ProBadge";
import { Heart, MessageCircle, Repeat2, RefreshCw } from "lucide-react";
import { api } from "../lib/api";
import "./SocialFeed.css";
export default function SocialFeed({
  authorId,
  title = "Publicações da comunidade",
}) {
  const [page, setPage] = useState(1),
    [data, setData] = useState({ items: [], total: 0 }),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const load = useCallback(async () => {
    const result = await api(
      `/posts?view=feed&page=${page}&limit=10${authorId ? `&authorId=${encodeURIComponent(authorId)}` : ""}`,
    );
    setData({
      ...result,
      items: (result.items || []).filter(
        (p) => !authorId || p.authorId === authorId,
      ),
    });
  }, [authorId, page]);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    api(
      `/posts?view=feed&page=${page}&limit=10${authorId ? `&authorId=${encodeURIComponent(authorId)}` : ""}`,
    )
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
  }, [authorId, page]);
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
    </section>
  );
}
function PostCard({ post }) {
  const [open, setOpen] = useState(false),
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
    <article className="social-post">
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
    </article>
  );
}

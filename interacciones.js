/* YA - comentarios, likes y contador de vistas. Solo usa la clave publishable del proyecto. */
(() => {
  const SUPABASE_URL = "https://lbgvtlnzjodkfiolbnra.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_wDKtU3G5NlqNkNAHjKIfhQ_2WIdy5e0";

  const fileName = decodeURIComponent(location.pathname.split("/").pop() || "articulo").toLowerCase();
  const articleSlug = fileName.replace(/\.html?$/, "").trim().replace(/\s+/g, "-");
  const makeId = () => (crypto && crypto.randomUUID ? crypto.randomUUID() :
    "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      return (c === "x" ? r : (r & 3 | 8)).toString(16);
    }));

  let visitorId = localStorage.getItem("ya_visitor_id");
  if (!visitorId) {
    visitorId = makeId();
    localStorage.setItem("ya_visitor_id", visitorId);
  }
  let sessionId = sessionStorage.getItem("ya_session_id");
  if (!sessionId) {
    sessionId = makeId();
    sessionStorage.setItem("ya_session_id", sessionId);
  }

  const main = document.querySelector("main");
  if (!main) return;

  const section = document.createElement("section");
  section.className = "ya-interactions";
  section.innerHTML = `
    <div class="ya-stats">
      <span id="ya-views">Vistas: —</span>
      <button type="button" id="ya-like" class="ya-like">♡ Me gusta <span id="ya-like-count">—</span></button>
    </div>
    <div class="ya-comments">
      <h2>Comentarios</h2>
      <form id="ya-comment-form">
        <label for="ya-name">Nombre</label>
        <input id="ya-name" name="name" maxlength="40" minlength="2" required placeholder="Tu nombre">
        <label for="ya-comment">Comentario</label>
        <textarea id="ya-comment" name="comment" maxlength="1000" minlength="2" required rows="4" placeholder="Escribe tu opinión con respeto"></textarea>
        <button type="submit" id="ya-submit">Publicar comentario</button>
        <p class="ya-feedback" id="ya-feedback" role="status" aria-live="polite"></p>
      </form>
      <div id="ya-comment-list" class="ya-comment-list" aria-live="polite"></div>
    </div>`;
  main.appendChild(section);

  const feedback = section.querySelector("#ya-feedback");
  const likeButton = section.querySelector("#ya-like");
  let likeCount = section.querySelector("#ya-like-count");
  const viewCount = section.querySelector("#ya-views");
  const commentList = section.querySelector("#ya-comment-list");
  const form = section.querySelector("#ya-comment-form");
  const submitButton = section.querySelector("#ya-submit");
  const likedKey = "ya_liked_" + articleSlug;

  function message(text, error = false) {
    feedback.textContent = text;
    feedback.classList.toggle("is-error", error);
  }

  function loadClient() {
    if (window.supabase && window.supabase.createClient) {
      start(window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
    script.onload = () => start(window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY));
    script.onerror = () => message("No fue posible cargar el servicio de comentarios.", true);
    document.head.appendChild(script);
  }

  async function start(client) {
    try {
      const { data: views, error: viewError } = await client.rpc("register_article_view", {
        p_article_slug: articleSlug,
        p_session_id: sessionId
      });
      if (viewError) throw viewError;
      viewCount.textContent = "Vistas: " + views;

      await refreshLikes(client);
      await refreshComments(client);
    } catch (error) {
      console.error("YA interactions:", error);
      message("El sistema de interacción aún no está disponible. Intenta más tarde.", true);
    }

    likeButton.addEventListener("click", async () => {
      if (localStorage.getItem(likedKey)) return;
      likeButton.disabled = true;
      const { error } = await client.from("article_likes").insert({
        article_slug: articleSlug,
        visitor_id: visitorId
      });
      if (error && error.code !== "23505") {
        message("No se pudo registrar tu Me gusta. Intenta de nuevo.", true);
        likeButton.disabled = false;
        return;
      }
      localStorage.setItem(likedKey, "1");
      likeButton.classList.add("is-liked");
      likeButton.innerHTML = "♥ Te gusta <span id='ya-like-count'>" + (Number(likeCount.textContent) + (error ? 0 : 1)) + "</span>";
      likeCount = section.querySelector("#ya-like-count");
      message("Tu Me gusta quedó registrado.");
      await refreshLikes(client);
    });

    form.addEventListener("submit", async event => {
      event.preventDefault();
      const displayName = form.elements.name.value.trim();
      const body = form.elements.comment.value.trim();
      if (displayName.length < 2 || body.length < 2) {
        message("Escribe un nombre y un comentario válidos.", true);
        return;
      }
      const lastComment = Number(localStorage.getItem("ya_last_comment") || 0);
      if (Date.now() - lastComment < 30000) {
        message("Espera 30 segundos antes de publicar otro comentario.", true);
        return;
      }
      submitButton.disabled = true;
      const { error } = await client.from("article_comments").insert({
        article_slug: articleSlug,
        display_name: displayName,
        body,
        is_visible: true
      });
      submitButton.disabled = false;
      if (error) {
        console.error(error);
        message("No se pudo publicar el comentario. Intenta más tarde.", true);
        return;
      }
      localStorage.setItem("ya_last_comment", String(Date.now()));
      form.elements.comment.value = "";
      message("Comentario publicado.");
      await refreshComments(client);
    });
  }

  async function refreshLikes(client) {
    const { count, error } = await client.from("article_likes")
      .select("*", { count: "exact", head: true })
      .eq("article_slug", articleSlug);
    if (error) throw error;
    likeCount.textContent = count || 0;
    if (localStorage.getItem(likedKey)) {
      likeButton.classList.add("is-liked");
      likeButton.innerHTML = "♥ Te gusta <span id='ya-like-count'>" + (count || 0) + "</span>";
      likeCount = section.querySelector("#ya-like-count");
    }
  }

  async function refreshComments(client) {
    const { data, error } = await client.from("article_comments")
      .select("display_name, body, created_at")
      .eq("article_slug", articleSlug)
      .eq("is_visible", true)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    commentList.replaceChildren();
    if (!data || data.length === 0) {
      const empty = document.createElement("p");
      empty.className = "ya-empty";
      empty.textContent = "Todavía no hay comentarios. Sé el primero en participar.";
      commentList.appendChild(empty);
      return;
    }
    data.forEach(item => {
      const article = document.createElement("article");
      article.className = "ya-comment";
      const name = document.createElement("strong");
      name.textContent = item.display_name;
      const date = document.createElement("time");
      date.dateTime = item.created_at;
      date.textContent = new Date(item.created_at).toLocaleString("es-CO", {
        dateStyle: "medium", timeStyle: "short"
      });
      const body = document.createElement("p");
      body.textContent = item.body;
      article.append(name, date, body);
      commentList.appendChild(article);
    });
  }

  loadClient();
})();

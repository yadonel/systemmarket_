// Cloudflare Pages Function.
// Доступна по адресу /api/claude (путь определяется расположением файла: functions/api/claude.js -> /api/claude).
// Принимает тот же JSON, что и обычный вызов Anthropic API, добавляет секретный ключ на сервере
// и пересылает запрос — сам ключ никогда не попадает в браузер пользователя.

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!env.ANTHROPIC_API_KEY) {
    return new Response(
      JSON.stringify({ type: "error", error: { message: "На сервере не настроен ANTHROPIC_API_KEY. Добавьте его в Cloudflare Pages → Settings → Environment variables." } }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  let body;
  try {
    body = await request.text();
  } catch (e) {
    return new Response(JSON.stringify({ type: "error", error: { message: "Пустое или некорректное тело запроса." } }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const upstream = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body,
  });

  const data = await upstream.text();

  return new Response(data, {
    status: upstream.status,
    headers: { "Content-Type": "application/json" },
  });
}

// На прямой заход в /api/claude через браузер (GET) — просто поясняем, что это API-эндпоинт.
export async function onRequestGet() {
  return new Response(
    JSON.stringify({ message: "Этот адрес принимает только POST-запросы от script.js." }),
    { status: 405, headers: { "Content-Type": "application/json" } }
  );
}

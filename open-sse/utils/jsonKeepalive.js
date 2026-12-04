export function createJsonKeepaliveResponse(resultPromise, intervalMs = 15000) {
  const encoder = new TextEncoder();
  let timer;
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode("\n"));
      timer = setInterval(() => {
        if (!cancelled) controller.enqueue(encoder.encode("\n"));
      }, intervalMs);
      Promise.resolve(resultPromise).then(async (result) => {
        if (cancelled) return;
        clearInterval(timer);
        const response = result?.response ?? result;
        controller.enqueue(encoder.encode(await response.text()));
        controller.close();
      }).catch((error) => {
        if (cancelled) return;
        clearInterval(timer);
        controller.enqueue(encoder.encode(JSON.stringify({ error: { message: error?.message || "Image generation failed" } })));
        controller.close();
      });
    },
    cancel() {
      cancelled = true;
      clearInterval(timer);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

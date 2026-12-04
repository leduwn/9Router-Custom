import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { handleImageGenerationCore } from "../../open-sse/handlers/imageGenerationCore.js";

const fx = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock("../../open-sse/handlers/imageProviders/index.js", () => ({
  getImageAdapter: () => ({
    useExecutor: true,
    executeViaExecutor: fx.execute,
    normalize: (response) => response,
  }),
}));
const options = (binaryOutput = false, provider = "muse-web") => ({
  body: { prompt: "offline test" }, modelInfo: { provider, model: "offline" }, binaryOutput,
});
beforeEach(() => { vi.useFakeTimers(); fx.execute.mockReset(); });
afterEach(() => vi.useRealTimers());

it("retains early HTTP errors instead of starting a JSON stream", async () => {
  fx.execute.mockRejectedValue(Object.assign(new Error("denied"), { status: 403 }));
  expect((await handleImageGenerationCore(options())).response.status).toBe(403);
  expect(vi.getTimerCount()).toBe(0);
});

it("keeps long Muse image requests alive with valid JSON whitespace", async () => {
  const result = Promise.withResolvers();
  fx.execute.mockReturnValue(result.promise);
  const waiting = handleImageGenerationCore(options());
  await vi.advanceTimersByTimeAsync(5000);
  const { response } = await waiting;
  expect(response.headers.get("x-accel-buffering")).toBe("no");
  const reader = response.body.getReader();
  expect(new TextDecoder().decode((await reader.read()).value)).toBe("\n");
  for (let i = 0; i < 9; i++) {
    const chunk = reader.read();
    await vi.advanceTimersByTimeAsync(15000);
    expect(new TextDecoder().decode((await chunk).value)).toBe("\n");
  }
  const image = { created: 1, data: [{ b64_json: "b2ZmbGluZQ==" }] };
  result.resolve(image);
  expect(JSON.parse(new TextDecoder().decode((await reader.read()).value))).toEqual(image);
  expect((await reader.read()).done).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

it("keeps binary images unwrapped", async () => {
  fx.execute.mockResolvedValue({ created: 1, data: [{ b64_json: "b2ZmbGluZQ==" }] });
  const { response } = await handleImageGenerationCore(options(true));
  expect(response.headers.get("content-type")).toBe("image/png");
  expect(await response.text()).toBe("offline");
  expect(vi.getTimerCount()).toBe(0);
});

it("stops Muse heartbeat when the consumer cancels", async () => {
  const result = Promise.withResolvers();
  fx.execute.mockReturnValue(result.promise);
  const waiting = handleImageGenerationCore(options());
  await vi.advanceTimersByTimeAsync(5000);
  const { response } = await waiting;
  await response.body.cancel();
  expect(vi.getTimerCount()).toBe(0);
  result.resolve({ created: 1, data: [] });
  await vi.advanceTimersByTimeAsync(15000);
});

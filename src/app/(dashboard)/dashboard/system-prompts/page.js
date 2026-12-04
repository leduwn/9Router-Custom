import SystemPromptsClient from "./SystemPromptsClient";

export default async function SystemPromptsPage({ searchParams }) {
  const query = await searchParams;
  const model = typeof query?.model === "string" ? query.model : "";
  return <SystemPromptsClient key={model} initialModel={model} />;
}

// Liveness check for the container healthcheck (deploy/docker-compose.yml):
// a constant answer, so it costs nothing and touches no secrets or config.
export function GET() {
  return Response.json({ ok: true });
}
